import pytest

from backend import (
    bmi_category, bp_category, cholesterol_category, glucose_category,
    predict_risk, prepare_models,
)


@pytest.fixture(scope="module")
def models():
    return prepare_models()


@pytest.mark.parametrize("s,d,expected", [
    (110, 70, "Normal"),
    (125, 75, "Elevated"),
    (125, 85, "Hypertension Stage 1"),
    (135, 70, "Hypertension Stage 1"),
    (135, 95, "Hypertension Stage 2"),   # was mis-classified as Stage 1 before
    (145, 70, "Hypertension Stage 2"),
    (185, 100, "Hypertensive Crisis"),
    (150, 125, "Hypertensive Crisis"),
])
def test_bp_category(s, d, expected):
    assert bp_category(s, d) == expected


@pytest.mark.parametrize("g,expected", [(60, "Low"), (95, "Normal"), (110, "Prediabetes range"), (130, "Diabetes range")])
def test_glucose_category(g, expected):
    assert glucose_category(g) == expected


def test_other_categories():
    assert cholesterol_category(180) == "Desirable"
    assert cholesterol_category(220) == "Borderline high"
    assert cholesterol_category(260) == "High"
    assert bmi_category(17) == "Underweight"
    assert bmi_category(22) == "Healthy weight"
    assert bmi_category(27) == "Overweight"
    assert bmi_category(32) == "Obesity"


def test_models_have_reasonable_validation_scores(models):
    for m in models.values():
        assert m.metrics["roc_auc"] > 0.65


def test_heart_label_direction(models):
    """Older age must increase predicted heart-disease risk (label was inverted before)."""
    base = dict(gender="male", systolic=130, diastolic=80, cholesterol=220, glucose=95, bmi=26, smoking="no")
    young = predict_risk(models, {**base, "age": 30})["risks"]["heart"]["probability"]
    old = predict_risk(models, {**base, "age": 70})["risks"]["heart"]["probability"]
    assert old > young


@pytest.mark.parametrize("field,low,high", [("glucose", 90, 200), ("bmi", 21, 38), ("age", 30, 75)])
def test_diabetes_risk_increases_with_known_risk_factors(models, field, low, high):
    base = dict(age=50, gender="female", systolic=125, diastolic=78, cholesterol=200, glucose=95, bmi=25, smoking="no")
    lo = predict_risk(models, {**base, field: low})["risks"]
    hi = predict_risk(models, {**base, field: high})["risks"]
    assert hi["diabetes"]["probability"] > lo["diabetes"]["probability"]


def test_smoking_raises_stroke_risk(models):
    base = dict(age=60, gender="male", systolic=130, diastolic=80, cholesterol=200, glucose=100, bmi=27)
    no = predict_risk(models, {**base, "smoking": "no"})["risks"]["stroke"]["probability"]
    yes = predict_risk(models, {**base, "smoking": "yes"})["risks"]["stroke"]["probability"]
    assert yes > no


def test_report_structure(models):
    report = predict_risk(models, dict(age=55, gender="male", systolic=150, diastolic=95,
                                       cholesterol=260, glucose=180, bmi=31, smoking="yes"))
    assert set(report["risks"]) == {"heart", "stroke", "diabetes"}
    for r in report["risks"].values():
        assert 0 <= r["probability"] <= 1
        assert r["level"] in {"low", "moderate", "high"}
        assert r["drivers"] and {"feature", "label", "impact", "direction"} <= set(r["drivers"][0])
    assert [i["key"] for i in report["indicators"]] == ["blood_pressure", "glucose", "cholesterol", "bmi", "smoking"]
    assert report["recommendations"][0]["priority"] in {"urgent", "high"}


def test_crisis_reading_is_urgent(models):
    report = predict_risk(models, dict(age=60, gender="female", systolic=190, diastolic=110,
                                       cholesterol=190, glucose=90, bmi=24, smoking="no"))
    assert report["recommendations"][0]["priority"] == "urgent"


def test_healthy_profile_gets_positive_message(models):
    report = predict_risk(models, dict(age=28, gender="female", systolic=112, diastolic=72,
                                       cholesterol=170, glucose=88, bmi=22, smoking="no"))
    assert [r["priority"] for r in report["recommendations"]] == ["low"]


def test_out_of_range_age_is_flagged(models):
    report = predict_risk(models, dict(age=90, gender="female", systolic=120, diastolic=75,
                                       cholesterol=190, glucose=90, bmi=24, smoking="no"))
    assert "Age" in report["risks"]["heart"]["outside_training_range"]


def test_binary_drivers_describe_the_persons_own_value(models):
    report = predict_risk(models, dict(age=50, gender="female", systolic=120, diastolic=75,
                                       cholesterol=190, glucose=90, bmi=24, smoking="no"))
    labels = {d["feature"]: d["label"] for d in report["risks"]["stroke"]["drivers"]}
    assert labels["male"] == "Female sex"
    assert labels["smoker"] == "Not smoking"
    assert labels["hypertension"] == "No hypertension"
