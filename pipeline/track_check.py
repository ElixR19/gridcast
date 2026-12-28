"""Would the after-qualifying model pick better if it knew how hard each track is to pass on?

Each race gets three numbers about its track, from earlier races there only:

    moved     places a finisher gains or loses on average
    held      how closely the finishing order follows the grid (1 = the same order)
    from_grid how far back the winner started

Trained on the seasons before each of 2022 to 2025, over several random starts because the
differences are small. 2026 is left out: it is the test season, and this is a choice.
None of them gave better chances than the model without a track number, so the site does not use one.

    python pipeline/track_check.py
"""
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

from backtest import measure
from features import build
from model import MODELS, BoostModel

STATS = ("moved", "held", "from_grid")
TESTS = {"no track number": [], **{s: [s] for s in STATS}, "all three": [*STATS],
         **{f"{s} x grid": [s, f"{s}_x_grid"] for s in STATS}}
STARTS = 8


def add_track(frame, pull=3):
    """A track with little history is pulled towards the average track, as if it had `pull` average races."""
    here, every, rows = defaultdict(list), [], []
    for (season, number), field in frame.groupby(["season", "round"], sort=False):
        past = here[field.circuit.iloc[0]]
        usual = np.mean(every, 0) if every else np.array([2.5, 0.75, 0.5])
        rows.append([season, number, *(np.sum(past, 0) + pull * usual if past else pull * usual) / (len(past) + pull)])
        cars = field[field.dnf == 0]
        start, finish = cars.grid_pos.rank(method="first"), cars.finish.rank()
        race = [(start - finish).abs().mean(), start.corr(finish), field.loc[field.finish.idxmin(), "grid"]]
        past.append(race)
        every.append(race)
    frame = frame.merge(pd.DataFrame(rows, columns=["season", "round", *STATS]), on=["season", "round"])
    return frame.assign(**{f"{s}_x_grid": frame[s] * frame.grid for s in STATS})


def run(job):
    test, start, season = job
    frame, setup = add_track(build(last=season)), MODELS["race_after_quali"]
    boost = {**setup["boost"], "params": {**setup["boost"]["params"], "random_state": start}}
    model = BoostModel(setup["features"] + TESTS[test], half_life=setup["half_life"], **boost)
    model.fit(frame[frame.season < season], "finish")
    return [{"test": test, "start": start, **measure(season, number, model.win(field), field.finish.to_numpy())}
            for number, field in frame[frame.season == season].groupby("round")]


def main():
    jobs = [(t, s, y) for t in TESTS for s in range(STARTS) for y in range(2022, 2026)]
    with ProcessPoolExecutor() as pool:
        table = pd.DataFrame([row for rows in pool.map(run, jobs) for row in rows])
    races = table.groupby(["test", "season", "round"])[["logloss", "hit"]].mean()
    print(f"{len(races.loc['no track number'])} races, average of {STARTS} random starts. Lower surprise is better.")
    for test in TESTS:
        r = races.loc[test]
        change = r.logloss - races.loc["no track number"].logloss
        print(f"{test:18} surprise {r.logloss.mean():.4f} ({change.mean():+.4f} +/- {2 * change.sem():.4f}), winners {r.hit.sum():.1f}")


if __name__ == "__main__":
    main()
