from validation import validate_vitals

VALID = {"age": "45", "gender": "Male", "systolic": 120, "diastolic": "80",
         "cholesterol": "190.4", "glucose": 95, "bmi": "24.55", "smoking": "no"}


def test_valid_payload_is_cleaned():
    cleaned, errors = validate_vitals(VALID)
    assert errors == {}
    assert cleaned == {"age": 45, "gender": "male", "systolic": 120, "diastolic": 80,
                       "cholesterol": 190.4, "glucose": 95.0, "bmi": 24.6, "smoking": "no"}


def test_missing_fields_are_reported():
    _, errors = validate_vitals({})
    assert set(errors) == {"age", "gender", "systolic", "diastolic", "cholesterol", "glucose", "bmi", "smoking"}


def test_rejects_non_numbers_and_out_of_range():
    _, errors = validate_vitals({**VALID, "age": "abc", "bmi": 500, "glucose": float("nan"), "cholesterol": True})
    assert errors["age"] == "Age must be a number."
    assert "between" in errors["bmi"]
    assert errors["glucose"] == "Fasting glucose must be a number."
    assert errors["cholesterol"] == "Total cholesterol must be a number."


def test_diastolic_must_be_below_systolic():
    _, errors = validate_vitals({**VALID, "systolic": 90, "diastolic": 95})
    assert "diastolic" in errors


def test_choice_aliases_and_bad_choices():
    cleaned, errors = validate_vitals({**VALID, "gender": "f", "smoking": True})
    assert not errors and cleaned["gender"] == "female" and cleaned["smoking"] == "yes"
    _, errors = validate_vitals({**VALID, "gender": "robot"})
    assert "gender" in errors


def test_non_object_body():
    _, errors = validate_vitals([1, 2, 3])
    assert errors
