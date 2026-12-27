"""How far should teams and drivers shift in the title simulator? Scores the real 2016 to 2026 titles.

Every season is played out from its first race, using a model trained only on the seasons before.
The chosen shift is SHIFT in web/src/season-sim.ts.

    python pipeline/title_check.py
"""
import numpy as np

from features import build
from model import train

RACE = np.array([25, 18, 15, 12, 10, 8, 6, 4, 2, 1] + [0] * 20)


def title_odds(score, team, risk, races, shift, rng, seasons=8000):
    n = len(score)
    _, team = np.unique(team, return_inverse=True)
    speed = score + rng.normal(0, shift, (seasons, team.max() + 1))[:, team] + rng.normal(0, shift, (seasons, n))
    points = np.zeros((seasons, n))
    for _ in range(races):
        draw = np.where(rng.random((seasons, n)) < risk, -np.inf, speed + rng.gumbel(size=(seasons, n)))
        points += np.where(np.isinf(draw), 0, RACE[(-draw).argsort(1).argsort(1)])
    return np.bincount(points.argmax(1), minlength=n) / seasons


def main():
    frame, setups = build(), []
    for season in range(2016, frame.season.max() + 1):
        year = frame[frame.season == season]
        first = year[year["round"] == 1]
        champion = year.groupby("driver").points.sum().idxmax()
        score = train("race_before_weekend", frame[frame.season < season]).score(first)
        setups.append((first, score, year["round"].nunique(), list(first.driver).index(champion)))
    for shift in (0, 0.25, 0.5, 0.75, 1):
        rng = np.random.default_rng(1)
        odds = [title_odds(s, f.team, f.drv_dnf.to_numpy(), n, shift, rng) for f, s, n, _ in setups]
        said = [o[c] for o, (*_, c) in zip(odds, setups)]
        right = sum(o.argmax() == c for o, (*_, c) in zip(odds, setups))
        print(f"shift {shift}: surprise {-np.mean(np.log(np.maximum(said, 1e-4))):.3f}, favourite won {right} of {len(said)}",
              [round(float(p), 2) for p in said])


if __name__ == "__main__":
    main()
