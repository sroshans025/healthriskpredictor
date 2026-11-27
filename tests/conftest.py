import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import app as flask_app  # noqa: E402


@pytest.fixture()
def client():
    flask_app.config.update(TESTING=True)
    return flask_app.test_client()


@pytest.fixture()
def vitals():
    return {
        "age": 55, "gender": "male", "systolic": 150, "diastolic": 95,
        "cholesterol": 260, "glucose": 180, "bmi": 31, "smoking": "yes",
    }


@pytest.fixture()
def healthy():
    return {
        "age": 28, "gender": "female", "systolic": 112, "diastolic": 72,
        "cholesterol": 170, "glucose": 88, "bmi": 22, "smoking": "no",
    }
