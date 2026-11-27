"""Core risk engine for Health Risk Predictor.

Trains one model per condition on the public datasets shipped with the
project and turns a person's vitals into calibrated risk estimates,
clinical classifications, per-factor explanations and lifestyle guidance.

Each model is trained *only* on measurements a person can actually provide
(age, sex, blood pressure, cholesterol, glucose, BMI, smoking), so every
prediction is made on inputs that match the training distribution.

Run ``python backend.py`` for the original interactive command-line mode.
"""

from __future__ import annotations

import logging
import os
import time
from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_validate
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

log = logging.getLogger("healthrisk.engine")

MODEL_VERSION = "2.0.0"
DATA_DIR = os.path.dirname(os.path.abspath(__file__))

# Friendly names for every engineered feature, used in explanations.
FEATURE_LABELS = {
    "age": "Age",
    "male": "Male sex",
    "systolic": "Systolic blood pressure",
    "diastolic": "Diastolic blood pressure",
    "cholesterol": "Total cholesterol",
    "high_glucose": "Glucose over 120 mg/dL",
    "glucose": "Blood glucose",
    "bmi": "Body-mass index",
    "smoker": "Current smoking",
    "hypertension": "Hypertension",
}


# Binary features are described by the person's actual value, e.g. a woman
# sees "Female sex" lowering heart risk rather than "Male sex".
BINARY_LABELS = {
    "male": ("Female sex", "Male sex"),
    "smoker": ("Not smoking", "Current smoking"),
    "hypertension": ("No hypertension", "Hypertension"),
    "high_glucose": ("Glucose 120 mg/dL or below", "Glucose over 120 mg/dL"),
}


def feature_label(name: str, value: float) -> str:
    if name in BINARY_LABELS:
        return BINARY_LABELS[name][int(value >= 0.5)]
    return FEATURE_LABELS[name]


@dataclass(frozen=True)
class ConditionSpec:
    key: str
    label: str
    dataset: str
    source_url: str
    features: tuple[str, ...]
    # Probability cut-offs separating low / moderate / high risk.
    thresholds: tuple[float, float]
    notes: tuple[str, ...] = field(default_factory=tuple)


CONDITIONS: dict[str, ConditionSpec] = {
    "heart": ConditionSpec(
        key="heart",
        label="Heart disease",
        dataset="UCI Cleveland Heart Disease",
        source_url="https://archive.ics.uci.edu/dataset/45/heart+disease",
        features=("age", "male", "systolic", "cholesterol", "high_glucose"),
        thresholds=(0.35, 0.60),
        notes=(
            "Trained on a hospital referral cohort, so baseline risk is higher than in the general population.",
            "Exercise-test results (max heart rate, ST depression, angiography) are not used because most people do not know them.",
        ),
    ),
    "stroke": ConditionSpec(
        key="stroke",
        label="Stroke",
        dataset="Stroke Prediction Dataset",
        source_url="https://www.kaggle.com/datasets/fedesoriano/stroke-prediction-dataset",
        features=("age", "male", "hypertension", "glucose", "bmi", "smoker"),
        thresholds=(0.05, 0.15),
        notes=(
            "Strokes are rare in this dataset (about 5%), so even a few percent can be well above average.",
        ),
    ),
    "diabetes": ConditionSpec(
        key="diabetes",
        label="Type 2 diabetes",
        dataset="Pima Indians Diabetes Database",
        source_url="https://www.kaggle.com/datasets/uciml/pima-indians-diabetes-database",
        features=("glucose", "diastolic", "bmi", "age"),
        thresholds=(0.30, 0.60),
        notes=(
            "The source study measured glucose two hours after a glucose drink; fasting values are usually lower, so treat the estimate as conservative.",
            "All participants were women aged 21 or older of Pima heritage.",
        ),
    ),
}


# --------------------------------------------------------------------------
# Clinical classifications (rule based, independent of the ML models)
# --------------------------------------------------------------------------

def bp_category(systolic: float, diastolic: float) -> str:
    """Blood-pressure category following the 2017 ACC/AHA guideline.

    The most severe matching category wins, so a reading such as 135/95
    is Stage 2 (diastolic >= 90) rather than Stage 1.
    """
    s, d = systolic, diastolic
    if s > 180 or d > 120:
        return "Hypertensive Crisis"
    if s >= 140 or d >= 90:
        return "Hypertension Stage 2"
    if s >= 130 or d >= 80:
        return "Hypertension Stage 1"
    if s >= 120:
        return "Elevated"
    return "Normal"


def glucose_category(glucose: float) -> str:
    """Fasting plasma glucose category (American Diabetes Association)."""
    if glucose < 70:
        return "Low"
    if glucose < 100:
        return "Normal"
    if glucose < 126:
        return "Prediabetes range"
    return "Diabetes range"


def diabetes_level(glucose: float) -> str:
    """Backwards-compatible label used by the original API response."""
    return {
        "Low": "Low glucose",
        "Normal": "Controlled",
        "Prediabetes range": "Prediabetic",
        "Diabetes range": "Uncontrolled",
    }[glucose_category(glucose)]


def cholesterol_category(total: float) -> str:
    if total < 200:
        return "Desirable"
    if total < 240:
        return "Borderline high"
    return "High"


def bmi_category(bmi: float) -> str:
    if bmi < 18.5:
        return "Underweight"
    if bmi < 25:
        return "Healthy weight"
    if bmi < 30:
        return "Overweight"
    return "Obesity"


def _status_for(category: str) -> str:
    """Map a clinical category onto good / warning / critical."""
    good = {"Normal", "Desirable", "Healthy weight", "Non-smoker"}
    critical = {
        "Hypertension Stage 2", "Hypertensive Crisis", "Diabetes range",
        "High", "Obesity", "Current smoker", "Low",
    }
    if category in good:
        return "good"
    if category in critical:
        return "critical"
    return "warning"


# --------------------------------------------------------------------------
# Data loading & feature engineering
# --------------------------------------------------------------------------

def _load_heart(base: str) -> tuple[pd.DataFrame, pd.Series]:
    # The file starts with a UTF-8 BOM; utf-8-sig keeps the first column "age".
    df = pd.read_csv(os.path.join(base, "heart.csv"), encoding="utf-8-sig")
    X = pd.DataFrame({
        "age": df["age"],
        "male": df["sex"],
        "systolic": df["trestbps"],
        "cholesterol": df["chol"],
        "high_glucose": df["fbs"],
    })
    # In this widely shared copy of the Cleveland data the label is inverted:
    # target == 1 rows have the *healthy* profile (younger, higher max heart
    # rate, no exercise angina). Disease is therefore target == 0.
    y = (df["target"] == 0).astype(int)
    return X, y


def _load_stroke(base: str) -> tuple[pd.DataFrame, pd.Series]:
    df = pd.read_csv(os.path.join(base, "stroke.csv"))
    df = df[df["gender"].isin(["Male", "Female"])]
    X = pd.DataFrame({
        "age": df["age"],
        "male": (df["gender"] == "Male").astype(int),
        "hypertension": df["hypertension"],
        "glucose": df["avg_glucose_level"],
        "bmi": pd.to_numeric(df["bmi"], errors="coerce"),
        "smoker": (df["smoking_status"] == "smokes").astype(int),
    })
    return X, df["stroke"].astype(int)


def _load_diabetes(base: str) -> tuple[pd.DataFrame, pd.Series]:
    df = pd.read_csv(os.path.join(base, "diabetes.csv"))
    X = pd.DataFrame({
        "glucose": df["Glucose"],
        "diastolic": df["BloodPressure"],
        "bmi": df["BMI"],
        "age": df["Age"],
    })
    # Zeros in these columns are missing measurements, not real values.
    X[["glucose", "diastolic", "bmi"]] = X[["glucose", "diastolic", "bmi"]].replace(0, np.nan)
    return X, df["Outcome"].astype(int)


LOADERS = {"heart": _load_heart, "stroke": _load_stroke, "diabetes": _load_diabetes}


def _make_pipeline() -> Pipeline:
    return Pipeline([
        ("impute", SimpleImputer(strategy="median")),
        ("scale", StandardScaler()),
        ("model", LogisticRegression(max_iter=1000)),
    ])


@dataclass
class TrainedModel:
    spec: ConditionSpec
    pipeline: Pipeline
    base_rate: float
    records: int
    metrics: dict
    ranges: dict[str, tuple[float, float]]


def prepare_models(data_dir: str | None = None, evaluate: bool = True) -> dict[str, TrainedModel]:
    """Train every condition model. Takes well under a second."""
    base = data_dir or DATA_DIR
    started = time.perf_counter()
    trained: dict[str, TrainedModel] = {}
    for key, spec in CONDITIONS.items():
        X, y = LOADERS[key](base)
        X = X[list(spec.features)]
        metrics = {}
        if evaluate:
            cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
            scores = cross_validate(_make_pipeline(), X, y, cv=cv, scoring=("roc_auc", "accuracy"))
            metrics = {
                "roc_auc": round(float(scores["test_roc_auc"].mean()), 3),
                "accuracy": round(float(scores["test_accuracy"].mean()), 3),
                "validation": "5-fold stratified cross-validation",
            }
        pipeline = _make_pipeline().fit(X, y)
        ranges = {c: (float(X[c].min()), float(X[c].max())) for c in X.columns}
        trained[key] = TrainedModel(spec, pipeline, float(y.mean()), int(len(y)), metrics, ranges)
    log.info("Trained %d models in %.0f ms", len(trained), (time.perf_counter() - started) * 1000)
    return trained


# --------------------------------------------------------------------------
# Prediction
# --------------------------------------------------------------------------

def _feature_row(v: dict) -> dict[str, float]:
    """Engineer every model feature from validated vitals."""
    return {
        "age": float(v["age"]),
        "male": 1.0 if v["gender"] == "male" else 0.0,
        "systolic": float(v["systolic"]),
        "diastolic": float(v["diastolic"]),
        "cholesterol": float(v["cholesterol"]),
        "glucose": float(v["glucose"]),
        "high_glucose": 1.0 if v["glucose"] > 120 else 0.0,
        "bmi": float(v["bmi"]),
        "smoker": 1.0 if v["smoking"] == "yes" else 0.0,
        "hypertension": 1.0 if v["systolic"] >= 140 or v["diastolic"] >= 90 else 0.0,
    }


def _risk_level(p: float, thresholds: tuple[float, float]) -> str:
    low, high = thresholds
    if p >= high:
        return "high"
    if p >= low:
        return "moderate"
    return "low"


def _explain(model: TrainedModel, row: pd.DataFrame) -> list[dict]:
    """Per-feature contribution in log-odds relative to the average patient.

    For a standardised logistic regression this is exactly coef * z, so the
    values add up to the difference from the dataset-average prediction.
    """
    impute, scale, clf = (model.pipeline.named_steps[s] for s in ("impute", "scale", "model"))
    z = scale.transform(impute.transform(row))[0]
    contributions = clf.coef_[0] * z
    drivers = [
        {
            "feature": name,
            "label": feature_label(name, value),
            "impact": round(float(c), 3),
            "direction": "raises" if c > 0 else "lowers",
        }
        for name, c, value in zip(model.spec.features, contributions, row.iloc[0])
    ]
    drivers.sort(key=lambda d: abs(d["impact"]), reverse=True)
    return drivers


def predict_risk(models: dict[str, TrainedModel], vitals: dict) -> dict:
    """Score validated vitals against every model and add clinical context."""
    features = _feature_row(vitals)
    risks = {}
    for key, model in models.items():
        row = pd.DataFrame([[features[f] for f in model.spec.features]], columns=list(model.spec.features))
        p = float(model.pipeline.predict_proba(row)[0, 1])
        outside = [
            FEATURE_LABELS[f]
            for f in ("age", "bmi", "systolic", "cholesterol", "glucose", "diastolic")
            if f in model.ranges and not (model.ranges[f][0] <= features[f] <= model.ranges[f][1])
        ]
        risks[key] = {
            "label": model.spec.label,
            "probability": round(p, 4),
            "level": _risk_level(p, model.spec.thresholds),
            "baseline": round(model.base_rate, 4),
            "relative_risk": round(p / model.base_rate, 2) if model.base_rate else None,
            "thresholds": list(model.spec.thresholds),
            "drivers": _explain(model, row),
            "outside_training_range": outside,
        }

    s, d = vitals["systolic"], vitals["diastolic"]
    indicators = [
        _indicator("blood_pressure", "Blood pressure", f"{s:g}/{d:g} mmHg", bp_category(s, d), "Below 120/80 mmHg"),
        _indicator("glucose", "Fasting glucose", f"{vitals['glucose']:g} mg/dL", glucose_category(vitals["glucose"]), "70–99 mg/dL"),
        _indicator("cholesterol", "Total cholesterol", f"{vitals['cholesterol']:g} mg/dL", cholesterol_category(vitals["cholesterol"]), "Below 200 mg/dL"),
        _indicator("bmi", "Body-mass index", f"{vitals['bmi']:g}", bmi_category(vitals["bmi"]), "18.5–24.9"),
        _indicator("smoking", "Smoking", "Yes" if vitals["smoking"] == "yes" else "No",
                   "Current smoker" if vitals["smoking"] == "yes" else "Non-smoker", "Non-smoker"),
    ]

    order = {"low": 0, "moderate": 1, "high": 2}
    overall = max((r["level"] for r in risks.values()), key=order.__getitem__)
    elevated = [k for k, r in risks.items() if r["level"] != "low"]
    return {
        "risks": risks,
        "indicators": indicators,
        "recommendations": recommendations(vitals, risks, indicators),
        "summary": {
            "overall_level": overall,
            "elevated_conditions": elevated,
            "flagged_indicators": sum(1 for i in indicators if i["status"] != "good"),
        },
    }


def _indicator(key: str, label: str, value: str, category: str, target: str) -> dict:
    return {"key": key, "label": label, "value": value, "category": category,
            "status": _status_for(category), "target": target}


def recommendations(vitals: dict, risks: dict, indicators: list[dict]) -> list[dict]:
    """Plain-language next steps, most urgent first."""
    status = {i["key"]: i for i in indicators}
    recs: list[dict] = []

    def add(priority: str, title: str, body: str, topic: str) -> None:
        recs.append({"priority": priority, "title": title, "body": body, "topic": topic})

    bp = status["blood_pressure"]["category"]
    if bp == "Hypertensive Crisis":
        add("urgent", "Seek medical care now",
            "A reading above 180/120 mmHg needs prompt attention. Re-measure after five minutes of rest; if it stays this high, or you have chest pain, breathlessness or vision changes, contact emergency services.",
            "blood_pressure")
    elif bp.startswith("Hypertension"):
        add("high", "Book a blood-pressure review",
            "Your reading falls in the hypertension range. Confirm it with several home readings on different days and discuss them with a clinician.",
            "blood_pressure")
    elif bp == "Elevated":
        add("medium", "Keep an eye on blood pressure",
            "Cutting salt, limiting alcohol and staying active can bring elevated readings back to normal.",
            "blood_pressure")

    g = status["glucose"]["category"]
    if g == "Diabetes range":
        add("high", "Get your blood sugar tested",
            "A fasting glucose of 126 mg/dL or more is in the diabetes range. An HbA1c test can confirm whether this is a one-off or persistent.",
            "glucose")
    elif g == "Prediabetes range":
        add("medium", "Act early on blood sugar",
            "Prediabetes is often reversible. Losing 5–7% of body weight and 150 minutes of weekly activity lower progression risk substantially.",
            "glucose")
    elif g == "Low":
        add("medium", "Check low glucose readings",
            "Readings under 70 mg/dL can cause dizziness or confusion. If this was fasting, mention it to a clinician.",
            "glucose")

    if vitals["smoking"] == "yes":
        add("high", "Plan to quit smoking",
            "Smoking is the single largest modifiable risk factor for heart disease and stroke. Nicotine replacement plus support doubles the chance of quitting.",
            "smoking")

    c = status["cholesterol"]["category"]
    if c != "Desirable":
        add("high" if c == "High" else "medium", "Review your cholesterol",
            "Ask for a full lipid panel (LDL, HDL, triglycerides). More fibre, fewer saturated fats and regular exercise all help.",
            "cholesterol")

    b = status["bmi"]["category"]
    if b in ("Overweight", "Obesity"):
        add("medium" if b == "Overweight" else "high", "Work towards a healthier weight",
            "Even modest, sustained weight loss improves blood pressure, glucose and cholesterol together.",
            "bmi")
    elif b == "Underweight":
        add("medium", "Talk about your weight",
            "A BMI under 18.5 can signal nutritional gaps. A clinician or dietitian can help find the cause.",
            "bmi")

    if any(r["level"] == "high" for r in risks.values()) and not any(r["priority"] == "urgent" for r in recs):
        add("high", "Share this report with a clinician",
            "One or more estimates are high. A professional assessment with full medical history and lab tests gives a far more accurate picture.",
            "general")

    if not recs:
        add("low", "Keep up the good work",
            "Your numbers look healthy. Re-check blood pressure yearly and glucose and cholesterol every few years, or as your clinician advises.",
            "general")

    rank = {"urgent": 0, "high": 1, "medium": 2, "low": 3}
    recs.sort(key=lambda r: rank[r["priority"]])
    return recs


def model_info(models: dict[str, TrainedModel]) -> dict:
    return {
        "version": MODEL_VERSION,
        "algorithm": "Logistic regression (median imputation + standard scaling)",
        "models": [
            {
                "key": key,
                "label": m.spec.label,
                "dataset": m.spec.dataset,
                "source_url": m.spec.source_url,
                "records": m.records,
                "positive_rate": round(m.base_rate, 4),
                "features": [FEATURE_LABELS[f] for f in m.spec.features],
                "thresholds": list(m.spec.thresholds),
                "metrics": m.metrics,
                "notes": list(m.spec.notes),
            }
            for key, m in models.items()
        ],
    }


# --------------------------------------------------------------------------
# Interactive command-line mode (original feature, kept for local use)
# --------------------------------------------------------------------------

def get_int_input(prompt, min_val=None, max_val=None):
    while True:
        try:
            value = int(input(prompt))
            if (min_val is not None and value < min_val) or (max_val is not None and value > max_val):
                print(f"Please enter a value between {min_val} and {max_val}.")
            else:
                return value
        except ValueError:
            print("Invalid input. Please enter a number.")


def get_float_input(prompt, min_val=None, max_val=None):
    while True:
        try:
            value = float(input(prompt))
            if (min_val is not None and value < min_val) or (max_val is not None and value > max_val):
                print(f"Please enter a value between {min_val} and {max_val}.")
            else:
                return value
        except ValueError:
            print("Invalid input. Please enter a number.")


def get_choice_input(prompt, choices, shortcuts=None):
    choices_lower = [c.lower() for c in choices]
    shortcuts = {k.lower(): v.lower() for k, v in (shortcuts or {}).items()}
    while True:
        value = input(prompt).strip().lower()
        value = shortcuts.get(value, value)
        if value in choices_lower:
            return value
        print(f"Invalid choice. Please enter one of: {', '.join(choices)}")


def interactive_loop(models):
    yes_no = {"y": "yes", "n": "no"}
    while True:
        print("\n--- Enter Your Health Details ---")
        vitals = {
            "age": get_int_input("Age: ", 18, 100),
            "gender": get_choice_input("Sex (Male/Female): ", ["male", "female"], {"m": "male", "f": "female"}),
            "systolic": get_int_input("Systolic BP (mmHg): ", 70, 250),
            "diastolic": get_int_input("Diastolic BP (mmHg): ", 40, 150),
            "cholesterol": get_float_input("Total cholesterol (mg/dL): ", 80, 600),
            "glucose": get_float_input("Fasting glucose (mg/dL): ", 40, 600),
            "bmi": get_float_input("BMI: ", 10, 70),
            "smoking": get_choice_input("Current smoker (Yes/No): ", ["yes", "no"], yes_no),
        }
        report = predict_risk(models, vitals)
        print("\n--- Health Risk Report ---")
        for r in report["risks"].values():
            print(f"{r['label']:<16} {r['probability'] * 100:5.1f}%  ({r['level']} risk)")
        for i in report["indicators"]:
            print(f"{i['label']:<18} {i['value']:<14} {i['category']}")
        print("\nNext steps:")
        for rec in report["recommendations"]:
            print(f" - {rec['title']}: {rec['body']}")
        if get_choice_input("\nCheck another person? (Yes/No): ", ["yes", "no"], yes_no) == "no":
            break


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    trained = prepare_models()
    for k, m in trained.items():
        print(f"{m.spec.label}: ROC AUC {m.metrics['roc_auc']}, accuracy {m.metrics['accuracy']}")
    interactive_loop(trained)
