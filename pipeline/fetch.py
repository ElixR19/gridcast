"""Download F1 results from the Jolpica API into data/raw, one JSON file per season and endpoint.

Finished seasons are kept on disk and never requested again. Pass --refresh to
re-download the given seasons.

    python pipeline/fetch.py 2014 2026
"""
import argparse
import json
import time
from pathlib import Path

import requests

BASE = "https://api.jolpi.ca/ergast/f1"
RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
PAGE = 100

# endpoint -> key holding the per-race rows (None: the race list itself is the data)
RACE_ENDPOINTS = {"races": None, "results": "Results", "qualifying": "QualifyingResults", "sprint": "SprintResults"}
STANDINGS = {"driverstandings": "DriverStandings", "constructorstandings": "ConstructorStandings"}

session = requests.Session()


def get(path, offset=0):
    for attempt in range(6):
        response = session.get(f"{BASE}/{path}.json", params={"limit": PAGE, "offset": offset}, timeout=30)
        if response.status_code == 429 or response.status_code >= 500:
            time.sleep(float(response.headers.get("Retry-After", 5 * (attempt + 1))))
            continue
        response.raise_for_status()
        time.sleep(0.4)  # the API allows 4 requests a second
        return response.json()["MRData"]
    raise RuntimeError(f"Gave up on {path} after repeated errors")


def fetch_races(season, endpoint):
    """All races of a season. A race can be split across pages, so rows are merged by round."""
    key, races, offset = RACE_ENDPOINTS[endpoint], {}, 0
    while True:
        data = get(f"{season}/{endpoint}", offset)
        for race in data["RaceTable"]["Races"]:
            if key and race["round"] in races:
                races[race["round"]][key].extend(race[key])
            else:
                races[race["round"]] = race
        offset += PAGE
        if offset >= int(data["total"]):
            return sorted(races.values(), key=lambda r: int(r["round"]))


def fetch_standings(season, endpoint):
    lists = get(f"{season}/{endpoint}")["StandingsTable"]["StandingsLists"]
    return lists[0] if lists else {}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("first", type=int)
    parser.add_argument("last", type=int)
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)
    for season in range(args.first, args.last + 1):
        counts = []
        for endpoint in [*RACE_ENDPOINTS, *STANDINGS]:
            path = RAW / f"{season}_{endpoint}.json"
            if path.exists() and not args.refresh:
                continue
            fetch = fetch_races if endpoint in RACE_ENDPOINTS else fetch_standings
            data = fetch(season, endpoint)
            path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            counts.append(f"{endpoint}={len(data)}")
        print(season, *counts, flush=True)


if __name__ == "__main__":
    main()
