"""Walk forward through past seasons, predicting each race from earlier races only.

2022-2025 were used to choose settings. 2026 was kept back and only scored at the end.
"""
import sys

import numpy as np
import pandas as pd

from features import build
from model import MODELS, train


def evaluate(frame, name, seasons):
    """Retrain before every race, as the live site would, using only earlier races."""
    order, rows = MODELS[name]["column"], []
    when = frame.season * 100 + frame["round"]
    for season in seasons:
        for (_, rnd), field in frame[frame.season == season].groupby(["season", "round"]):
            model = train(name, frame[when < season * 100 + rnd])
            rows.append(measure(season, rnd, model.win(field), field[order].to_numpy()))
    return pd.DataFrame(rows)


def measure(season, rnd, p, position):
    winner = position.argmin()
    podium = set(np.argsort(position)[:3])
    pick = np.argsort(-p, kind="stable")
    return {"season": season, "round": rnd, "hit": float(pick[0] == winner), "in_top3": float(winner in pick[:3]),
            "podium": len(podium & set(pick[:3])) / 3, "logloss": -np.log(max(p[winner], 1e-6)),
            "picked": p[pick[0]]}


def by_position(frame, column, order, seasons):
    """Simple guess: the historical win rate from each position in `column`, e.g. the grid."""
    rows = []
    for season in seasons:
        past = frame[frame.season < season]
        rank = past.groupby(["season", "round"])[column].rank(method="first")
        rate = (past[order] == past.groupby(["season", "round"])[order].transform("min")).groupby(rank).mean()
        for (_, rnd), field in frame[frame.season == season].groupby(["season", "round"]):
            r = field[column].rank(method="first")
            p = r.map(rate).fillna(0).to_numpy() + 0.002
            rows.append(measure(season, rnd, p / p.sum(), field[order].to_numpy()))
    return pd.DataFrame(rows)


def main():
    seasons = [int(s) for s in sys.argv[1:]] or [2022, 2023, 2024, 2025]
    frame = build()
    frame["neg_champ"] = -frame.champ_share
    tests = {
        "race, after qualifying: model": evaluate(frame, "race_after_quali", seasons),
        "race, after qualifying: grid order": by_position(frame, "grid_pos", "finish", seasons),
        "race, before weekend: model": evaluate(frame, "race_before_weekend", seasons),
        "race, before weekend: standings order": by_position(frame, "neg_champ", "finish", seasons),
        "pole: model": evaluate(frame, "pole", seasons),
        "pole: recent quali order": by_position(frame, "drv_quali_fast", "quali_pos", seasons),
    }
    table = pd.DataFrame({k: v[["hit", "in_top3", "podium", "logloss", "picked"]].mean() for k, v in tests.items()}).T
    table["races"] = [len(v) for v in tests.values()]
    print(table.round(3).to_string())


if __name__ == "__main__":
    main()
