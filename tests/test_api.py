import pytest


def test_home_page_renders(client):
    res = client.get("/")
    assert res.status_code == 200
    html = res.get_data(as_text=True)
    assert "Health Risk Predictor" in html
    assert "cdn.tailwindcss.com" not in html
    assert "Content-Security-Policy" in res.headers
    assert res.headers["X-Content-Type-Options"] == "nosniff"


def test_static_assets_served(client):
    paths = ["/static/css/app.css", "/static/img/favicon.svg", "/robots.txt", "/sitemap.xml"]
    paths += [f"/static/js/{m}.js" for m in ("app", "site", "check", "report", "history", "faq", "charts", "store", "api", "ui", "units", "theme")]
    for path in paths:
        assert client.get(path).status_code == 200, path


@pytest.mark.parametrize("path,marker", [
    ("/", "Two minutes for a clearer picture"),
    ("/check", 'id="vitals-form"'),
    ("/report", 'id="report-missing"'),
    ("/history", 'id="history-content"'),
    ("/learn", "Understand the numbers"),
    ("/learn/heart", "Signs of a heart attack"),
    ("/learn/stroke", "think FAST"),
    ("/learn/diabetes", "Possible symptoms"),
    ("/prevention", "Six habits that matter most"),
    ("/faq", 'id="faq-search"'),
    ("/about", "Photo credits"),
])
def test_pages_render(client, path, marker):
    res = client.get(path)
    assert res.status_code == 200, path
    assert marker in res.get_data(as_text=True)


def test_every_page_photo_exists(client):
    import os
    from content import PHOTOS
    root = os.path.join(os.path.dirname(os.path.dirname(__file__)), "static", "img", "photos")
    for slug, p in PHOTOS.items():
        assert os.path.exists(os.path.join(root, f"{slug}.jpg")), slug
        for w in p["sizes"]:
            assert os.path.exists(os.path.join(root, f"{slug}-{w}.webp")), (slug, w)


def test_unknown_guide_is_404(client):
    assert client.get("/learn/cancer").status_code == 404


def test_health(client):
    body = client.get("/api/health").get_json()
    assert body["ok"] and body["status"] == "healthy"


def test_model_info(client):
    body = client.get("/api/model-info").get_json()
    assert body["ok"]
    assert {m["key"] for m in body["data"]["models"]} == {"heart", "stroke", "diabetes"}
    assert all(m["metrics"]["roc_auc"] > 0.6 for m in body["data"]["models"])


def test_predict_success(client, vitals):
    res = client.post("/api/predict", json=vitals)
    assert res.status_code == 200
    assert res.headers["Cache-Control"] == "no-store"
    body = res.get_json()
    assert body["ok"]
    data = body["data"]
    assert data["input"]["age"] == 55
    assert data["risks"]["diabetes"]["level"] == "high"
    assert data["indicators"][0]["category"] == "Hypertension Stage 2"


def test_predict_healthy_profile_is_low(client, healthy):
    data = client.post("/api/predict", json=healthy).get_json()["data"]
    assert data["summary"]["overall_level"] == "low"
    assert all(r["level"] == "low" for r in data["risks"].values())


def test_predict_validation_error(client, vitals):
    res = client.post("/api/predict", json={**vitals, "age": 5, "gender": ""})
    assert res.status_code == 422
    err = res.get_json()["error"]
    assert err["code"] == "validation_failed"
    assert set(err["fields"]) == {"age", "gender"}


def test_predict_rejects_non_json(client):
    res = client.post("/api/predict", data="age=5", content_type="application/x-www-form-urlencoded")
    assert res.status_code == 415


def test_predict_rejects_malformed_json(client):
    res = client.post("/api/predict", data="{bad", content_type="application/json")
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "invalid_json"


def test_predict_rejects_huge_body(client):
    res = client.post("/api/predict", data="{" + " " * 20000 + "}", content_type="application/json")
    assert res.status_code == 413


def test_method_not_allowed_is_json(client):
    res = client.get("/api/predict")
    assert res.status_code == 405
    assert res.get_json()["ok"] is False


def test_unknown_api_route_is_json_404(client):
    res = client.get("/api/nope")
    assert res.status_code == 404 and res.get_json()["error"]["code"] == "not_found"


def test_unknown_page_is_html_404(client):
    res = client.get("/does-not-exist")
    assert res.status_code == 404
    assert "text/html" in res.content_type


def test_legacy_endpoint_keeps_original_contract(client, vitals):
    body = client.post("/predict", json=vitals).get_json()
    for key in ("heart_risk", "stroke_risk", "diabetes", "bp_category"):
        assert key in body
    assert body["bp_category"] == "Hypertension Stage 2"
    assert body["diabetes"].startswith("⚠ At Risk")


def test_legacy_endpoint_missing_fields_no_longer_500(client):
    res = client.post("/predict", json={"age": 55})
    assert res.status_code == 422


def test_icons_and_manifest_served(client):
    for path in ("/favicon.ico", "/static/img/favicon.svg", "/static/img/apple-touch-icon.png",
                 "/static/img/icon-512.png", "/static/site.webmanifest"):
        assert client.get(path).status_code == 200, path


@pytest.mark.parametrize("body", ["null", "[]", '"text"', "42", "{}"])
def test_odd_json_bodies_never_500(client, body):
    res = client.post("/api/predict", data=body, content_type="application/json")
    assert res.status_code in (400, 422), (body, res.status_code)
    assert res.get_json()["ok"] is False


def test_nan_and_infinity_literals_rejected(client, vitals):
    raw = '{"age": NaN, "gender": "male", "systolic": Infinity, "diastolic": 80, "cholesterol": 200, "glucose": 90, "bmi": 25, "smoking": "no"}'
    res = client.post("/api/predict", data=raw, content_type="application/json")
    assert res.status_code == 422
    assert {"age", "systolic"} <= set(res.get_json()["error"]["fields"])


def test_extra_fields_are_ignored(client, vitals):
    res = client.post("/api/predict", json={**vitals, "admin": True, "__proto__": {"x": 1}})
    assert res.status_code == 200
    assert "admin" not in res.get_json()["data"]["input"]


@pytest.mark.parametrize("edge", [
    dict(age=18, systolic=71, diastolic=40, cholesterol=80, glucose=40, bmi=10),
    dict(age=100, systolic=250, diastolic=150 - 1, cholesterol=600, glucose=600, bmi=70),
])
def test_range_boundaries_are_accepted(client, vitals, edge):
    res = client.post("/api/predict", json={**vitals, **edge})
    assert res.status_code == 200, res.get_json()
    for r in res.get_json()["data"]["risks"].values():
        assert 0 <= r["probability"] <= 1


def test_string_numbers_with_spaces_and_case(client, vitals):
    res = client.post("/api/predict", json={**vitals, "age": " 45 ", "gender": "FEMALE", "smoking": "No"})
    assert res.status_code == 200
