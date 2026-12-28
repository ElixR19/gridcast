"""Write everything the site shows into web/public/data.

Every past race is predicted by models trained only on the races before it, so the
scorecard shows what the site would really have said at the time.

    python pipeline/export.py
"""
import json
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone

import numpy as np

import colony
import facts
import tracks
from features import RAW, announced, build, calendar, load
from model import train

OUT = RAW.parent.parent / "web" / "public" / "data"
FIRST_PREDICTED = 2022
GROUPS = {
    "Qualifying and grid": ["quali_gap", "grid", "front_row", "grid_loss"],
    "Driver form": ["drv_points", "drv_finish", "champ_share", "drv_quali", "drv_quali_fast", "drv_vs_mate", "rookie"],
    "Car": ["team_points", "team_quali", "team_quali_fast"],
    "Reliability": ["drv_dnf", "team_dnf"],
    "This track": ["track_finish"],
}


def why(model, field):
    parts = model.reasons(field)
    where = {f: i for i, f in enumerate(model.features)}
    table = {g: parts[:, [where[f] for f in fs if f in where]].sum(1) for g, fs in GROUPS.items()
             if any(f in where for f in fs)}
    return [{g: round(float(v[i]), 2) for g, v in table.items()} for i in range(len(field))]


def predict(past, field):
    early, pole = train("race_before_weekend", past), train("pole", past)
    cols = {"before": early.win(field), "beforePodium": early.podium(field), "pole": pole.win(field),
            "whyBefore": why(early, field)}
    if field.has_quali.iloc[0]:
        late = train("race_after_quali", past)
        cols |= {"win": late.win(field), "podium": late.podium(field), "why": why(late, field)}
    rows = []
    for i, d in enumerate(field.to_dict("records")):
        row = {"id": d["driver"], "name": d["name"], "code": d["code"], "team": d["constructor"],
               "risk": round(float(d["drv_dnf"]), 3)}
        if not d["upcoming"]:
            row |= {"quali": int(d["quali_pos"]), "grid": int(d["grid_pos"]), "finish": int(d["finish"]), "dnf": bool(d["dnf"])}
        elif d["has_quali"]:
            row |= {"quali": int(d["quali_pos"])}
        for k, v in cols.items():
            row[k] = v[i] if k.startswith("why") else round(float(v[i]), 4)
        rows.append(row)
    return sorted(rows, key=lambda r: -r.get("win", r["before"]))


def predict_season(season):
    frame = build(last=season, upcoming=True)
    when = frame.season * 100 + frame["round"]
    return [{"season": season, "round": int(rnd), "race": f.race.iloc[0], "date": f.date.iloc[0],
             "circuit": f.circuit.iloc[0], "upcoming": bool(f.upcoming.iloc[0]),
             "drivers": predict(frame[when < season * 100 + rnd], f)}
            for rnd, f in frame[frame.season == season].groupby("round")]


def record(races):
    """How the after-qualifying pick did, against always picking the car that starts first."""
    done = [r for r in races if not r["upcoming"]]
    won = lambda d: d["finish"] == 1
    return {
        "races": len(done),
        "hits": sum(won(r["drivers"][0]) for r in done),
        "top3": sum(any(won(d) for d in r["drivers"][:3]) for r in done),
        "gridHits": sum(any(won(d) and d["grid"] == 1 for d in r["drivers"]) for r in done),
        "earlyHits": sum(won(max(r["drivers"], key=lambda d: d["before"])) for r in done),
        "poleHits": sum(max(r["drivers"], key=lambda d: d["pole"])["quali"] == 1 for r in done),
    }


def calibration(races):
    """When the model says 30%, does it happen 30% of the time?"""
    bins = [(0, 0.05), (0.05, 0.15), (0.15, 0.3), (0.3, 0.5), (0.5, 0.7), (0.7, 1.01)]
    said = [(d["win"], d["finish"] == 1) for r in races if not r["upcoming"] for d in r["drivers"]]
    out = []
    for low, high in bins:
        inside = [x for x in said if low <= x[0] < high]
        if inside:
            out.append({"said": round(float(np.mean([x[0] for x in inside])), 3),
                        "happened": round(float(np.mean([x[1] for x in inside])), 3), "count": len(inside)})
    return out


def blank():
    return {"starts": 0, "wins": 0, "podiums": 0, "poles": 0, "points": 0.0, "dnfs": 0}


def tally(total, r, poles):
    total["starts"] += r["positionText"] != "W"
    total["wins"] += r["position"] == "1"
    total["podiums"] += int(r["position"]) <= 3
    total["poles"] += r["Driver"]["driverId"] in poles
    total["points"] += float(r["points"])
    total["dnfs"] += r["positionText"] != "W" and not r["positionText"].isdigit()


def people_and_teams(history, qualifying, sprints, season, teams, entries):
    drivers = {}
    career, year = defaultdict(blank), defaultdict(blank)
    team_all, team_year = defaultdict(blank), defaultdict(blank)
    results, team_of, info, tracks = defaultdict(list), {}, {}, defaultdict(lambda: defaultdict(list))
    for race in history:
        poles = {r["Driver"]["driverId"] for r in qualifying[race["season"], race["round"]] if r["position"] == "1"}
        for r in race["Results"]:
            did, tid = r["Driver"]["driverId"], r["Constructor"]["constructorId"]
            info[did], team_of[did] = r["Driver"], tid
            tally(career[did], r, poles)
            tally(team_all[tid], r, poles)
            if r["positionText"].isdigit():
                tracks[did][race["Circuit"]["circuitId"]].append(int(r["position"]))
            if int(race["season"]) == season:
                tally(year[did], r, poles)
                tally(team_year[tid], r, poles)
                results[did].append({"round": int(race["round"]), "finish": int(r["position"]),
                                     "dnf": not r["positionText"].isdigit(), "grid": int(r["grid"])})
        for r in sprints.get((race["season"], race["round"]), []):
            did, tid, p = r["Driver"]["driverId"], r["Constructor"]["constructorId"], float(r["points"])
            career[did]["points"] += p
            team_all[tid]["points"] += p
            if int(race["season"]) == season:
                year[did]["points"] += p
                team_year[tid]["points"] += p
    seats = {e["Driver"]["driverId"]: e["Constructor"]["constructorId"] for e in entries}
    for e in entries:
        info.setdefault(e["Driver"]["driverId"], e["Driver"])
    for did in dict.fromkeys([*seats, *results]):
        d = info[did]
        best = sorted((float(np.mean(v)), c, len(v)) for c, v in tracks[did].items() if len(v) >= 3)
        drivers[did] = {
            "name": f'{d["givenName"]} {d["familyName"]}', "code": d.get("code", ""), "number": d.get("permanentNumber"),
            "nationality": d.get("nationality"), "born": d.get("dateOfBirth"),
            "team": seats.get(did, team_of.get(did)), "racing": did in seats,
            "career": career[did], "year": year[did], "results": results[did],
            "bestTrack": {"circuit": best[0][1], "average": round(best[0][0], 1), "races": best[0][2]} if best else None,
        }
    for tid, t in teams.items():
        if "car" in t:
            t |= {"all": team_all[tid], "year": team_year[tid], "drivers": [d for d, s in seats.items() if s == tid]}
    return drivers


def head_to_head(season_quali, season_results):
    """Teammate score in qualifying and in the race: driverId -> {mate, quali, race}."""
    out = {}
    pairs = defaultdict(lambda: [Counter(), Counter()])
    for i, races in enumerate((season_quali, season_results)):
        for rows in races:
            teams = defaultdict(list)
            for r in rows:
                teams[r["Constructor"]["constructorId"]].append(r)
            for pair in teams.values():
                if len(pair) == 2 and (i == 0 or any(r["positionText"].isdigit() for r in pair)):
                    names = [r["Driver"]["driverId"] for r in sorted(pair, key=lambda r: int(r["position"]))]
                    pairs[tuple(sorted(names))][i][names[0]] += 1
    for (a, b), (q, r) in sorted(pairs.items(), key=lambda p: sum(p[1][0].values())):
        out[a] = {"mate": b, "quali": [q[a], q[b]], "race": [r[a], r[b]]}
        out[b] = {"mate": a, "quali": [q[b], q[a]], "race": [r[b], r[a]]}
    return out


def progression(races, sprints, key):
    totals, lines = defaultdict(float), defaultdict(list)
    for i, race in enumerate(races):
        for r in race["Results"] + sprints.get((race["season"], race["round"]), []):
            totals[r[key][key.lower() + "Id"]] += float(r["points"])
        for k, v in totals.items():
            lines[k] += [0.0] * (i - len(lines[k])) + [v]
    return lines


def main():
    seasons = sorted({int(p.name[:4]) for p in RAW.glob("*_results.json")})
    season = max(s for s in seasons if load(s, "results"))
    coming = season + 1 if len(load(season, "results")) == len(calendar(season)) else season
    history = [r for s in seasons for r in load(s, "results")]
    qualifying = {(r["season"], r["round"]): r["QualifyingResults"] for s in seasons for r in load(s, "qualifying")}
    sprints = {(r["season"], r["round"]): r["SprintResults"] for s in seasons for r in load(s, "sprint")}
    now = [r for r in history if int(r["season"]) == season]
    this_quali = [r for r in load(season, "qualifying")]

    with ProcessPoolExecutor() as pool:
        predicted = dict(zip(range(FIRST_PREDICTED, coming + 1),
                             pool.map(predict_season, range(FIRST_PREDICTED, coming + 1))))
    ahead = next((r for r in predicted[coming] if r["upcoming"]), None)

    teams = json.loads((RAW.parent / "teams.json").read_text(encoding="utf-8"))
    entries = announced(coming).get("entries") if coming > season else None
    entries = entries or [{"Driver": r["Driver"], "Constructor": r["Constructor"]} for r in now[-1]["Results"]]
    drivers = people_and_teams(history, qualifying, sprints, season, teams, entries)
    for did, score in head_to_head([q["QualifyingResults"] for q in this_quali], [r["Results"] for r in now]).items():
        if did in drivers:
            drivers[did]["mate"] = score

    circuits = {}
    for s in [*seasons, coming]:
        for r in calendar(s):
            c = r["Circuit"]
            circuits[c["circuitId"]] = {"name": c["circuitName"], "short": facts.SHORT.get(c["circuitId"], c["circuitName"]),
                                        "place": c["Location"]["locality"], "country": c["Location"]["country"]}
    last_team = {r["Driver"]["driverId"]: r["Constructor"]["constructorId"] for race in now for r in race["Results"]}
    tables = load(season, "driverstandings"), load(season, "constructorstandings")
    site = {
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "season": season, "coming": coming, "next": ahead,
        "calendar": [{"round": int(r["round"]), "race": r["raceName"], "date": r["date"], "time": r.get("time"),
                      "circuit": r["Circuit"]["circuitId"], "sprint": "Sprint" in r} for r in calendar(coming)],
        "circuits": circuits, "drivers": drivers, "teams": teams,
        "standings": {
            "drivers": [{"id": r["Driver"]["driverId"], "team": last_team[r["Driver"]["driverId"]],
                         "points": float(r["points"]), "wins": int(r["wins"])} for r in tables[0]["DriverStandings"]
                        if r["Driver"]["driverId"] in last_team],
            "teams": [{"id": r["Constructor"]["constructorId"], "points": float(r["points"]), "wins": int(r["wins"])}
                      for r in tables[1]["ConstructorStandings"]],
        },
        "progress": {"races": [r["Circuit"]["circuitId"] for r in now],
                     "drivers": progression(now, sprints, "Driver"), "teams": progression(now, sprints, "Constructor")},
        "record": {s: record(r) for s, r in predicted.items() if any(not x["upcoming"] for x in r)},
        "calibration": calibration([r for rs in predicted.values() for r in rs]),
        "replays": tracks.write_laps(OUT),
        "sprints": [int(r["round"]) for r in load(season, "sprint")],
        "facts": facts.season_facts(history, this_quali, season) + facts.circuit_facts(history),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / "site.json"
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if json.loads(json.dumps(site)) | {"updated": ""} == old | {"updated": ""}:
        site["updated"] = old["updated"]  # nothing new, so the daily run has nothing to commit
    path.write_text(json.dumps(site, ensure_ascii=False), encoding="utf-8")
    for s, races in predicted.items():
        done = [r for r in races if not r["upcoming"]]
        if done:
            (OUT / f"races-{s}.json").write_text(json.dumps(done, ensure_ascii=False), encoding="utf-8")
    done = [r for races in predicted.values() for r in races if not r["upcoming"]]
    (OUT / "tracks.json").write_text(json.dumps(tracks.tracks(history, qualifying, done), ensure_ascii=False), encoding="utf-8")
    colony.write(season, coming, OUT)
    print(f"{season} season, next race: {ahead and ahead['race']} {ahead and ahead['date']} -> {OUT}")


if __name__ == "__main__":
    main()
