"""Request validation for the prediction API.

Returns either cleaned values or a dict of field -> human-readable error,
so the frontend can show messages next to the offending inputs.
"""

from __future__ import annotations

import math

# field: (label, min, max, integer?)
NUMERIC_FIELDS: dict[str, tuple[str, float, float, bool]] = {
    "age": ("Age", 18, 100, True),
    "systolic": ("Systolic blood pressure", 70, 250, True),
    "diastolic": ("Diastolic blood pressure", 40, 150, True),
    "cholesterol": ("Total cholesterol", 80, 600, False),
    "glucose": ("Fasting glucose", 40, 600, False),
    "bmi": ("BMI", 10, 70, False),
}

CHOICE_FIELDS: dict[str, tuple[str, dict]] = {
    "gender": ("Sex", {"male": "male", "m": "male", "female": "female", "f": "female"}),
    "smoking": ("Smoking status", {"yes": "yes", "y": "yes", "true": "yes", "smoker": "yes",
                                   "no": "no", "n": "no", "false": "no", "non-smoker": "no"}),
}


def _to_number(raw) -> float | None:
    if isinstance(raw, bool) or raw is None:
        return None
    if isinstance(raw, (int, float)):
        value = float(raw)
    elif isinstance(raw, str) and raw.strip():
        try:
            value = float(raw.strip())
        except ValueError:
            return None
    else:
        return None
    return value if math.isfinite(value) else None


def validate_vitals(payload) -> tuple[dict, dict]:
    """Return (cleaned, errors). ``errors`` is empty when input is valid."""
    if not isinstance(payload, dict):
        return {}, {"_": "Request body must be a JSON object."}

    cleaned: dict = {}
    errors: dict = {}

    for name, (label, lo, hi, integer) in NUMERIC_FIELDS.items():
        raw = payload.get(name)
        if raw is None or (isinstance(raw, str) and not raw.strip()):
            errors[name] = f"{label} is required."
            continue
        value = _to_number(raw)
        if value is None:
            errors[name] = f"{label} must be a number."
            continue
        if not lo <= value <= hi:
            errors[name] = f"{label} must be between {lo:g} and {hi:g}."
            continue
        cleaned[name] = int(round(value)) if integer else round(value, 1)

    for name, (label, options) in CHOICE_FIELDS.items():
        raw = payload.get(name)
        if isinstance(raw, bool) and name == "smoking":
            cleaned[name] = "yes" if raw else "no"
            continue
        key = raw.strip().lower() if isinstance(raw, str) else None
        if not key:
            errors[name] = f"{label} is required."
        elif key not in options:
            errors[name] = f"{label} must be one of: {', '.join(sorted(set(options.values())))}."
        else:
            cleaned[name] = options[key]

    if "systolic" in cleaned and "diastolic" in cleaned and cleaned["systolic"] <= cleaned["diastolic"]:
        errors["diastolic"] = "Diastolic pressure must be lower than systolic pressure."

    return cleaned, errors
