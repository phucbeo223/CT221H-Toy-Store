"""Compare the course regressors with chronological, recursive backtesting.

Input/output are JSON files. No database credentials or customer records enter Python.
"""
import argparse
import json
import math
import os
import time
import warnings
from datetime import date, timedelta
from pathlib import Path

os.environ.setdefault("OMP_NUM_THREADS", "2")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")

import numpy as np
import sklearn
from sklearn.compose import TransformedTargetRegressor
from sklearn.exceptions import ConvergenceWarning
from sklearn.linear_model import LinearRegression
from sklearn.neighbors import KNeighborsRegressor
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVR
from sklearn.tree import DecisionTreeRegressor

FEATURES = ["weekday_sin", "weekday_cos", "trend", "lag_1", "lag_7", "mean_7", "mean_28", "std_7"]
HORIZON = 7


def features(history, day, t):
    """Only quantities strictly before day are visible, also during evaluation."""
    last = np.asarray(history[-28:], dtype=float)
    w = day.weekday() * 2 * math.pi / 7
    return [math.sin(w), math.cos(w), t / 90, last[-1], last[-7],
            last[-7:].mean(), last.mean(), last[-7:].std()]


def training_rows(series, days, cutoff):
    xs, ys = [], []
    for values in series:
        for t in range(28, cutoff):
            xs.append(features(values[:t], days[t], t))
            ys.append(values[t])
    return np.asarray(xs), np.asarray(ys)


def recursive_predict(model, series, days, cutoff, horizon, baseline=False):
    histories = [list(v[:cutoff]) for v in series]
    predictions = []
    for t in range(cutoff, cutoff + horizon):
        if baseline:
            # Fixed mean from the observed 28 days, same forecast horizon as ML.
            pred = np.asarray([np.mean(v[cutoff-28:cutoff]) for v in histories])
        else:
            xs = np.asarray([features(v, days[t], t) for v in histories])
            pred = np.maximum(0, model.predict(xs))
        if not np.isfinite(pred).all():
            raise ValueError("Mô hình sinh dự báo không hữu hạn.")
        predictions.append(pred)
        for history, value in zip(histories, pred):
            history.append(float(value))
    return np.asarray(predictions).T


def metrics(actual, predicted):
    error = np.asarray(actual) - np.asarray(predicted)
    return {"mae": float(np.mean(np.abs(error))), "rmse": float(np.sqrt(np.mean(error ** 2)))}


def candidates():
    # Fixed small search spaces, chosen on validation only. All models share features.
    return [
        ("mean28", "Trung bình 28 ngày", "Mốc so sánh", {}, None),
        ("linear", "Linear Regression", "Lab 7", {}, lambda: make_pipeline(StandardScaler(), LinearRegression())),
        *[(f"dt{d}", "Decision Tree", "Lab 4–6, 8–9", {"max_depth": d, "min_samples_leaf": 20},
           lambda d=d: DecisionTreeRegressor(max_depth=d, min_samples_leaf=20, random_state=42)) for d in [3, 6]],
        *[(f"knn{k}", "kNN", "Lab 5–6, 8–9", {"k": k, "weights": "distance"},
           lambda k=k: make_pipeline(StandardScaler(), KNeighborsRegressor(n_neighbors=k, weights="distance", n_jobs=2))) for k in [5, 15]],
        *[(f"svr{c}", "SVR (SVM hồi quy)", "Lab 6–9", {"C": c, "kernel": "rbf", "epsilon": 0.1},
           lambda c=c: make_pipeline(StandardScaler(), SVR(C=c, kernel="rbf", epsilon=0.1, cache_size=256))) for c in [1, 10]],
        ("ann", "ANN / MLP", "Lab 8–9", {"hidden_layers": [16, 8], "max_iter": 150, "seed": 42},
         lambda: TransformedTargetRegressor(regressor=make_pipeline(StandardScaler(), MLPRegressor(
             hidden_layer_sizes=(16, 8), max_iter=150, random_state=42, early_stopping=False,
             shuffle=False, batch_size=256)), transformer=StandardScaler())),
    ]


def prepare(payload):
    days = [date.fromisoformat(s) for s in payload["days"]]
    products = payload["products"]
    series = np.asarray([p["quantities"] for p in products], dtype=float)
    if len(days) < 70 or not products or series.shape != (len(products), len(days)):
        raise ValueError("Cần ít nhất 70 ngày lịch và một sản phẩm có lịch sử bán hàng.")
    if any(b - a != timedelta(days=1) for a, b in zip(days, days[1:])):
        raise ValueError("Chuỗi ngày phải liên tục; ngày không bán cần điền 0.")
    if not np.isfinite(series).all() or np.any(series < 0):
        raise ValueError("Số lượng bán phải hữu hạn và không âm.")
    # Do not silently train an all-zero model when history is old/unavailable.
    if np.count_nonzero(series[:, -56:].sum(axis=0)) < 28:
        raise ValueError("Cần ít nhất 28 ngày có bán hàng trong 56 ngày gần nhất. Hãy nạp dữ liệu phù hợp trước khi huấn luyện.")
    return days, products, series


def compare(payload):
    days, products, series = prepare(payload)
    selection_metric = payload.get("selection_metric", "rmse")
    if selection_metric not in {"mae", "rmse"}:
        raise ValueError("Tiêu chí chọn mô hình phải là mae hoặc rmse.")
    n = len(days)
    # Three expanding validation windows and one untouched final test week.
    cutoffs = [n - 28, n - 21, n - 14]
    train_sets = {cutoff: training_rows(series, days, cutoff) for cutoff in cutoffs}
    results, factories = [], {}
    for key, name, lab, params, factory in candidates():
        start = time.perf_counter()
        folds, notices = [], []
        for cutoff in cutoffs:
            model = factory() if factory else None
            with warnings.catch_warnings(record=True) as caught:
                warnings.simplefilter("always", ConvergenceWarning)
                if model is not None:
                    model.fit(*train_sets[cutoff])
                pred = recursive_predict(model, series, days, cutoff, HORIZON, factory is None)
            if any(issubclass(w.category, ConvergenceWarning) for w in caught):
                notices.append("Chưa hội tụ sau số vòng lặp đã đặt.")
            folds.append({"train_end": days[cutoff-1].isoformat(), "validation_start": days[cutoff].isoformat(),
                          "validation_end": days[cutoff+6].isoformat(), **metrics(series[:, cutoff:cutoff+7], pred)})
        row = {"id": key, "name": name, "lab": lab, "parameters": params, "folds": folds,
               "mae": float(np.mean([f["mae"] for f in folds])), "rmse": float(np.sqrt(np.mean([f["rmse"]**2 for f in folds]))),
               "seconds": time.perf_counter()-start, "warnings": sorted(set(notices))}
        results.append(row)
        factories[key] = factory
    secondary = "mae" if selection_metric == "rmse" else "rmse"
    results.sort(key=lambda r: (r[selection_metric], r[secondary], r["id"]))
    winner = results[0]
    # Winner locked before the test data is evaluated.
    factory = factories[winner["id"]]
    test_cutoff = n - 7
    model = factory() if factory else None
    if model is not None:
        model.fit(*training_rows(series, days, test_cutoff))
    test_pred = recursive_predict(model, series, days, test_cutoff, 7, factory is None)
    baseline_test = recursive_predict(None, series, days, test_cutoff, 7, True)
    test = {"start": days[test_cutoff].isoformat(), "end": days[-1].isoformat(),
            **metrics(series[:, test_cutoff:], test_pred), "baseline": metrics(series[:, test_cutoff:], baseline_test),
            "actual_total": float(series[:, test_cutoff:].sum()), "predicted_total": float(test_pred.sum()),
            "bias": float(test_pred.sum()-series[:, test_cutoff:].sum())}
    # Refit the selected configuration on all available days for production forecasts.
    if model is not None:
        model.fit(*training_rows(series, days, n))
    future_days = days + [days[-1] + timedelta(days=i) for i in range(1, 8)]
    future = recursive_predict(model, series, future_days, n, 7, factory is None)
    rows = []
    for i, product in enumerate(products):
        forecast = math.ceil(float(future[i].sum()))
        rows.append({"product_id": product["id"], "name": product["name"], "category": product["category"],
                     "forecast": forecast, "stock": product["stock"], "restock": max(0, 2*forecast-product["stock"]),
                     "test_mae": metrics(series[i, test_cutoff:], test_pred[i])["mae"],
                     "history": [{"day": d.isoformat(), "quantity": float(q)} for d, q in zip(days[-28:], series[i, -28:])],
                     "test_predictions": [float(v) for v in test_pred[i]],
                     "predictions": [{"day": d.isoformat(), "quantity": float(q)} for d, q in zip(future_days[n:], future[i])]})
    rows.sort(key=lambda r: (-r["restock"], -r["forecast"], r["product_id"]))
    return {"version": 1, "sklearn_version": sklearn.__version__, "seed": 42, "horizon": 7,
            "features": FEATURES, "selection_metric": selection_metric,
            "selection": ("RMSE gộp 3 cửa sổ thời gian; hòa thì MAE, rồi mã cấu hình." if selection_metric == "rmse"
                          else "MAE trung bình 3 cửa sổ thời gian; hòa thì RMSE, rồi mã cấu hình."),
            "dataset": {**payload.get("metadata", {}), "start": days[0].isoformat(), "end": days[-1].isoformat(),
                        "days": n, "products": len(products), "samples": len(products)*(n-28),
                        "nonzero_days": int(np.count_nonzero(series.sum(axis=0)))},
            "validation_windows": 3, "comparison": results, "winner": winner, "test": test, "rows": rows}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    result = compare(json.loads(Path(args.input).read_text(encoding="utf-8")))
    Path(args.output).write_text(json.dumps(result, ensure_ascii=False, allow_nan=False), encoding="utf-8")


if __name__ == "__main__":
    main()
