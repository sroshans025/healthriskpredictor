def test_home_page_renders(client):
    res = client.get("/")
    assert res.status_code == 200
    html = res.get_data(as_text=True)
    assert "Health Risk Predictor" in html
    assert "cdn.tailwindcss.com" not in html
    assert "Content-Security-Policy" in res.headers
    assert res.headers["X-Content-Type-Options"] == "nosniff"


def test_static_assets_served(client):
    for path in ("/static/css/app.css", "/static/js/app.js", "/static/img/favicon.svg", "/robots.txt"):
        assert client.get(path).status_code == 200, path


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
