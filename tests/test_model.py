import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import features
from model import MODELS, train


@pytest.fixture(scope="module")
def frame():
    return features.build(2022, 2024)


def test_features_do_not_see_the_result(frame, monkeypatch):
    """Reversing a race's finishing order must not change that race's own features."""
    real = features.load

    def reversed_last_race(season, endpoint):
        races = real(season, endpoint)
        if season == 2024 and endpoint == "results":
            rows = races[-1]["Results"]
            for r, (pos, text, pts) in zip(rows, [(r["position"], r["positionText"], r["points"]) for r in rows][::-1]):
                r["position"], r["positionText"], r["points"] = pos, text, pts
        return races

    monkeypatch.setattr(features, "load", reversed_last_race)
    changed = features.build(2022, 2024)
    last = (frame.season == 2024) & (frame["round"] == frame[frame.season == 2024]["round"].max())
    merged = frame[last].merge(changed[changed.season == 2024], on=["round", "driver"])
    assert (merged.finish_x != merged.finish_y).any()
    for column in features.FORM + features.GRID:
        np.testing.assert_allclose(merged[f"{column}_x"], merged[f"{column}_y"])


def test_form_features_do_not_see_qualifying(frame, monkeypatch):
    real = features.quali_table
    monkeypatch.setattr(features, "quali_table", lambda race: {
        d: (99, 1.0) for d in real(race)} if (race["season"], race["round"]) == ("2024", "24") else real(race))
    changed = features.build(2022, 2024)
    np.testing.assert_allclose(frame[features.FORM], changed[features.FORM])


@pytest.mark.parametrize("name", MODELS)
def test_chances_add_up(frame, name):
    model = train(name, frame)
    for _, field in frame[frame.season == 2024].groupby("round"):
        win, podium = model.win(field), model.podium(field)
        assert win.sum() == pytest.approx(1)
        assert podium.sum() == pytest.approx(3)
        assert (podium >= win - 1e-9).all() and podium.max() <= 1 + 1e-9


def test_ant_farm_trees_match_the_model():
    """Walking the exported trees by hand gives the same scores as XGBoost."""
    import colony
    data, model = colony.colony(features.build(2023, 2024), 2024)
    assert {r["season"] for r in data["races"]} == {2023, 2024}

    def walk(tree, clues):
        while isinstance(tree, list):
            tree = tree[2] if np.float32(clues[tree[0]]) < np.float32(tree[1]) else tree[3]
        return tree

    rows = data["races"][-1]["rows"]
    by_hand = np.array([data["heat"] * sum(walk(t, r[3:]) for t in data["trees"]) for r in rows])
    import pandas as pd
    real = model.score(pd.DataFrame([r[3:] for r in rows], columns=data["clues"]))
    np.testing.assert_allclose(by_hand - by_hand.mean(), real - real.mean(), atol=1e-5)
