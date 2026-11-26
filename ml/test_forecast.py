import unittest
from unittest.mock import patch
from datetime import date, timedelta
import numpy as np
from forecast import compare, features, metrics, prepare, recursive_predict, training_rows
from sklearn.linear_model import LinearRegression


class ForecastTests(unittest.TestCase):
    def setUp(self):
        self.days = [date(2026, 1, 1) + timedelta(days=i) for i in range(100)]

    def test_training_never_includes_labels_at_or_after_cutoff(self):
        a = np.ones((2, 100))
        b = a.copy()
        b[:, 70:] = 100000
        xa, ya = training_rows(a, self.days, 70)
        xb, yb = training_rows(b, self.days, 70)
        np.testing.assert_array_equal(xa, xb)
        np.testing.assert_array_equal(ya, yb)
        self.assertEqual(len(ya), 2 * (70 - 28))

    def test_recursive_forecast_cannot_read_actual_values_inside_horizon(self):
        class LagPlusOne:
            def predict(self, xs):
                return xs[:, 3] + 1
        a = np.ones((1, 100))
        b = a.copy()
        b[:, 70:] = 100000
        pa = recursive_predict(LagPlusOne(), a, self.days, 70, 7)
        pb = recursive_predict(LagPlusOne(), b, self.days, 70, 7)
        np.testing.assert_array_equal(pa, pb)
        np.testing.assert_array_equal(pa, [[2, 3, 4, 5, 6, 7, 8]])

    def test_baseline_and_error_metrics(self):
        actual = np.ones((2, 100)) * 3
        pred = recursive_predict(None, actual, self.days, 70, 7, True)
        self.assertEqual(metrics(actual[:, 70:77], pred), {"mae": 0, "rmse": 0})
        self.assertAlmostEqual(metrics([0, 2], [1, 0])["rmse"], (2.5)**.5)

    def test_rejects_missing_days_and_empty_recent_sales(self):
        payload = {"days": [d.isoformat() for d in self.days], "products": [{"quantities": [0]*100}]}
        with self.assertRaisesRegex(ValueError, "28 ngày có bán"):
            prepare(payload)
        payload["days"][40] = self.days[41].isoformat()
        with self.assertRaisesRegex(ValueError, "liên tục"):
            prepare(payload)

    def test_features_contain_only_past_quantities(self):
        f = features(list(range(28)), self.days[28], 28)
        self.assertEqual(f[3:5], [27, 21])
        self.assertEqual(f[5], 24)
        self.assertEqual(f[6], 13.5)

    def test_final_test_week_cannot_change_model_selection(self):
        payload = {"days": [d.isoformat() for d in self.days], "products": [
            {"id": 1, "name": "Toy", "category": "Toy", "stock": 10,
             "quantities": [2 + i % 7 for i in range(100)]}]}
        configs = [("mean28", "Mean", "baseline", {}, None),
                   ("linear", "Linear", "Lab 7", {}, LinearRegression)]
        with patch("forecast.candidates", return_value=configs):
            first = compare(payload)
            payload["products"][0]["quantities"][-7:] = [999]*7
            second = compare(payload)
        self.assertEqual(first["winner"]["id"], second["winner"]["id"])
        self.assertEqual(first["selection_metric"], "rmse")
        self.assertEqual(first["winner"]["mae"], second["winner"]["mae"])
        self.assertNotEqual(first["test"]["mae"], second["test"]["mae"])
        self.assertEqual(len(first["rows"][0]["predictions"]), 7)
        self.assertEqual(first["rows"][0]["predictions"][0]["day"], "2026-04-11")
        self.assertEqual(first["test"]["actual_total"], sum(2+i%7 for i in range(93,100)))


if __name__ == "__main__":
    unittest.main()
