"""Circuit history for the track pages, and one file of lap data per season for the replays."""
import json
from collections import defaultdict

from features import RAW

LAPS = RAW.parent / "laps"


def lap_files():
    files = [json.loads(p.read_text(encoding="utf-8")) for p in LAPS.glob("*.json")]
    return sorted(files, key=lambda r: (r["season"], r["round"]))


def write_laps(out):
    """Returns the rounds that can be replayed: season -> [round, ...]."""
    seasons = defaultdict(list)
    for race in lap_files():
        seasons[race["season"]].append(race)
    for season, races in seasons.items():
        (out / f"laps-{season}.json").write_text(json.dumps(races, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return {s: [r["round"] for r in races] for s, races in seasons.items()}


def tracks(history, qualifying):
    shapes = json.loads((RAW.parent / "circuits.json").read_text())
    timed = defaultdict(list)
    for race in lap_files():
        cars = [c for c in race["cars"] if not c["dnf"]]
        timed[race["circuit"]].append({
            "safety": any(kind != "VSC" for kind, *_ in race["cautions"]), "rain": race["weather"]["rain"],
            "stops": sorted(max(0, len(c["tyres"]) - 1) for c in cars)[len(cars) // 2] if cars else 0,
        })
    out = defaultdict(lambda: {"shape": None, "past": [], "timed": []})
    for circuit, shape in shapes.items():
        out[circuit]["shape"] = shape
    for race in history:
        circuit, key = race["Circuit"]["circuitId"], (race["season"], race["round"])
        winner = next(r for r in race["Results"] if r["position"] == "1")
        pole = next((r for r in qualifying.get(key, []) if r["position"] == "1"), None)
        out[circuit]["past"].append({
            "season": int(race["season"]), "round": int(race["round"]), "race": race["raceName"],
            "id": winner["Driver"]["driverId"], "name": f'{winner["Driver"]["givenName"]} {winner["Driver"]["familyName"]}',
            "team": winner["Constructor"]["constructorId"], "grid": int(winner["grid"]), "laps": int(winner["laps"]),
            "pole": pole and pole["Driver"]["driverId"],
        })
        out[circuit]["timed"] = timed.get(circuit, [])
    return out
