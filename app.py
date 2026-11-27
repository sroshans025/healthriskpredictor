"""Flask entry point for Health Risk Predictor (also the Vercel function)."""

from __future__ import annotations

import hashlib
import logging
import os
import time
import uuid

from flask import Flask, abort, g, jsonify, render_template, request, send_from_directory, url_for
from werkzeug.exceptions import HTTPException

from backend import MODEL_VERSION, diabetes_level, model_info, predict_risk, prepare_models
from content import FAQ, GUIDES, HABITS, LICENSE_URLS, PHOTOS
from validation import validate_vitals

logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
log = logging.getLogger("healthrisk.api")

app = Flask(__name__)
app.config.update(
    MAX_CONTENT_LENGTH=16 * 1024,          # vitals payloads are tiny
    SEND_FILE_MAX_AGE_DEFAULT=60 * 60 * 24 * 30,  # static assets are cache-busted below
)

app.json.sort_keys = False

# Models train in well under a second, once per process / serverless cold start.
MODELS = prepare_models()
MODEL_INFO = model_info(MODELS)


def _asset_version() -> str:
    """Short content hash of CSS/JS, used to bust browser caches on deploy."""
    digest = hashlib.sha1()
    for folder in ("css", "js"):
        root = os.path.join(app.static_folder, folder)
        for name in sorted(os.listdir(root)):
            with open(os.path.join(root, name), "rb") as fh:
                digest.update(fh.read())
    return digest.hexdigest()[:10]


ASSET_VERSION = _asset_version()


@app.context_processor
def inject_globals():
    return {"asset_version": ASSET_VERSION, "model_version": MODEL_VERSION, "photos": PHOTOS,
            "guides": GUIDES, "nav_page": request.endpoint}


# --------------------------------------------------------------------------
# Request lifecycle: request ids, timing, security headers
# --------------------------------------------------------------------------

CSP = "; ".join([
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
])


@app.before_request
def _start_timer():
    g.request_id = request.headers.get("X-Request-ID", "")[:64] or uuid.uuid4().hex[:12]
    g.started = time.perf_counter()


@app.after_request
def _finalize(response):
    response.headers["X-Request-ID"] = g.get("request_id", "")
    response.headers.setdefault("Content-Security-Policy", CSP)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    if request.path.startswith("/api/") or request.path == "/predict":
        # Responses contain personal health information: never cache them.
        response.headers["Cache-Control"] = "no-store"
    if request.path.startswith("/api/") or request.path == "/predict":
        elapsed = (time.perf_counter() - g.get("started", time.perf_counter())) * 1000
        # Deliberately log no request body: it contains health data.
        log.info("%s %s %s %.1fms id=%s", request.method, request.path, response.status_code, elapsed, g.get("request_id"))
    return response


def api_error(status: int, code: str, message: str, fields: dict | None = None):
    body = {"ok": False, "error": {"code": code, "message": message}}
    if fields:
        body["error"]["fields"] = fields
    return jsonify(body), status


@app.errorhandler(HTTPException)
def _http_error(exc: HTTPException):
    if request.path.startswith("/api/") or request.path == "/predict":
        code = (exc.name or "error").lower().replace(" ", "_")
        messages = {413: "Request body is too large."}
        return api_error(exc.code or 500, code, messages.get(exc.code, exc.description))
    if exc.code == 404:
        return render_template("404.html"), 404
    return exc


@app.errorhandler(Exception)
def _unhandled(exc: Exception):
    log.exception("Unhandled error id=%s", g.get("request_id"))
    if request.path.startswith("/api/") or request.path == "/predict":
        return api_error(500, "internal_error", "Something went wrong on our side. Please try again.")
    return render_template("404.html", server_error=True), 500


# --------------------------------------------------------------------------
# Pages
# --------------------------------------------------------------------------

@app.get("/")
def home():
    return render_template("home.html", model_info=MODEL_INFO)


@app.get("/check")
def check():
    return render_template("check.html")


@app.get("/report")
def report():
    return render_template("report.html")


@app.get("/history")
def history():
    return render_template("history.html")


@app.get("/learn")
def learn():
    return render_template("learn.html")


@app.get("/learn/<condition>")
def guide(condition: str):
    if condition not in GUIDES:
        abort(404)
    others = [k for k in GUIDES if k != condition]
    return render_template("guide.html", key=condition, guide=GUIDES[condition], others=others)


@app.get("/prevention")
def prevention():
    return render_template("prevention.html", habits=HABITS)


@app.get("/faq")
def faq():
    return render_template("faq.html", faq=FAQ)


@app.get("/about")
def about():
    return render_template("about.html", model_info=MODEL_INFO, license_urls=LICENSE_URLS)


@app.get("/sitemap.xml")
def sitemap():
    pages = ["home", "check", "history", "learn", "prevention", "faq", "about"]
    urls = [url_for(p, _external=True) for p in pages]
    urls += [url_for("guide", condition=k, _external=True) for k in GUIDES]
    body = "".join(f"<url><loc>{u}</loc></url>" for u in urls)
    xml = f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{body}</urlset>'
    return app.response_class(xml, mimetype="application/xml")


@app.get("/robots.txt")
def robots():
    return send_from_directory(app.static_folder, "robots.txt", mimetype="text/plain")


@app.get("/favicon.ico")
def favicon():
    return send_from_directory(app.static_folder, "favicon.ico", mimetype="image/vnd.microsoft.icon")


# --------------------------------------------------------------------------
# API
# --------------------------------------------------------------------------

def _parse_json():
    if not request.is_json:
        return None, api_error(415, "unsupported_media_type", "Send the request as application/json.")
    payload = request.get_json(silent=True)
    if payload is None:
        return None, api_error(400, "invalid_json", "Request body is not valid JSON.")
    return payload, None


@app.get("/api/health")
def health():
    return jsonify({"ok": True, "status": "healthy", "model_version": MODEL_VERSION, "models": sorted(MODELS)})


@app.get("/api/model-info")
def get_model_info():
    response = jsonify({"ok": True, "data": MODEL_INFO})
    return response


@app.post("/api/predict")
def api_predict():
    payload, error = _parse_json()
    if error:
        return error
    vitals, errors = validate_vitals(payload)
    if errors:
        return api_error(422, "validation_failed", "Some values need attention.", errors)
    report = predict_risk(MODELS, vitals)
    return jsonify({"ok": True, "data": {"input": vitals, **report}, "meta": {"model_version": MODEL_VERSION}})


@app.post("/predict")
def legacy_predict():
    """Original endpoint, kept for existing clients. Adds the new report too."""
    payload, error = _parse_json()
    if error:
        return error
    vitals, errors = validate_vitals(payload)
    if errors:
        return api_error(422, "validation_failed", "Some values need attention.", errors)
    report = predict_risk(MODELS, vitals)
    r = report["risks"]

    def legacy(level: str) -> str:
        return "⚠ At Risk" if level != "low" else "✅ Low Risk"

    return jsonify({
        "heart_risk": legacy(r["heart"]["level"]),
        "stroke_risk": legacy(r["stroke"]["level"]),
        "diabetes": (f"⚠ At Risk ({diabetes_level(vitals['glucose'])})"
                     if r["diabetes"]["level"] != "low" else "✅ Low Risk"),
        "bp_category": report["indicators"][0]["category"],
        "report": report,
    })


if __name__ == "__main__":
    app.run(
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "5000")),
        debug=os.environ.get("FLASK_DEBUG") == "1",
    )
