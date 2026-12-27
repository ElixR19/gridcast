"""Turn raw results into one row per driver per race.

Every form feature is read *before* the race's own result is added to the running
state, so a row only holds what was knowable at that point. Two groups of columns:

    FORM  known before the weekend, used to predict pole and the race
    GRID  known once qualifying is over, added for the final race prediction
"""
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"

# Teams that were renamed or sold keep their history under one id.
LINEAGE = {
    "toro_rosso": "rb", "alphatauri": "rb",
    "force_india": "aston_martin", "racing_point": "aston_martin",
    "lotus_f1": "alpine", "renault": "alpine",
    "alfa": "audi", "sauber": "audi",
    "marussia": "manor",
}
# Years when new technical rules shuffled the order: team form carries over less.
NEW_RULES = {2014, 2017, 2022, 2026}

FORM = [
    "drv_quali", "drv_quali_fast", "drv_finish", "drv_points", "drv_dnf", "drv_vs_mate",
    "team_quali", "team_quali_fast", "team_points", "team_dnf",
    "champ_share", "track_finish", "rookie",
]
GRID = ["quali_gap", "grid", "front_row", "grid_loss"]


class Average:
    """Exponentially weighted average that starts at a prior."""

    def __init__(self, prior, rate):
        self.value, self.rate = prior, rate

    def add(self, x):
        self.value += self.rate * (x - self.value)

    def fade(self, prior, keep):
        self.value = prior + keep * (self.value - prior)


def seconds(text):
    minutes, _, rest = text.rpartition(":")
    return 60 * int(minutes or 0) + float(rest)


def quali_table(race):
    """driverId -> (position, % gap to the fastest time of the last segment the driver ran in)."""
    rows = race["QualifyingResults"]
    best = {}
    for part in ("Q1", "Q2", "Q3"):
        times = [seconds(r[part]) for r in rows if r.get(part)]
        if times:
            best[part] = min(times)
    table = {}
    for r in rows:
        gaps = [100 * (seconds(r[p]) / best[p] - 1) for p in ("Q1", "Q2", "Q3") if r.get(p)]
        # Compare within a segment, because the track gets faster through the hour.
        table[r["Driver"]["driverId"]] = (int(r["position"]), min(gaps[-1], 5.0) if gaps else None)
    return table


def load(season, endpoint):
    path = RAW / f"{season}_{endpoint}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def announced(season):
    """Calendar and line-ups typed in by hand, used until the API has the new season."""
    path = RAW.parent / f"season_{season}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def calendar(season):
    return load(season, "races") or announced(season).get("races", [])


def next_race(season, done, qualifying):
    """The first race without a result, with its likely entry list, or None."""
    race = next((r for r in calendar(season) if int(r["round"]) > len(done)), None)
    if race is None:
        return None
    if race["round"] in qualifying:
        entries = qualifying[race["round"]]["QualifyingResults"]
    elif done:
        entries = done[-1]["Results"]
    else:
        entries = announced(season).get("entries", [])
    rows = [{"Driver": e["Driver"], "Constructor": e["Constructor"], "positionText": "", "position": np.nan,
             "points": 0, "grid": 0} for e in entries]
    return {**race, "Results": rows, "upcoming": True} if rows else None


def build(first=2014, last=2026, upcoming=False):
    """One row per driver per race. With upcoming=True the next race is added, without results."""
    prior = {"quali": 2.0, "finish": 12.0, "points": 0.04, "dnf": 0.12, "mate": 0.0}
    drivers = defaultdict(lambda: {
        "quali": Average(prior["quali"], 0.15), "quali_fast": Average(prior["quali"], 0.4),
        "finish": Average(prior["finish"], 0.2), "points": Average(prior["points"], 0.2),
        "dnf": Average(prior["dnf"], 0.08), "mate": Average(prior["mate"], 0.12), "starts": 0,
    })
    teams = defaultdict(lambda: {
        "quali": Average(prior["quali"], 0.15), "quali_fast": Average(prior["quali"], 0.4),
        "points": Average(prior["points"], 0.2), "dnf": Average(prior["dnf"], 0.08),
    })
    track = defaultdict(lambda: Average(0.0, 0.35))  # finishing better or worse than usual here
    out = []

    for season in range(first, last + 1):
        keep = 0.35 if season in NEW_RULES else 0.7
        for t in teams.values():
            for name in ("quali", "quali_fast", "points"):
                t[name].fade(prior[name.split("_")[0]], keep)
        for d in drivers.values():
            for name in ("quali", "quali_fast", "finish", "points"):
                d[name].fade(prior[name.split("_")[0]], keep)
        champ = defaultdict(float)
        qualifying = {r["round"]: r for r in load(season, "qualifying")}
        sprints = {r["round"]: r["SprintResults"] for r in load(season, "sprint")}

        results = load(season, "results")
        coming = next_race(season, results, qualifying) if upcoming and season == last else None
        for race in results + ([coming] if coming else []):
            circuit = race["Circuit"]["circuitId"]
            quali = quali_table(qualifying[race["round"]]) if race["round"] in qualifying else {}
            entries = [r for r in race["Results"] if r["positionText"] != "W"]
            leader = max(champ.values(), default=0)
            worst = max((g for _, g in quali.values() if g is not None), default=3.0)
            batch = []
            for r in entries:
                did = r["Driver"]["driverId"]
                tid = LINEAGE.get(r["Constructor"]["constructorId"], r["Constructor"]["constructorId"])
                d, t = drivers[did], teams[tid]
                qpos, qgap = quali.get(did, (len(entries), None))
                # 0 means a pit lane start. Before the race, qualifying order stands in for the grid.
                grid = qpos if race.get("upcoming") else int(r["grid"]) or len(entries)
                batch.append({
                    "season": season, "round": int(race["round"]), "race": race["raceName"],
                    "date": race["date"], "circuit": circuit, "driver": did,
                    "name": f'{r["Driver"]["givenName"]} {r["Driver"]["familyName"]}',
                    "code": r["Driver"].get("code", did[:3].upper()),
                    "team": tid, "constructor": r["Constructor"]["constructorId"], "team_name": r["Constructor"]["name"],
                    "drv_quali": d["quali"].value, "drv_quali_fast": d["quali_fast"].value,
                    "drv_finish": d["finish"].value, "drv_points": d["points"].value,
                    "drv_dnf": d["dnf"].value, "drv_vs_mate": d["mate"].value,
                    "team_quali": t["quali"].value, "team_quali_fast": t["quali_fast"].value,
                    "team_points": t["points"].value, "team_dnf": t["dnf"].value,
                    "champ_share": champ[did] / leader if leader else 0.0,
                    "track_finish": track[did, circuit].value,
                    "rookie": float(d["starts"] < 10),
                    "quali_pos": qpos, "quali_gap": worst if qgap is None else qgap,
                    "grid": np.log(grid), "grid_pos": grid, "front_row": float(grid <= 2),
                    "grid_loss": float(max(grid - qpos, 0)),
                    "finish": float(r["position"]), "dnf": float(not r["positionText"].isdigit()),
                    "points": float(r["points"]), "upcoming": bool(race.get("upcoming")),
                    "has_quali": bool(quali),
                })
            out += batch

            if race.get("upcoming"):
                break

            # Only now does this race become history.
            by_team = defaultdict(list)
            for row in batch:
                by_team[row["team"]].append(row)
            for row in batch:
                d = drivers[row["driver"]]
                d["quali"].add(row["quali_gap"]); d["quali_fast"].add(row["quali_gap"])
                d["dnf"].add(row["dnf"]); d["points"].add(row["points"] / 25)
                if not row["dnf"]:
                    track[row["driver"], circuit].add(row["finish"] - d["finish"].value)
                    d["finish"].add(row["finish"])
                mates = [m for m in by_team[row["team"]] if m is not row]
                if mates:
                    d["mate"].add(np.clip(row["quali_gap"] - mates[0]["quali_gap"], -1.5, 1.5))
                d["starts"] += 1
                champ[row["driver"]] += row["points"]
            for tid, rows in by_team.items():
                t = teams[tid]
                best = min(r["quali_gap"] for r in rows)
                t["quali"].add(best); t["quali_fast"].add(best)
                t["points"].add(np.mean([r["points"] for r in rows]) / 25)
                t["dnf"].add(np.mean([r["dnf"] for r in rows]))
            for s in sprints.get(race["round"], []):
                champ[s["Driver"]["driverId"]] += float(s["points"])
    return pd.DataFrame(out)


if __name__ == "__main__":
    frame = build()
    path = RAW.parent / "features.csv"
    frame.to_csv(path, index=False)
    print(f"{len(frame)} rows, {frame.groupby(['season', 'round']).ngroups} races -> {path}")
