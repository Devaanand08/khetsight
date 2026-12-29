# KhetSight

Satellite-based agricultural monitoring, leaf disease detection and yield forecasting, in one web app. It runs on any phone, installs like an app, and the leaf check works offline. No login, server or API keys.

**Live app:** `https://devaanand08.github.io/khetsight/`

![Leaf check and yield screens](docs/screens.png)

## What a farmer can do

- **Leaf:** take a photo. The app names the crop and the disease, and says what to do and how to prevent it. When it is unsure of the crop, it asks with one tap.
- **Harvest:** enter acres and see the usual harvest in 50 kg bags, then compare your own.
- **My field:** find the village, tap the field, and see whether to water and which part looks weak.
- **Ask:** speak or type a question. A built-in helper answers from the app's own advice, offline. An optional AI helper (`helper/`) answers everything else.

Every page is in English, Tamil and Hindi, has a dark mode, and can be read aloud with the phone's own voice.

## Satellite monitoring

Search for a village, tap the field once, and the app reads satellite data for it and the 1.5 km around it.

| Layer | Source | What it shows |
|---|---|---|
| NDVI | Sentinel-2, 10 m | Plant greenness |
| EVI | Sentinel-2, 10 m | Crop vigour in dense cover |
| NDWI | Sentinel-2, 10 m | Open water, distance to the nearest, share of the area |
| NDMI | Sentinel-2, 20 m | Water held in leaves |
| Surface temperature | Landsat 8 and 9, 30 m | Hot, possibly dry ground |
| Surface wetness | Sentinel-1 radar | Wet or dry against the field's own year; works through cloud |

It also masks cloud, compares dates over 12 months, and lists possible stress signs using simple rules it can explain. The files are read directly from the public Copernicus and Landsat archives. `earth_engine/` holds the same layers as a Google Earth Engine server.

## Results

All numbers are on photos and years the models never trained on. The scripts in `ml/` write them to `web/model/leaf.json` and `web/data/yield_report.json`.

### Leaf disease (44 classes, 15 crops, ConvNeXt-Tiny)

| Held-out photos | Trained on lab and rice photos only | This model | This model, crop chosen |
|---|---|---|---|
| **Whole field photos (PlantDoc, 236)** | 39.8% | 74.6% | **81.8% ± 4.9** |
| **Single leaves cut from them (460)** | 41.1% | 74.1% | **82.2% ± 4.9** |
| Rice (765) | not measured | 94.5% | **94.5% ± 1.6** |
| Lab (PlantVillage, 1,112) | 97.8% | 95.3% | 96.3% |

- The right answer is in the top 3 for 93% of field photos.
- When the app names an answer instead of "not sure", it is right 87% of the time on field photos and 89% on single leaves.
- Three crops (blueberry, raspberry, soybean) have only a healthy class, so choosing the crop settles them. Without them the crop-chosen field score is 78.9%.
- Running the same 236 photos through the real app in Chromium gave 82.6%.
- The lab-only model scores 98% on lab photos and 40% in the field. That gap is why lab accuracy alone means little.

### Is it a crop leaf, and which crop?

Before naming anything, the app asks two questions about the photo: is it a leaf at all, and is it a plant the app has learned? Both are small linear checks on the leaf model's own features, added as a 6 KB file (`ml/train_gate.py`). Then it adds up the disease scores of each crop and names the crop only when it is sure enough. Otherwise the farmer taps the crop.

| Held-out photos | Refused by mistake | Named by itself | Right when named | Disease right, farmer picks when asked |
|---|---|---|---|---|
| Whole field photos (236) | 3% | 76% | 97% | 79% |
| Single leaves (300) | 1% | 76% | 95% | 80% |
| Rice (250) | 1% | 98% | 100% | 94% |

- **Everyday photos** (850 that the check never saw: places, objects, people, clothes): 99% refused. Most of the rest show plants.
- **Leaves of plants it never learned** (900 photos): wrongly named as a known crop 10% of the time. Each plant was scored by a check trained without it. By plant: bean 7%, black gram 3%, chilli 40%, java plum 1%, papaya 3%, tea 3%. Chilli is the main mistake: it looks like capsicum.
- No garden or forest tree set was available for testing, so results on those leaves are not measured.

### Crop yield (24 crops, 10,259 district forecasts)

| Typical error (median) | 2017-19 test, 26,077 rows | 2023-24 test, 1,987 rows |
|---|---|---|
| **This model** | **11.9%** | **12.4%** |
| Last year's yield | 12.5% | 15.6% |
| Average of last 3 records | 13.8% | 12.8% |
| Average of last 5 records | 14.8% | 13.8% |

That is about 88% typical accuracy: half of all forecasts miss by 12% or less. The gain over simple averages is real but modest, and on 2023-24 it is small. The 80% range held the true value 80.8% of the time in 2023-24.

An earlier version scored R² of about 0.6 with a random split. Splitting by district dropped it to about zero: rows from the same district sat in both train and test. This version tests only on later years. Rainfall was tried and left out because state-level rainfall did not improve the forecast.

### Speed

34 MB model. About 0.8 s per check in Chromium on a 2-core cloud machine. Phones not measured yet.

## How it works

```
photo ──> ConvNeXt-Tiny (8-bit ONNX, in the browser) ──> disease, confidence, heat map, advice
district + crop ──> forecasts made ahead of time by LightGBM ──> expected yield and range
field outline ──> Sentinel-2, Landsat, Sentinel-1 ──> cloud check, six layers, stress signs
              └─> Open-Meteo weather ──> FAO-56 style water balance ──> when to water
```

| Choice | Why |
|---|---|
| Models run in the browser | Free to host, works offline, photos never leave the phone |
| Yield forecasts computed ahead of time | Inputs change once a year, so a live server adds cost and nothing else |
| Plain words first, numbers behind a tap | A farmer needs "water in 4 days", not an index value |
| Rice shown as paddy (milled x 1.5) | Government figures count milled rice, but farmers weigh paddy |
| Duplicate photos grouped before splitting | Stops the same photo appearing in train and test |

## Run it

```
cd web && python -m http.server 8000     # then open http://localhost:8000
node --test tests/*.mjs                  # tests
```

Rebuild the models (about 3 hours on a 2-core CPU):

```
pip install -r ml/requirements.txt && sh ml/get_data.sh
python ml/prepare_images.py data prepared && python ml/get_backbone.py convnext_tiny.pt
python ml/train_disease.py prepared convnext_tiny.pt convnext_tiny model.pt 60000
python ml/train_disease.py prepared convnext_tiny.pt convnext_tiny lab.pt 18000 lab
python ml/export_disease.py prepared model.pt web/model lab.pt
python ml/train_gate.py prepared web/model data/unk data/photos gate.npz     # leaf check; needs opencv
python ml/export_yield.py data ml/upag_2023_24.csv web/data
```

Optional Earth Engine server. It needs a Google Cloud project registered for Earth Engine and a service-account key kept out of git. Its requests are checked offline; it has not been run against a live account.

```
pip install -r earth_engine/requirements.txt && python tests/test_earth_engine.py
cd earth_engine && SERVICE_ACCOUNT_JSON="$(cat key.json)" uvicorn main:app
```

## Limits

- Tamil and Hindi were written by an AI and have not been checked by native speakers. All of it is in `web/data/words.json`, one line per sentence. District names stay in English.
- Speaking needs Chrome or Safari and internet. Reading aloud needs a voice for that language on the phone.
- The built-in helper matches words; it does not reason. The AI helper can be wrong. Its answers are labelled, and answers with spray doses are blocked.
- Disease photos cover mostly apple, maize, grape, potato, tomato, capsicum and rice. Cotton, wheat, millets and pulses are not covered.
- The rice test photos come from the same collection as the training photos, so expect less in new fields.
- It checks the 10 crops with both healthy and diseased examples. For the other five it says it cannot check them.
- A leaf of a plant the app does not know can still get a wrong answer. The crop name is always shown so the farmer can correct it.
- Yield is a district average from records up to 2019, not a measurement of one field.
- Stress signs and radar wetness are indicators, not measurements of disease or soil moisture.
- Watering advice has not been checked against soil sensors and does not suit flooded paddy.
- Disease advice was written from general agronomy knowledge and needs review by an agronomist.

## Data

Example leaf pictures in `web/img` come from PlantVillage and the rice leaf set below. Village search uses Esri and Open-Meteo.

PlantVillage (spMohanty/PlantVillage-Dataset), PlantDoc and its leaf boxes (CC BY 4.0), rice leaf set and the six unknown-crop test sets (CC BY 4.0, ai-agriculture-circuits-and-systems), Indian district crop statistics 1997-2020 (Kaggle copy of government data), UPAg 2023-24, Sentinel-1 and Sentinel-2 (Copernicus), Landsat (USGS), via Earth Search and Microsoft Planetary Computer, Open-Meteo, Esri imagery. Check each source's terms before any commercial use, Esri and Open-Meteo in particular.
