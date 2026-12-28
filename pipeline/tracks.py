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


def places_moved(results):
    """How many places a finisher gains or loses on average, counting only the cars that finished."""
    cars = [r for r in results if r["positionText"].isdigit()]
    start = sorted(cars, key=lambda r: int(r["grid"]) or 99)  # 0 is a start from the pit lane
    return sum(abs(start.index(r) - i) for i, r in enumerate(sorted(cars, key=lambda r: int(r["position"])))) / len(cars)


def tracks(history, qualifying, predicted):
    """predicted: races with the model's after-qualifying chances, best first."""
    shapes = json.loads((RAW.parent / "circuits.json").read_text())
    timed = defaultdict(list)
    for race in lap_files():
        cars = [c for c in race["cars"] if not c["dnf"]]
        timed[race["circuit"]].append({
            "safety": any(kind != "VSC" for kind, *_ in race["cautions"]), "rain": race["weather"]["rain"],
            "stops": sorted(max(0, len(c["tyres"]) - 1) for c in cars)[len(cars) // 2] if cars else 0,
        })
    out = defaultdict(lambda: {"shape": None, "past": [], "timed": [], "picks": []})
    moved = defaultdict(list)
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
        moved[circuit].append(places_moved(race["Results"]))
        out[circuit]["moved"] = round(sum(moved[circuit]) / len(moved[circuit]), 2)
    for race in predicted:
        field = race["drivers"]
        pick = lambda d: {k: d[k] for k in ("id", "name", "team")} | {"won": d["finish"] == 1}
        out[race["circuit"]]["picks"].append({
            "season": race["season"], "round": race["round"], "race": race["race"],
            "model": pick(field[0]), "first": pick(next(d for d in field if d["grid"] == 1))})
    return out
