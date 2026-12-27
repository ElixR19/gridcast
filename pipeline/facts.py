"""Fun facts worked out from the results, so every one of them can be checked.

The data starts in 2014, and facts that look back over the years say so.
"""
from collections import Counter
from datetime import date

import numpy as np

SHORT = {"americas": "Austin", "albert_park": "Melbourne", "bahrain": "Bahrain", "baku": "Baku", "catalunya": "Barcelona",
         "hungaroring": "the Hungaroring", "imola": "Imola", "interlagos": "Interlagos", "istanbul": "Istanbul",
         "jeddah": "Jeddah", "losail": "Lusail", "madring": "Madrid", "marina_bay": "Singapore", "miami": "Miami",
         "monaco": "Monaco", "monza": "Monza", "portimao": "Portimão", "red_bull_ring": "the Red Bull Ring",
         "rodriguez": "Mexico City", "sepang": "Sepang", "shanghai": "Shanghai", "silverstone": "Silverstone",
         "spa": "Spa", "suzuka": "Suzuka", "vegas": "Las Vegas", "villeneuve": "Montréal", "yas_marina": "Abu Dhabi",
         "zandvoort": "Zandvoort"}


def ordinal(n):
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def driver(r):
    return f'{r["Driver"]["givenName"]} {r["Driver"]["familyName"]}'


def age(r, race):
    return (date.fromisoformat(race["date"]) - date.fromisoformat(r["Driver"]["dateOfBirth"])).days / 365.25


def circuit_facts(races):
    average = np.mean([sum(not r["positionText"].isdigit() for r in race["Results"]) for race in races])
    out, by_track = [], {}
    for race in races:
        by_track.setdefault(race["Circuit"]["circuitId"], []).append(race)
    for track, held in by_track.items():
        name, n = SHORT.get(track, track), len(held)
        if n < 3:
            continue
        winners = [race["Results"][0] for race in held]

        def add(text):
            out.append({"circuit": track, "text": text})

        from_first = sum(w["grid"] == "1" for w in winners)
        add(f"The driver starting first has won {from_first} of the {n} races at {name} since 2014.")
        year, low = max(((race["season"], w) for race, w in zip(held, winners)), key=lambda x: int(x[1]["grid"]))
        if int(low["grid"]) >= 5:
            add(f"{driver(low)} won at {name} in {year} after starting {ordinal(int(low['grid']))}, "
                f"the furthest back of any winner there since 2014.")
        top = Counter(driver(w) for w in winners).most_common(2)
        if top[0][1] >= 2 and (len(top) == 1 or top[0][1] > top[1][1]):
            add(f"{top[0][0]} has won {top[0][1]} times at {name} since 2014, more than anyone else.")
        if len({driver(w) for w in winners[-5:]}) == 5:
            add(f"The last five races at {name} had five different winners.")
        out_rate = np.mean([sum(not r["positionText"].isdigit() for r in race["Results"]) for race in held])
        if abs(out_rate - average) > 0.7:
            more = "more" if out_rate > average else "fewer"
            add(f"About {out_rate:.1f} cars fail to finish a typical race at {name}, {more} than the average of {average:.1f}.")
    return out


def season_facts(races, qualifying, season):
    now = [r for r in races if r["season"] == str(season)]
    out = []

    def add(text):
        out.append({"circuit": None, "text": text})

    winners = [driver(r["Results"][0]) for r in now]
    add(f"{len(set(winners))} different drivers won a race in {season}.")
    best, run = (0, ""), 0
    for i, w in enumerate(winners):
        run = run + 1 if i and winners[i - 1] == w else 1
        best = max(best, (run, w))
    if best[0] >= 3:
        add(f"The longest winning streak of {season} was {best[0]} races in a row, by {best[1]}.")
    gaps = [(float(r["Results"][1]["Time"]["time"].lstrip("+")), r) for r in now
            if r["Results"][1].get("Time") and ":" not in r["Results"][1]["Time"]["time"]]
    gap, race = min(gaps, key=lambda g: g[0])
    add(f"The closest finish of {season} was the {race['raceName']}: {driver(race['Results'][0])} "
        f"beat {driver(race['Results'][1])} by {gap:.3f} seconds.")
    gap, race = max(gaps, key=lambda g: g[0])
    add(f"The biggest winning margin of {season} was {gap:.1f} seconds, by {driver(race['Results'][0])} "
        f"at the {race['raceName']}.")
    rows = [(int(r["grid"]) - int(r["position"]), r, race) for race in now for r in race["Results"]
            if r["positionText"].isdigit() and int(r["grid"])]
    gain, r, race = max(rows, key=lambda x: x[0])
    add(f"The biggest climb of {season} was {gain} places: {driver(r)} went from {ordinal(int(r['grid']))} "
        f"to {ordinal(int(r['position']))} at the {race['raceName']}.")

    ahead, pairs = Counter(), Counter()
    for q in qualifying:
        teams = {}
        for r in q["QualifyingResults"]:
            teams.setdefault(r["Constructor"]["constructorId"], []).append(driver(r))
        for pair in teams.values():
            if len(pair) == 2:
                key = tuple(sorted(pair))
                pairs[key] += 1
                ahead[key, pair[0]] += 1
    (key, name), wins = max(((k, v) for k, v in ahead.items() if pairs[k[0]] >= 8), key=lambda x: x[1] / pairs[x[0][0]])
    other = next(n for n in key if n != name)
    add(f"{name} out-qualified teammate {other} {wins} times out of {pairs[key]} in {season}, the most one-sided pairing on the grid.")

    every = [(age(r["Results"][0], r), r) for r in races]
    for pick, word in ((min, "youngest"), (max, "oldest")):
        years, race = pick(every, key=lambda x: x[0])
        add(f"The {word} race winner since 2014 is {driver(race['Results'][0])}, who was {int(years)} "
            f"at the {race['season']} {race['raceName']}.")
    low = max(races, key=lambda r: int(r["Results"][0]["grid"]))
    add(f"The furthest back anyone has started and still won since 2014 is {ordinal(int(low['Results'][0]['grid']))}, "
        f"by {driver(low['Results'][0])} at the {low['season']} {low['raceName']}.")
    first = sum(r["Results"][0]["grid"] == "1" for r in races)
    add(f"Since 2014 the driver starting first has won {first} of {len(races)} races, or {first / len(races):.0%}.")
    return out
