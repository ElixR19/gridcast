"""Write web/public/data/colony.json for the ant farm and the what-if machine.

It holds every race the models learn from, the trees of one model trained on all seasons
before the newest one, the newest season as unseen test races, and the next race's drivers. The neural network on
that page is not trained here: it learns in the visitor's browser from the same rows.
"""
import json

from features import build
from model import MODELS, train

NAME = "race_after_quali"


def read_tree(node, clues):
    """[clue, threshold, branch if below, branch if not], or a number for a leaf."""
    if "leaf" in node:
        return node["leaf"]
    kids = {k["nodeid"]: read_tree(k, clues) for k in node["children"]}
    return [clues.index(node["split"]), node["split_condition"], kids[node["yes"]], kids[node["no"]]]


def colony(frame, season):
    clues = MODELS[NAME]["features"]
    # Rounded before training, so the browser sees exactly the numbers the trees were built on.
    frame = frame.assign(**{c: frame[c].round(4) for c in clues})
    ahead = frame[frame.upcoming]
    everyone, frame = frame, frame[~frame.upcoming]
    model = train(NAME, frame[frame.season < season])

    def as_race(f):
        """Rows are [driver, team, finish or 0, ...clues]."""
        first = f.iloc[0]
        return {"season": int(first.season), "round": int(first["round"]), "race": first.race, "hasQuali": bool(first.has_quali),
                "rows": [[drivers.index(d["driver"]), teams.index(d["team"]), 0 if d["upcoming"] else int(d["finish"]),
                          *(float(d[c]) for c in clues)] for d in f.to_dict("records")]}

    dump = model.ranker.get_booster().get_dump(dump_format="json")
    drivers, teams = list(everyone.driver.unique()), list(everyone.team.unique())
    last = everyone.drop_duplicates("driver", keep="last").set_index("driver")
    brand = everyone.drop_duplicates("team", keep="last").set_index("team")
    return {
        "season": season, "clues": clues, "heat": model.heat, "halfLife": model.half_life,
        "trees": [read_tree(json.loads(t), clues) for t in dump],
        "drivers": [[d, last.name[d]] for d in drivers],
        "teams": [[brand.constructor[t], brand.team_name[t]] for t in teams],
        "races": [as_race(f) for _, f in frame.groupby(["season", "round"])],
        "next": as_race(ahead) if len(ahead) else None,
    }, model


def write(season, coming, out):
    data, _ = colony(build(last=coming, upcoming=True), season)
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace(".0,", ",").replace(".0]", "]")
    (out / "colony.json").write_text(text, encoding="utf-8")

