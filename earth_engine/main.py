"""Optional Earth Engine server: the same layers as the web app, computed by Google Earth Engine.

The web app does not need this. Run it to demonstrate Earth Engine, or for areas larger than one farm.
Needs a Google Cloud project registered for Earth Engine and a service-account key in SERVICE_ACCOUNT_JSON.
  uvicorn main:app --port 8000      then open /field?lat=10.7805&lon=79.1305
"""
import json, logging, os, time
import ee
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

log = logging.getLogger("khetsight")
app = FastAPI(title="KhetSight Earth Engine")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("ALLOWED_ORIGINS", "*").split(","), allow_methods=["GET"])
_ready = False
GREEN, BLUE = ["8c4a1f", "d9a441", "f3e08a", "7fbf5a", "0c6b3a"], ["966e46", "e2d0aa", "bedee2", "4696c8", "0c3c8c"]
VIS = {
    "ndvi": dict(min=.1, max=.85, palette=GREEN), "evi": dict(min=.05, max=.65, palette=GREEN),
    "ndwi": dict(min=-.7, max=.3, palette=BLUE), "ndmi": dict(min=-.2, max=.45, palette=BLUE),
    "temp": dict(min=20, max=45, palette=["2850a0", "78b4c8", "faeba0", "f08c3c", "a5191e"]), "radar": dict(min=-16, max=-5, palette=BLUE),
}


def start():
    global _ready
    if _ready:
        return
    key = os.getenv("SERVICE_ACCOUNT_JSON")
    if not key:
        raise HTTPException(503, "Set SERVICE_ACCOUNT_JSON to use Earth Engine.")
    info = json.loads(key)
    ee.Initialize(ee.ServiceAccountCredentials(info["client_email"], key_data=key), project=os.getenv("EE_PROJECT", info["project_id"]))
    _ready = True


def clear_s2(img):
    """Keep plants, bare soil, water and unclassified pixels; drop cloud and shadow."""
    scl = img.select("SCL")
    return img.updateMask(scl.gte(4).And(scl.lte(7))).divide(10000).copyProperties(img, ["system:time_start"])


def add_indices(img):
    img = ee.Image(img)
    evi = img.expression("2.5*(N-R)/(N+6*R-7.5*B+1)", {"N": img.select("B8"), "R": img.select("B4"), "B": img.select("B2")})
    return ee.Image.cat([
        img.normalizedDifference(["B8", "B4"]).rename("ndvi"), evi.rename("evi"),
        img.normalizedDifference(["B3", "B8"]).rename("ndwi"), img.normalizedDifference(["B8", "B11"]).rename("ndmi"),
    ]).copyProperties(img, ["system:time_start"])


def clear_landsat(img):
    ok = img.select("QA_PIXEL").bitwiseAnd(0b11111).eq(0)
    return img.select("ST_B10").multiply(.00341802).add(149 - 273.15).updateMask(ok).rename("temp").copyProperties(img, ["system:time_start"])


def layers(point, end, days=60):
    """Newest clear pixel for every layer, so one cloudy pass does not blank the map."""
    since, area = end.advance(-days, "day"), point.buffer(1500)
    s2 = ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED").filterBounds(area).filterDate(since, end).filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 85)).map(clear_s2).map(add_indices)
    landsat = ee.ImageCollection("LANDSAT/LC08/C02/T1_L2").merge(ee.ImageCollection("LANDSAT/LC09/C02/T1_L2")).filterBounds(area).filterDate(since, end).map(clear_landsat)
    s1 = ee.ImageCollection("COPERNICUS/S1_GRD").filterBounds(area).filterDate(since, end).filter(ee.Filter.eq("instrumentMode", "IW")).filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VV")).select("VV")
    newest = lambda c: c.sort("system:time_start").mosaic()          # mosaic puts the last image on top
    return s2, ee.Image.cat([newest(s2), newest(landsat), newest(s1).rename("radar")]), area


@app.get("/field")
def field(lat: float = Query(ge=-60, le=80), lon: float = Query(ge=-180, le=180), radius: int = Query(80, ge=20, le=1000)):
    start()
    try:
        point = ee.Geometry.Point([lon, lat])
        s2, stack, area = layers(point, ee.Date(int(time.time() * 1000)))
        spot = point.buffer(radius)
        med = lambda g: stack.reduceRegion(ee.Reducer.median(), g, 10, maxPixels=1e8)
        series = s2.map(lambda i: ee.Feature(None, ee.Image(i).reduceRegion(ee.Reducer.median(), spot, 10)).set("date", ee.Date(i.get("system:time_start")).format("YYYY-MM-dd")))
        got = ee.Dictionary({"field": med(spot), "around": med(area), "series": series.toList(100)}).getInfo()
        tiles = {k: stack.select(k).getMapId(v)["tile_fetcher"].url_format for k, v in VIS.items() if got["field"].get(k) is not None}
        return {"field": got["field"], "around": got["around"], "tiles": tiles,
                "series": [f["properties"] for f in got["series"] if f["properties"].get("ndvi") is not None]}
    except HTTPException:
        raise
    except Exception:
        log.exception("Earth Engine request failed")
        raise HTTPException(502, "Earth Engine could not answer. Try again.")
