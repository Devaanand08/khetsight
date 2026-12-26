"""Builds every Earth Engine request offline with Google's own test kit. No account needed. Run: python tests/test_earth_engine.py"""
import json, os, sys, unittest
import ee
from ee import apitestcase
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "earth_engine"))
import main


class Layers(apitestcase.ApiTestCase):
    def test_request_builds_with_all_sources_and_layers(self):
        s2, stack, _ = main.layers(ee.Geometry.Point([79.13, 10.78]), ee.Date("2026-12-01"))
        text = json.dumps(json.loads(stack.serialize()))
        for part in ("COPERNICUS/S2_SR_HARMONIZED", "LANDSAT/LC08/C02/T1_L2", "LANDSAT/LC09/C02/T1_L2", "COPERNICUS/S1_GRD", "ndvi", "evi", "ndwi", "ndmi", "temp", "radar", "SCL", "QA_PIXEL"):
            self.assertIn(part, text)

    def test_without_a_key_it_says_so(self):
        from fastapi.testclient import TestClient
        os.environ.pop("SERVICE_ACCOUNT_JSON", None)
        r = TestClient(main.app).get("/field?lat=10&lon=79")
        self.assertEqual(r.status_code, 503)


if __name__ == "__main__":
    unittest.main()
