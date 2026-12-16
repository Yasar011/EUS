"""Line bad-day risk, trained on the public "Productivity Prediction of
Garment Employees" dataset (UCI, CC BY 4.0; 1,197 team-days from a garment
factory in Bangladesh, 2015). Predicts the chance that a line finishes more
than 5 points under its efficiency target tomorrow, from what a planner knows
the evening before (plan, overtime, style changes, the team's recent days).
Predicting the exact efficiency did not beat the planned target on future
days; ranking the risky days did (test AUC about 0.8).

The newest 20% of days are held back as a test, so the score is for days the
model never saw. Several models are compared; the best on validation wins.

    python3 ml/train_line.py            # writes public/ml/line-productivity.json
"""
import csv
import datetime as dt
import json
import os

import numpy as np

from common import MLP, export_mlp, save

HERE = os.path.dirname(__file__)
DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Saturday", "Sunday"]
FEATURES = ["sewing", "target", "log_smv", "log_wip", "wip_known", "ot_per_worker_h", "log_incentive_per_worker", "log_idle_min", "style_changes", "log_workers", "week_of_month"] + [f"day_{d[:3].lower()}" for d in DAYS] + ["last_minus_target", "avg5_minus_target", "has_history"]


def rows():
    with open(os.path.join(HERE, "data", "garments_worker_productivity.csv")) as f:
        for r in csv.DictReader(f):
            workers = max(1.0, float(r["no_of_workers"]))
            wip = r["wip"].strip()
            yield {
                "date": dt.datetime.strptime(r["date"], "%m/%d/%Y").date(),
                "x": [
                    1.0 if r["department"].strip().startswith("swe") else 0.0,
                    float(r["targeted_productivity"]),
                    np.log(float(r["smv"])),
                    np.log1p(float(wip)) if wip else 0.0,
                    1.0 if wip else 0.0,
                    float(r["over_time"]) / workers / 60.0,
                    np.log1p(float(r["incentive"]) / workers),
                    np.log1p(float(r["idle_time"])),
                    float(r["no_of_style_change"]),
                    np.log(workers),
                    float(r["quarter"].replace("Quarter", "")),
                ] + [1.0 if r["day"] == d else 0.0 for d in DAYS],
                "y": min(1.2, float(r["actual_productivity"])),
                "target": float(r["targeted_productivity"]),
                "team": (r["department"].strip()[:3], r["team"]),
            }


def add_history(data):
    """What the planner knows the evening before: the team's last result and
    its average over the last five working days (its own, not the factory's)."""
    seen = {}
    for r in data:
        h = seen.setdefault(r["team"], [])
        last = h[-1] if h else r["target"]
        avg5 = float(np.mean(h[-5:])) if h else r["target"]
        r["x"] = r["x"] + [last - r["target"], avg5 - r["target"], 1.0 if h else 0.0]
        h.append(r["y"])
    return data


def auc(p, label):
    order = np.argsort(p)
    rank = np.empty(len(p))
    rank[order] = np.arange(1, len(p) + 1)
    pos = label == 1
    return float((rank[pos].sum() - pos.sum() * (pos.sum() + 1) / 2) / (pos.sum() * (~pos).sum()))


BAD = 0.05  # a "bad day": more than 5 points under the line's target


def main():
    data = add_history(sorted(rows(), key=lambda r: (r["date"], r["team"])))
    X = np.array([r["x"] for r in data], dtype=np.float32)
    y = np.array([r["y"] for r in data], dtype=np.float32)
    tgt = np.array([r["target"] for r in data], dtype=np.float32)
    bad = (y < tgt - BAD).astype(int)
    n = len(data)
    n_test, n_val = n // 5, n // 6
    tr, va, te = slice(0, n - n_test - n_val), slice(n - n_test - n_val, n - n_test), slice(n - n_test, n)
    mu, sd = X[tr].mean(0), X[tr].std(0) + 1e-6
    # Clip to +-4 standard deviations so an odd day cannot throw the model far off.
    Z = np.clip((X - mu) / sd, -4, 4)
    base = float(bad[tr].mean())

    def brier(p, s):
        return float(np.mean((p - bad[s]) ** 2))

    results, candidates = {}, {}
    for name, sizes in [("logistic", [X.shape[1], 2]), ("net 16", [X.shape[1], 16, 2]), ("net 32", [X.shape[1], 32, 2])]:
        nets = [MLP(sizes, task="softmax", seed=s, l2=1e-3).fit(Z[tr], bad[tr], Z[va], bad[va], epochs=400, lr=1e-3, batch=32, drop=0.1 if len(sizes) > 2 else 0.0, patience=30, seed=s) for s in range(5)]
        p = np.mean([m.predict(Z[va])[:, 1] for m in nets], 0)
        results[name] = {"auc": round(auc(p, bad[va]), 3), "brier": round(brier(p, va), 4)}
        candidates[name] = nets
    pick = max(candidates, key=lambda k: results[k]["auc"])
    nets = candidates[pick]
    p_te = np.mean([m.predict(Z[te])[:, 1] for m in nets], 0)
    test = {"auc": round(auc(p_te, bad[te]), 3), "brier": round(brier(p_te, te), 4), "brier_if_always_average": round(float(np.mean((base - bad[te]) ** 2)), 4), "bad_day_share": round(float(bad[te].mean()), 3)}
    print("validation:", json.dumps(results))
    print("chosen:", pick, "x5, params:", sum(m.params for m in nets))
    print("test (newest 20% of days):", json.dumps(test))
    out = {
        "name": "Line bad-day risk",
        "question": f"Will the line finish more than {int(BAD * 100)} points under its target tomorrow?",
        "trainedOn": "Productivity Prediction of Garment Employees (UCI ML Repository, CC BY 4.0): 1,197 team-days, Jan-Mar 2015",
        "features": FEATURES, "mean": mu.tolist(), "std": sd.tolist(),
        "models": [export_mlp(m) for m in nets], "chosen": pick, "params": sum(m.params for m in nets),
        "validation": results, "test": test,
        "rows": {"train": tr.stop, "validation": va.stop - va.start, "test": te.stop - te.start},
        "range": {"smv": [float(np.exp(X[:, 2].min())), float(np.exp(X[:, 2].max()))], "workers": [float(np.exp(X[:, 9].min())), float(np.exp(X[:, 9].max()))]},
        "trainedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
    }
    save(os.path.join(HERE, "..", "public", "ml", "line-productivity.json"), out)


if __name__ == "__main__":
    main()
