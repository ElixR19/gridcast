"""Plackett-Luce against XGBoost, on the same races and the same inputs.

XGBoost gets three set-ups: a winner yes/no classifier, a ranker, and a regressor on
finishing position (closest to the original notebook). Its settings are chosen on
2022-2025, then every model is scored on 2026, retraining before each race.

    python pipeline/compare.py tune
    python pipeline/compare.py score
"""
import itertools
import json
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd
from xgboost import XGBClassifier, XGBRanker, XGBRegressor

from backtest import measure
from features import RAW, build
from model import MODELS, train

SETTINGS = RAW.parent / "xgboost_settings.json"
KINDS = ("winner", "ranker", "position")
GRID = [dict(zip(("max_depth", "n_estimators", "learning_rate", "min_child_weight"), v))
        for v in itertools.product((1, 2, 3, 5), (100, 300), (0.03, 0.1), (1, 10))]
HEAT = (0.25, 0.5, 1, 2, 4)  # how sharply scores turn into chances


def fit(kind, params, past, name):
    column = MODELS[name]["column"]
    x, order = past[MODELS[name]["features"]], past[column]
    race = past.season * 100 + past["round"]
    age = past.season.max() - past.season
    weight = 0.5 ** (age / MODELS[name]["half_life"])
    common = dict(params, subsample=0.8, colsample_bytree=0.8, random_state=0, n_jobs=1)
    if kind == "winner":
        won = order == order.groupby(race).transform("min")
        return XGBClassifier(**common).fit(x, won, sample_weight=weight)
    if kind == "ranker":
        relevance = (4 - order).clip(lower=0)
        return XGBRanker(objective="rank:pairwise", **common).fit(
            x, relevance, qid=race, sample_weight=weight.groupby(race).first())
    return XGBRegressor(**common).fit(x, order, sample_weight=weight)


def scores(kind, model, field, name):
    x = field[MODELS[name]["features"]]
    if kind == "winner":
        return np.log(model.predict_proba(x)[:, 1])
    return model.predict(x) * (-1 if kind == "position" else 1)


def chances(score, heat):
    p = np.exp(heat * (score - score.max()))
    return p / p.sum()


def tune_one(job):
    """Average log loss over 2022-2025 for each heat, retraining once a season."""
    name, kind, params = job
    frame, column, losses = build(last=2025), MODELS[name]["column"], {h: [] for h in HEAT}
    for season in range(2022, 2026):
        model = fit(kind, params, frame[frame.season < season], name)
        for _, field in frame[frame.season == season].groupby("round"):
            s = scores(kind, model, field, name)
            for h in HEAT:
                losses[h].append(measure(season, 0, chances(s, h), field[column].to_numpy())["logloss"])
    heat = min(HEAT, key=lambda h: np.mean(losses[h]))
    return name, kind, params, heat, float(np.mean(losses[heat]))


def tune():
    jobs = [(n, k, p) for n in MODELS for k in KINDS for p in GRID]
    best = {}
    with ProcessPoolExecutor() as pool:
        for name, kind, params, heat, loss in pool.map(tune_one, jobs, chunksize=4):
            key = f"{name}/{kind}"
            if key not in best or loss < best[key]["logloss"]:
                best[key] = {"params": params, "heat": heat, "logloss": round(loss, 3)}
    SETTINGS.write_text(json.dumps(best, indent=2))
    print(json.dumps(best, indent=1))


def score_one(job):
    name, season = job
    frame, column, rows = build(last=season), MODELS[name]["column"], []
    best = json.loads(SETTINGS.read_text())
    when = frame.season * 100 + frame["round"]
    for rnd, field in frame[frame.season == season].groupby("round"):
        past, actual = frame[when < season * 100 + rnd], field[column].to_numpy()
        found = {"Plackett-Luce": train(name, past, linear=True).win(field)}
        for kind in KINDS:
            b = best[f"{name}/{kind}"]
            found[f"XGBoost {kind}"] = chances(scores(kind, fit(kind, b["params"], past, name), field, name), b["heat"])
        rows += [{"task": name, "model": m, **measure(season, rnd, p, actual)} for m, p in found.items()]
    return rows


def score():
    jobs = [(n, s) for n in MODELS for s in range(2022, 2027)]
    with ProcessPoolExecutor() as pool:
        rows = pd.DataFrame([r for part in pool.map(score_one, jobs) for r in part])
    rows.to_csv(RAW.parent / "comparison.csv", index=False)
    for label, part in (("2022-2025 (used for tuning)", rows[rows.season < 2026]), ("2026 (held back)", rows[rows.season == 2026])):
        print(label)
        print(part.groupby(["task", "model"], sort=False)[["hit", "in_top3", "podium", "logloss"]].mean().round(3).to_string())


if __name__ == "__main__":
    {"tune": tune, "score": score}[sys.argv[1]]()
