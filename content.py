"""Static site content: photo registry, condition guides, prevention habits and FAQ.

Kept separate from the risk engine so copy can change without touching
model code. Health guidance follows WHO, CDC, AHA and ADA public advice;
each guide lists its sources.
"""

from __future__ import annotations

# --------------------------------------------------------------------------
# Photos (all openly licensed, credited on the About page and in the README)
# --------------------------------------------------------------------------
PHOTOS: dict[str, dict] = {
    "home-runner": dict(w=1920, h=1440, sizes=(640, 1280, 1920), alt="A runner in a pink hoodie jogging through a misty park at sunrise",
                        author="John Robert McPherson", license="CC BY-SA 4.0",
                        source="https://commons.wikimedia.org/wiki/File:Jogger_in_morning_mist_7th_Brigade_Park_Chermside_P1060534.jpg"),
    "path-runner": dict(w=1920, h=1440, sizes=(640, 1280, 1920), alt="A distant runner on a park path with sunlight streaming through morning mist",
                        author="John Robert McPherson", license="CC BY-SA 4.0",
                        source="https://commons.wikimedia.org/wiki/File:Morning_mist_Jogger_and_Crepuscular_rays_7th_Brigade_Park_Chermside_P1070900.jpg"),
    "road-cyclist": dict(w=1920, h=1275, sizes=(640, 1280, 1920), alt="A cyclist riding a winding road through green hills at sunset",
                         author="David Marcu", license="CC0",
                         source="https://commons.wikimedia.org/wiki/File:Cycling_in_the_countryside_(Unsplash).jpg"),
    "couple-talking": dict(w=1920, h=1536, sizes=(640, 1280, 1920), alt="An older couple talking together on a wooden footbridge among trees",
                           author="Rhoda Baer", license="Public domain",
                           source="https://commons.wikimedia.org/wiki/File:Couple_walking_outdoors.jpg"),
    "market-vegetables": dict(w=1920, h=1425, sizes=(640, 1280, 1920), alt="Shelves of fresh vegetables at a market stall: broccoli, carrots, peppers and tomatoes",
                              author="FranHogan", license="CC BY-SA 4.0",
                              source="https://commons.wikimedia.org/wiki/File:Fresh_vegetables_and_fruits_at_the_market.jpg"),
    "group-meditation": dict(w=1920, h=1280, sizes=(640, 1280, 1920), alt="Three women meditating cross-legged on a grassy hillside",
                             author="Sumit Bose", license="CC BY 3.0",
                             source="https://commons.wikimedia.org/wiki/File:Yoga_(159678577).jpeg"),
    "alpine-lake": dict(w=1920, h=1280, sizes=(640, 1280, 1920), alt="A small mountain hut beside an alpine lake under a clear sky",
                        author="Daniel Schwen", license="CC BY-SA 4.0",
                        source="https://commons.wikimedia.org/wiki/File:IT_Pforzheimer_Huette.jpg"),
    "breakfast-bowl": dict(w=1920, h=1440, sizes=(640, 1280, 1920), alt="A bowl of quinoa topped with dried apricots",
                           author="TorbeyCharbel", license="CC BY 4.0",
                           source="https://commons.wikimedia.org/wiki/File:Healthy_quinoa_salad_with_dried_fruit.jpg"),
    "forest-cyclist": dict(w=1920, h=1272, sizes=(640, 1280, 1920), alt="A cyclist riding through a green tunnel of trees",
                           author="Andrew Tryon", license="CC BY-SA 2.0",
                           source="https://commons.wikimedia.org/wiki/File:Countryside_Cycling_near_Udny_Station,_Aberdeenshire_-_geograph.org.uk_-_6241892.jpg"),
    "bp-overhead": dict(w=1920, h=1135, sizes=(640, 1280, 1920), alt="Overhead view of a clinician measuring a patient's blood pressure beside a stethoscope and chart",
                        author="rawpixel.com", license="CC0",
                        source="https://commons.wikimedia.org/wiki/File:Blood_pressure_monitoring.jpg"),
    "bp-nurse": dict(w=1920, h=1280, sizes=(640, 1280, 1920), alt="A nurse listening with a stethoscope while measuring a man's blood pressure",
                     author="Linda Bartlett", license="Public domain",
                     source="https://commons.wikimedia.org/wiki/File:Nurse_checks_blood_pressure.jpg"),
    "glucose-meter": dict(w=1920, h=1440, sizes=(640, 1280, 1920), alt="A blood glucose meter showing a reading of 128 next to a lancing device and test strips",
                          author="Celeda", license="CC BY-SA 4.0",
                          source="https://commons.wikimedia.org/wiki/File:Capteur_de_glyc%C3%A9mie_pour_personnes_diab%C3%A9tiques.jpg"),
    "fruit-bowl": dict(w=1920, h=1440, sizes=(640, 1280, 1920), alt="A wooden bowl of pears, apples, bananas and a pomegranate seen from above",
                       author="Yosarian", license="CC BY-SA 3.0",
                       source="https://commons.wikimedia.org/wiki/File:Fruit_bowl_on_wooden_table.jpg"),
    "swimmers": dict(w=1920, h=1440, sizes=(640, 1280, 1920), alt="Swimmers doing laps in a bright public swimming pool",
                     author="KeepActive Australia", license="CC BY-SA 4.0",
                     source="https://commons.wikimedia.org/wiki/File:Public_Swimming_Pool_in_Melbourne_VIC_Australia.jpg"),
    "dog-walk": dict(w=1280, h=960, sizes=(640, 1280), alt="Two people walking with their dogs across a snowy park",
                     author="sarah n", license="CC BY 2.0",
                     source="https://commons.wikimedia.org/wiki/File:Dogs_and_people_in_snowy_dog_park.jpg"),
    "lab-scientist": dict(w=1920, h=1278, sizes=(640, 1280, 1920), alt="A scientist in safety glasses examining a blood sample tube",
                          author="National Eye Institute", license="CC BY 2.0",
                          source="https://commons.wikimedia.org/wiki/File:Checking_Blood_Sample_(9955279835).jpg"),
    "bp-monitor": dict(w=1920, h=1213, sizes=(640, 1280, 1920), alt="A digital upper-arm blood pressure monitor displaying a reading, beside its cuff",
                       author="Jacek Halicki", license="CC BY-SA 4.0",
                       source="https://commons.wikimedia.org/wiki/File:2020_Sfigmomanometr_elektroniczny.jpg"),
    "clinician": dict(w=1200, h=800, sizes=(640, 1200), alt="A doctor at her desk typing notes during a consultation",
                      author="Shixart1985", license="CC BY 2.0",
                      source="https://commons.wikimedia.org/wiki/File:Doctor_working_in_her_office_while_using_a_computer_and_taking_notes_during_a_consultation_with_a_patient.jpg"),
    "stethoscope": dict(w=1200, h=819, sizes=(640, 1200), alt="A stethoscope resting on a light grey surface",
                        author="Jacek Halicki", license="CC BY-SA 4.0",
                        source="https://commons.wikimedia.org/wiki/File:2023_Stetoskop.jpg"),
}

LICENSE_URLS = {
    "CC0": "https://creativecommons.org/publicdomain/zero/1.0/",
    "CC BY 2.0": "https://creativecommons.org/licenses/by/2.0/",
    "CC BY 3.0": "https://creativecommons.org/licenses/by/3.0/",
    "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
    "CC BY-SA 2.0": "https://creativecommons.org/licenses/by-sa/2.0/",
    "CC BY-SA 3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
    "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
    "Public domain": "https://creativecommons.org/publicdomain/mark/1.0/",
}

# --------------------------------------------------------------------------
# Condition guides
# --------------------------------------------------------------------------
GUIDES: dict[str, dict] = {
    "heart": {
        "title": "Heart disease",
        "photo": "bp-nurse",
        "lede": "The world's leading cause of death — and one of the most preventable. Most of the risk comes from numbers you can measure and change.",
        "summary": "Coronary heart disease happens when fatty plaque builds up inside the arteries that feed the heart muscle, narrowing them and reducing blood flow. A blood clot on a plaque can block an artery completely and cause a heart attack.",
        "stat": {"value": "17.9 million", "label": "deaths a year from cardiovascular disease worldwide — about a third of all deaths", "source": "World Health Organization"},
        "changeable": [
            ("High blood pressure", "Strains artery walls and speeds up plaque build-up. Often has no symptoms."),
            ("High LDL cholesterol", "The main building block of the plaque that narrows arteries."),
            ("Smoking", "Damages artery linings and makes blood more likely to clot."),
            ("Diabetes and high blood sugar", "Roughly doubles heart disease risk over time."),
            ("Excess weight and inactivity", "Raise blood pressure, cholesterol and blood sugar together."),
            ("Diet high in salt and saturated fat", "Pushes blood pressure and LDL cholesterol up."),
        ],
        "fixed": [
            ("Age", "Risk rises steadily after about 45 in men and 55 in women."),
            ("Sex", "Men tend to develop heart disease earlier; women's risk climbs after menopause."),
            ("Family history", "A parent or sibling with early heart disease raises your own risk."),
        ],
        "warning_title": "Signs of a heart attack",
        "warning_intro": "Call your local emergency number straight away if you notice:",
        "warning": [
            "Chest pain, pressure, squeezing or fullness lasting more than a few minutes",
            "Pain spreading to an arm, the jaw, neck, back or stomach",
            "Shortness of breath, with or without chest discomfort",
            "Cold sweat, nausea or sudden light-headedness",
        ],
        "warning_note": "Women are more likely to have breathlessness, nausea, or back and jaw pain without obvious chest pain.",
        "steps": [
            "Know your blood pressure and cholesterol, and recheck them regularly",
            "Aim for at least 150 minutes of moderate activity each week",
            "Stop smoking — risk starts falling within a year of quitting",
            "Fill half your plate with vegetables and fruit; choose whole grains",
            "Cut back on salt, processed meat and sugary drinks",
        ],
        "inline_photo": "bp-monitor",
        "inline_caption": "A validated upper-arm monitor is the simplest way to track blood pressure at home.",
        "sources": [
            ("WHO — Cardiovascular diseases fact sheet", "https://www.who.int/news-room/fact-sheets/detail/cardiovascular-diseases-(cvds)"),
            ("CDC — Heart disease risk factors", "https://www.cdc.gov/heart-disease/risk-factors/"),
            ("American Heart Association — Warning signs of a heart attack", "https://www.heart.org/en/health-topics/heart-attack/warning-signs-of-a-heart-attack"),
        ],
    },
    "stroke": {
        "title": "Stroke",
        "photo": "couple-talking",
        "lede": "When blood stops reaching part of the brain, every minute counts. Knowing the signs — and your blood pressure — can change the outcome.",
        "summary": "Most strokes are ischaemic: a clot blocks an artery supplying the brain. Others are haemorrhagic, caused by a burst blood vessel. A transient ischaemic attack (TIA, or “mini-stroke”) causes short-lived symptoms and is a serious warning that a full stroke may follow.",
        "stat": {"value": "Up to 80%", "label": "of strokes could be prevented by controlling risk factors such as blood pressure", "source": "US Centers for Disease Control and Prevention"},
        "changeable": [
            ("High blood pressure", "The single biggest risk factor for both kinds of stroke."),
            ("Smoking", "Narrows arteries and makes clots more likely."),
            ("Diabetes", "Damages blood vessels throughout the body, including the brain."),
            ("Atrial fibrillation", "An irregular heartbeat that lets clots form in the heart. Worth checking your pulse."),
            ("High cholesterol and excess weight", "Contribute to narrowed, stiffer arteries."),
            ("Heavy drinking and inactivity", "Both raise blood pressure over time."),
        ],
        "fixed": [
            ("Age", "Risk roughly doubles each decade after 55."),
            ("Previous stroke or TIA", "The strongest predictor of a future stroke."),
            ("Family history", "Close relatives with stroke raise your risk."),
        ],
        "warning_title": "Spot a stroke: think FAST",
        "warning_intro": "Stroke symptoms come on suddenly. Check for:",
        "warning": [
            "Face — is one side drooping? Ask them to smile.",
            "Arms — can they raise both arms and keep them up?",
            "Speech — is it slurred, strange or hard to understand?",
            "Time — call your emergency number immediately and note when symptoms started.",
        ],
        "warning_note": "Sudden loss of vision, severe headache, or trouble walking and balancing can also be signs. Don't wait to see if they pass.",
        "steps": [
            "Keep blood pressure below 130/80 mmHg if your clinician agrees",
            "Ask about checking for atrial fibrillation, especially after 65",
            "Stop smoking and keep alcohol within recommended limits",
            "Stay active and keep a healthy weight",
            "Take prescribed blood pressure and cholesterol medicines as directed",
        ],
        "inline_photo": "dog-walk",
        "inline_caption": "Regular walking lowers blood pressure — one of the most effective ways to cut stroke risk.",
        "sources": [
            ("CDC — Stroke facts", "https://www.cdc.gov/stroke/data-research/facts-stats/"),
            ("CDC — Signs and symptoms of stroke", "https://www.cdc.gov/stroke/signs-symptoms/"),
            ("World Stroke Organization", "https://www.world-stroke.org/world-stroke-day-campaign/about-stroke"),
        ],
    },
    "diabetes": {
        "title": "Type 2 diabetes",
        "photo": "glucose-meter",
        "lede": "It often develops quietly over years. Catching rising blood sugar early — at the prediabetes stage — gives you the best chance to turn it around.",
        "summary": "In type 2 diabetes the body stops responding well to insulin, the hormone that moves sugar from the blood into cells. Blood sugar stays high, and over time it damages blood vessels, nerves, eyes and kidneys. It accounts for the large majority of all diabetes.",
        "stat": {"value": "58%", "label": "lower chance of developing type 2 diabetes with modest weight loss and regular activity in people with prediabetes", "source": "CDC National Diabetes Prevention Program"},
        "changeable": [
            ("Excess weight", "Especially around the waist; the strongest modifiable risk factor."),
            ("Physical inactivity", "Muscles use glucose — less movement means more stays in the blood."),
            ("Diet high in refined carbs and sugary drinks", "Causes repeated glucose spikes."),
            ("Prediabetes", "Blood sugar above normal but below the diabetes range — often reversible."),
            ("Smoking and poor sleep", "Both reduce insulin sensitivity."),
        ],
        "fixed": [
            ("Age", "Risk rises from 35–45 onwards, though it is increasingly seen in younger adults."),
            ("Family history", "A parent or sibling with type 2 diabetes raises your risk."),
            ("Ethnicity and pregnancy history", "Some ethnic groups, and women who had gestational diabetes, are at higher risk."),
        ],
        "warning_title": "Possible symptoms",
        "warning_intro": "Many people have no symptoms at first. See a clinician if you notice:",
        "warning": [
            "Feeling very thirsty or urinating more often, especially at night",
            "Tiredness, blurred vision or unexplained weight loss",
            "Cuts and sores that heal slowly, or frequent infections",
            "Tingling or numbness in the hands or feet",
        ],
        "warning_note": "Diagnosis uses a fasting glucose of 126 mg/dL or more, or an HbA1c of 6.5% or more, confirmed by repeat testing.",
        "steps": [
            "Ask for a fasting glucose or HbA1c test, especially if you are over 35 or overweight",
            "Lose 5–7% of body weight if you are overweight",
            "Build up to 150 minutes a week of brisk walking or similar",
            "Swap sugary drinks for water; favour whole grains, beans and vegetables",
            "Aim for 7–9 hours of sleep",
        ],
        "inline_photo": "breakfast-bowl",
        "inline_caption": "Whole grains, fruit and fibre release sugar slowly, avoiding sharp glucose spikes.",
        "sources": [
            ("CDC — Diabetes risk factors", "https://www.cdc.gov/diabetes/risk-factors/"),
            ("CDC — National Diabetes Prevention Program", "https://www.cdc.gov/diabetes-prevention/"),
            ("American Diabetes Association — Diagnosis", "https://diabetes.org/about-diabetes/diagnosis"),
        ],
    },
}

# --------------------------------------------------------------------------
# Prevention habits
# --------------------------------------------------------------------------
HABITS = [
    {"title": "Eat more plants", "photo": "market-vegetables", "helps": ["heart", "stroke", "diabetes"],
     "body": "Build meals around vegetables, fruit, beans, nuts and whole grains. Cut back on processed meat, salt and sugary drinks.",
     "tips": ["Half your plate vegetables or fruit", "Less than 5 g of salt a day (about a teaspoon)", "Water instead of sugary drinks"]},
    {"title": "Move most days", "photo": "swimmers", "helps": ["heart", "stroke", "diabetes"],
     "body": "At least 150 minutes of moderate activity a week — brisk walking, cycling, swimming — plus muscle strengthening twice a week.",
     "tips": ["Break it into 10-minute bouts", "Take the stairs and walk short trips", "Stand up every 30 minutes"]},
    {"title": "Stop smoking", "photo": "forest-cyclist", "helps": ["heart", "stroke"],
     "body": "Quitting is the single most effective change for heart and stroke risk, at any age. Risk starts dropping within a year.",
     "tips": ["Set a quit date", "Nicotine replacement roughly doubles success", "Free quit lines and apps can help"]},
    {"title": "Sleep 7–9 hours", "photo": "alpine-lake", "helps": ["heart", "diabetes"],
     "body": "Short or poor sleep raises blood pressure and makes the body less sensitive to insulin.",
     "tips": ["Keep a regular bedtime", "Screens off an hour before bed", "Ask about loud snoring — it can signal sleep apnoea"]},
    {"title": "Manage stress", "photo": "group-meditation", "helps": ["heart", "stroke"],
     "body": "Long-term stress can push up blood pressure and nudge people towards smoking, drinking and poor sleep.",
     "tips": ["Try 10 minutes of slow breathing or meditation", "Spend time outdoors", "Stay connected with friends and family"]},
    {"title": "Know your numbers", "photo": "bp-monitor", "helps": ["heart", "stroke", "diabetes"],
     "body": "Blood pressure, cholesterol, blood sugar and weight are silent until they cause harm. Checking them is the only way to know.",
     "tips": ["Blood pressure at least once a year", "Cholesterol every 4–6 years, or as advised", "Glucose or HbA1c from 35, earlier if overweight"]},
]

# --------------------------------------------------------------------------
# FAQ
# --------------------------------------------------------------------------
FAQ = [
    ("About the check", [
        ("Is this a diagnosis?",
         "No. It is a statistical estimate based on people with similar measurements in published research datasets. It cannot see your medical history, medication or lab results, so it should start a conversation with a clinician, not replace one."),
        ("How accurate are the estimates?",
         "Each model is validated with 5-fold cross-validation and the scores are shown on the About page. The stroke and diabetes models rank people well (ROC AUC around 0.83–0.84); the heart model is more modest (around 0.71) because it only uses measurements most people know."),
        ("Why does my heart estimate seem high when I feel fine?",
         "The heart model was trained on patients referred to a hospital for chest pain, so its baseline is higher than for the general population. Compare your number with the study average shown on your report, and pay most attention to the factors that drive it."),
        ("Why do you ask for sex assigned at birth?",
         "The research studies recorded biological sex, and it changes risk for heart disease and stroke. The models cannot account for gender identity or hormone therapy."),
        ("Can I use it if I am under 18?",
         "No. The models were trained on adults, so the check accepts ages 18 to 100. Estimates are least reliable outside the age ranges in the training data, and your report will warn you when that applies."),
    ]),
    ("Your measurements", [
        ("I don't know my cholesterol or glucose — what should I do?",
         "These come from a blood test. Your clinic, a pharmacy health check or a recent lab report will have them. You can try the example values to see how the check works, but your result is only meaningful with your own numbers."),
        ("Which glucose reading should I use?",
         "Use a fasting blood glucose — a test taken after not eating for at least 8 hours. Values in mmol/L are fine: switch the units on the form."),
        ("How do I measure blood pressure properly at home?",
         "Sit quietly for 5 minutes with your back supported and feet flat, arm resting at heart height. Use an upper-arm cuff, take two readings a minute apart, and average them. Avoid caffeine, exercise and smoking for 30 minutes before."),
        ("How do I work out my BMI?",
         "Use the calculator next to the BMI field: enter your height and weight in metric or imperial units and it fills the value in for you."),
    ]),
    ("Privacy and data", [
        ("Do you store my health information?",
         "No. Your measurements are sent securely to be scored and are never stored or logged on the server. Your history is saved only in your own browser."),
        ("How do I delete my history?",
         "Open History and choose Clear all, or turn off saving in Preferences. Clearing your browser data also removes it."),
        ("Can I share my results with my doctor?",
         "Yes. Print a report or save it as a PDF from the report page, or export your full history as a spreadsheet (CSV) from the History page."),
    ]),
]
