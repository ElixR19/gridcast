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
