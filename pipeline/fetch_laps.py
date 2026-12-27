"""Download lap times, tyres, pit stops, safety cars and track shapes from OpenF1.

Writes one small file per race for the replay and the tyre strategy pages, and one file with
the outline of every circuit. OpenF1 starts in 2023. Files that exist are not requested again.

    python pipeline/fetch_laps.py 2023 2026
"""
import json
import sys
import time
from datetime import datetime, timedelta

import requests

from features import RAW, load

BASE = "https://api.openf1.org/v1"
OUT = RAW.parent / "laps"
SHAPES = RAW.parent / "circuits.json"
TYRES = {"SOFT": "S", "MEDIUM": "M", "HARD": "H", "INTERMEDIATE": "I", "WET": "W"}

session = requests.Session()


def get(path, query):
    # Written out by hand because the date filters use < and >, which must not follow an equals sign.
    url = f"{BASE}/{path}?" + "&".join(query)
    for attempt in range(8):
        time.sleep(2.1)  # the free API allows 30 requests a minute
        response = session.get(url, timeout=90)
        if response.status_code == 404:  # its way of saying "no rows"
            return []
        if response.status_code == 429 or response.status_code >= 500:
            time.sleep(10 * (attempt + 1))
            continue
        response.raise_for_status()
        return response.json()
    raise RuntimeError(f"Gave up on {url}")


def when(text):
    return datetime.fromisoformat(text)


def crossings(laps, start):
    """Seconds since the start at which a car finished each lap. Gaps in the timing are filled evenly."""
    begins = {r["lap_number"]: (when(r["date_start"]) - start).total_seconds() for r in laps if r["date_start"]}
    ends = {}
    for r in laps:
        n = r["lap_number"]
        if n + 1 in begins:
            ends[n] = begins[n + 1]
        elif n in begins and r["lap_duration"]:
            ends[n] = begins[n] + r["lap_duration"]
    if not ends:
        return []
    out, before = [], (0, 0.0)
    for n in sorted(ends):
        for k in range(before[0] + 1, n + 1):
            out.append(round(before[1] + (ends[n] - before[1]) * (k - before[0]) / (n - before[0]), 1))
        before = (n, ends[n])
    return out


def cautions(messages, start):
    """[kind, from, to] in seconds: SC safety car, VSC virtual safety car, RED race stopped."""
    out, running, cleared, reopened = [], {}, None, None

    def close(t, *kinds):
        for kind in kinds:
            if kind in running:
                out.append([kind, running.pop(kind), t])

    for m in sorted(messages, key=lambda m: m["date"]):
        text, t = (m["message"] or "").upper(), round((when(m["date"]) - start).total_seconds())
        if t < 0:
            continue
        if "DEPLOYED" in text and ("SAFETY CAR" in text or "VSC" in text):
            kind = "VSC" if "VIRTUAL" in text or "VSC" in text else "SC"
            close(t, "VSC")
            running.setdefault(kind, t)
        elif "VSC ENDING" in text or "VIRTUAL SAFETY CAR ENDING" in text or "SAFETY CAR IN THIS LAP" in text:
            close(t, "SC", "VSC")
        elif (red := m["flag"] == "RED" or text.startswith("RED FLAG")) or "RACE WILL RESUME" in text:
            # The red flag itself is sometimes missing from the feed. Then the stop began when the track was cleared.
            begin = t if red or cleared is None else max([cleared, *running.values()])
            close(begin, "SC", "VSC")
            if "RED" not in running:
                running["RED"], reopened = begin, None
        elif text.startswith(("STANDING START", "ROLLING START")):
            close(t, "RED")
        elif m["flag"] == "CHEQUERED":
            close(reopened or t, "RED")  # no restart message: use the moment the track was cleared
            close(t, "SC", "VSC")
        elif m["flag"] == "CLEAR" and m["scope"] == "Track":
            cleared, reopened = t, reopened or t
            close(t, "SC", "VSC")
    return sorted(out, key=lambda c: c[1])


def lights_out(laps, messages):
    """The moment the race began, or None if the first laps were not timed."""
    begins = {n: [when(r["date_start"]) for r in laps if r["date_start"] and r["lap_number"] == n] for n in (1, 2)}
    if not begins[1] and not begins[2]:
        return None
    if begins[1] and begins[2] and min(begins[2]) - min(begins[1]) < timedelta(seconds=50):
        # A race stopped on its first lap has lap 1 timed from the restart. The real start is in the messages.
        return min(when(m["date"]) for m in messages if m["message"] == "SESSION STARTED")
    return min(begins[1] + begins[2])


def race_file(race, key):
    q = [f"session_key={key}"]
    laps, stints, pits, messages = get("laps", q), get("stints", q), get("pit", q), get("race_control", q)
    start = lights_out(laps, messages)
    if start is None:
        return None
    flags, weather = cautions(messages, start), get("weather", q)
    during = [w for w in weather if when(w["date"]) >= start] or weather
    distance, cars = int(race["Results"][0]["laps"]), []
    for r in race["Results"]:
        # A driver disqualified after the race can be listed with no laps, but they did drive.
        done = distance if r["status"] == "Disqualified" else int(r["laps"])
        number = int(r["number"])
        mine = lambda rows: [x for x in rows if x["driver_number"] == number]
        ends = crossings(mine(laps), start)
        cars.append({
            "id": r["Driver"]["driverId"], "name": f'{r["Driver"]["givenName"]} {r["Driver"]["familyName"]}',
            "code": r["Driver"].get("code", ""), "number": r["number"], "team": r["Constructor"]["constructorId"],
            "grid": int(r["grid"]), "finish": int(r["position"]), "status": r["status"],
            "dnf": not r["positionText"].isdigit(), "laps": ends[:done],
            "tyres": [[TYRES.get(s["compound"], "?"), s["lap_start"], s["lap_end"], s["tyre_age_at_start"] or 0]
                      for s in sorted(mine(stints), key=lambda s: s["stint_number"]) if s["lap_start"] and s["lap_end"]],
            "stops": [[p["lap_number"], p.get("stop_duration"), p.get("lane_duration") or p.get("pit_duration")] for p in mine(pits)],
        })
    mean = lambda name: round(sum(w[name] for w in during) / len(during)) if during else None
    return {"season": int(race["season"]), "round": int(race["round"]), "race": race["raceName"], "date": race["date"],
            "circuit": race["Circuit"]["circuitId"], "cars": cars, "cautions": flags,
            "weather": {"air": mean("air_temperature"), "track": mean("track_temperature"),
                        "rain": any(w["rainfall"] for w in during)}}


def outline(key):
    """The circuit as x, y points on a 0 to 1000 square, from one car's fastest lap."""
    laps = [r for r in get("laps", [f"session_key={key}"]) if r["lap_duration"] and r["date_start"] and not r["is_pit_out_lap"]]
    for lap in sorted(laps, key=lambda r: r["lap_duration"])[:4]:
        begin = when(lap["date_start"])
        end = begin + timedelta(seconds=lap["lap_duration"])
        iso = lambda t: t.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3]
        rows = get("location", [f"session_key={key}", f"driver_number={lap['driver_number']}", f"date>={iso(begin)}", f"date<{iso(end)}"])
        points = [(r["x"], r["y"]) for r in rows if r["x"] or r["y"]]
        if len(points) < 150:
            continue
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        size = max(max(xs) - min(xs), max(ys) - min(ys))
        # y grows upwards on a map and downwards on a screen
        return [[round(1000 * (x - min(xs)) / size), round(1000 * (max(ys) - y) / size)] for x, y in points]
    return None


def main(first, last):
    OUT.mkdir(parents=True, exist_ok=True)
    shapes = json.loads(SHAPES.read_text()) if SHAPES.exists() else {}
    for season in range(last, first - 1, -1):
        races = [r for r in load(season, "results")]
        need = [r for r in races if not (OUT / f"{season}-{r['round']}.json").exists() or r["Circuit"]["circuitId"] not in shapes]
        if not need:
            continue
        sessions = {s["date_start"][:10]: s["session_key"] for s in get("sessions", [f"year={season}", "session_name=Race"])}
        for race in need:
            day = when(race["date"])
            # A night race can be on the next day in UTC.
            key = next((sessions[d] for d in (race["date"], str((day + timedelta(1)).date()), str((day - timedelta(1)).date())) if d in sessions), None)
            if key is None:
                print(season, race["round"], "not on OpenF1", flush=True)
                continue
            path = OUT / f"{season}-{race['round']}.json"
            if not path.exists():
                data = race_file(race, key)
                if data:
                    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            circuit = race["Circuit"]["circuitId"]
            if circuit not in shapes and (shape := outline(key)):
                shapes[circuit] = shape
                SHAPES.write_text(json.dumps(shapes, separators=(",", ":")))
            print(season, race["round"], race["raceName"], "laps" if path.exists() else "no laps", "shape" if circuit in shapes else "no shape", flush=True)


if __name__ == "__main__":
    main(int(sys.argv[1]), int(sys.argv[2]))
