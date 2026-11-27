# Health Risk Predictor

Estimate your risk of **heart disease**, **stroke** and **type 2 diabetes** from eight everyday measurements — with explained results, a what-if simulator and private, on-device history.

**Live:** https://healthriskpredictor.vercel.app

![Flask](https://img.shields.io/badge/Flask-3.1-0B1121?logo=flask&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit--learn-1.7-F7931E?logo=scikit-learn&logoColor=white)
![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-black?logo=vercel)

---

## Pages

| Page | What it does |
|---|---|
| **Home** | Full-screen photographic introduction, the three conditions, how it works, prevention and key facts |
| **Check** | Four-step guided form with per-step validation, a review step, BMI calculator and mg/dL ↔ mmol/L units |
| **Report** | Your estimates, numbers vs targets, risk drivers, a what-if simulator, next steps, notes and print/PDF |
| **History** | Saved checks with trend chart, search, filter, sort, pagination, delete with undo and CSV/JSON export |
| **Learn** | Plain-language guides to heart disease, stroke and type 2 diabetes: risk factors, warning signs, prevention, sources |
| **Prevention** | Six evidence-based habits that lower all three risks, with practical tips |
| **FAQ** | Searchable answers on accuracy, measuring at home and privacy |
| **About** | Datasets, live model metrics, limitations, privacy and photo credits |

## Features

- **Three risk models** — calibrated probabilities with low / moderate / high bands and comparison with the study average.
- **Explained results** — per-factor contributions show which measurements raise or lower each estimate.
- **What-if simulator** — move sliders for blood pressure, cholesterol, glucose, BMI and smoking to see how estimates change.
- **Guideline-based categories** — blood pressure (ACC/AHA 2017), fasting glucose (ADA), cholesterol and BMI, with prioritised next steps.
- **History & trends** — every assessment is saved in the browser only; search, filter, sort, paginate, add notes, view a trend chart, and export to CSV or JSON.
- **Printable report** — a clean print / save-as-PDF layout to take to your clinician.
- **Preferences** — light / dark / system theme, mg/dL or mmol/L lab units, BMI calculator, optional pre-filled inputs.
- **Accessible & responsive** — keyboard-navigable tabs, menus and dialogs, screen-reader labels, reduced-motion support, mobile to desktop layouts.

## How the models work

| Condition | Dataset | Records | Inputs used | ROC AUC* |
|---|---|---|---|---|
| Heart disease | UCI Cleveland Heart Disease | 303 | age, sex, systolic BP, cholesterol, glucose > 120 | ~0.71 |
| Stroke | Stroke Prediction Dataset | 4,981 | age, sex, hypertension, glucose, BMI, smoking | ~0.84 |
| Type 2 diabetes | Pima Indians Diabetes Database | 768 | glucose, diastolic BP, BMI, age | ~0.83 |

\*5-fold stratified cross-validation, computed at startup and shown live in the app.

Each model is a logistic regression (median imputation + standard scaling) trained **only on measurements a person can provide**, so predictions use inputs that match the training data. Training takes well under a second, so models are built when the server starts — no binary model files are committed.

> The widely shared `heart.csv` encodes the label inverted (`target = 1` rows have the healthy profile). The training code corrects for this.

## API

All endpoints return JSON. Errors use `{ "ok": false, "error": { "code", "message", "fields?" } }`.

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/predict` | Score vitals. Body: `age, gender (male/female), systolic, diastolic, cholesterol (mg/dL), glucose (mg/dL), bmi, smoking (yes/no)` |
| `GET` | `/api/model-info` | Datasets, features, risk bands and validation metrics |
| `GET` | `/api/health` | Health check |
| `POST` | `/predict` | Original endpoint, kept for backwards compatibility |

Invalid input returns `422` with a message per field; non-JSON returns `415`; bodies over 16 KB return `413`.

## Run locally

```bash
git clone https://github.com/sroshans025/healthriskpredictor.git
cd healthriskpredictor
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python app.py            # http://127.0.0.1:5000
```

Optional environment variables: `PORT`, `HOST`, `FLASK_DEBUG=1`, `LOG_LEVEL`.

The original command-line mode is still available: `python backend.py`.

## Tests

```bash
pip install -r requirements-dev.txt
python -m pytest
```

## Project structure

```
app.py            Flask app: pages, JSON API, error handling, security headers
backend.py        Model training, prediction, explanations, clinical categories, CLI
validation.py     Request validation
templates/        Jinja templates (base layout, home page, 404)
static/css/       Design system and component styles
static/js/        ES modules: app, api client, charts, storage, UI helpers
static/img/       Optimised WebP/JPEG images and favicon
tests/            pytest suite for the API, models and validation
*.csv             Training datasets
```

## Privacy & security

- Health values are sent only to score them; the server does not store or log them.
- History lives in the browser's local storage and can be exported or cleared at any time.
- Strict Content-Security-Policy (no inline scripts), `nosniff`, frame denial, HSTS and `no-store` caching on API responses.

## Deploy

The project deploys to Vercel using `vercel.json` (`@vercel/python`). Pushing to `main` triggers a production deployment.

## Credits

All photographs come from Wikimedia Commons under open licences (CC0, public domain, CC BY and CC BY-SA). Each author, licence and source link is listed on the site's About page and in `content.py`.

## Medical disclaimer

This application is for education only. It is **not** a substitute for professional medical advice, diagnosis or treatment.
