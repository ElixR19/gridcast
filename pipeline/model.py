"""Ranking models for a field of drivers.

RankModel gives each driver a strength score from a weighted sum of their stats.
BoostModel gets the score from boosted decision trees instead. Both turn scores into
chances the same way. The chance of winning is a driver's share of the
field (a softmax), and podium chances follow by filling second and third place from the
drivers left over. This is the Plackett-Luce model, so win and podium chances always
agree with each other and add up to 100% and 300%.
"""
import numpy as np
from scipy.optimize import minimize
from xgboost import DMatrix, XGBRanker

from features import FORM, GRID


class FieldModel:
    def win(self, field):
        s = self.score(field)
        p = np.exp(s - s.max())
        return p / p.sum()

    def podium(self, field):
        p = self.win(field)
        n, top3 = len(p), p.copy()
        for i in range(n):
            second = p * p[i] / (1 - p[i])
            second[i] = 0
            top3 += second
            for j in range(n):
                if j != i:
                    third = p * p[i] * p[j] / (1 - p[i]) / max(1 - p[i] - p[j], 1e-9)
                    third[[i, j]] = 0
                    top3 += third
        return top3


class RankModel(FieldModel):
    def __init__(self, features, places=3, l2=3.0, half_life=3.0):
        self.features, self.places, self.l2, self.half_life = features, places, l2, half_life

    def fit(self, frame, order):
        """order: column with the finishing (or qualifying) position to learn from."""
        x = frame[self.features].to_numpy(float)
        self.mean, self.std = x.mean(0), x.std(0) + 1e-9
        x = (x - self.mean) / self.std
        newest = frame["season"].max()
        stages = []
        for (season, _), idx in frame.groupby(["season", "round"], sort=False).indices.items():
            idx = idx[np.argsort(frame[order].to_numpy()[idx], kind="stable")]
            weight = 0.5 ** ((newest - season) / self.half_life)
            stages += [(x[idx[place:]], weight) for place in range(self.places)]

        def loss(w):
            total, grad = 0.5 * self.l2 * w @ w, self.l2 * w
            for field, weight in stages:
                s = field @ w
                top = s.max()
                p = np.exp(s - top)
                z = p.sum()
                total += weight * (np.log(z) + top - s[0])
                grad = grad + weight * (p @ field / z - field[0])
            return total, grad

        self.weights = minimize(loss, np.zeros(x.shape[1]), jac=True, method="L-BFGS-B").x
        return self

    def score(self, field):
        return (field[self.features].to_numpy(float) - self.mean) / self.std @ self.weights

    def reasons(self, field):
        """How far each feature moves a driver from the average of this field."""
        z = (field[self.features].to_numpy(float) - self.mean) / self.std
        return (z - z.mean(0)) * self.weights


class BoostModel(FieldModel):
    def __init__(self, features, params, heat, half_life):
        self.features, self.params, self.heat, self.half_life = features, params, heat, half_life

    def fit(self, frame, order):
        race = frame.season * 100 + frame["round"]
        weight = 0.5 ** ((frame.season.max() - frame.season) / self.half_life)
        self.ranker = XGBRanker(objective="rank:pairwise", subsample=0.8, colsample_bytree=0.8,
                                n_jobs=1, **{"random_state": 0, **self.params})
        # Winning counts 3, second 2, third 1, everyone else 0.
        self.ranker.fit(frame[self.features], (4 - frame[order]).clip(lower=0), qid=race,
                        sample_weight=weight.groupby(race).first())
        return self

    def score(self, field):
        return self.heat * self.ranker.predict(field[self.features]).astype(float)

    def reasons(self, field):
        parts = self.ranker.get_booster().predict(DMatrix(field[self.features]), pred_contribs=True)[:, :-1]
        return self.heat * (parts - parts.mean(0))


# Settings picked on 2022-2025 (see backtest.py and compare.py).
# column = the result each model learns from.
MODELS = {
    "race_after_quali": {"column": "finish", "half_life": 5.0, "l2": 3.0, "features": [
        "drv_points", "team_points", "champ_share", "drv_vs_mate", "drv_dnf", *GRID],
        # XGBoost beat the linear model here, and only here, in compare.py.
        "boost": {"heat": 2.0, "params": {
            "max_depth": 2, "n_estimators": 300, "learning_rate": 0.03, "min_child_weight": 10}}},
    "race_before_weekend": {"column": "finish", "half_life": 2.0, "l2": 30.0, "features": FORM},
    "pole": {"column": "quali_pos", "half_life": 5.0, "l2": 30.0, "features": FORM},
}


def train(name, frame, linear=False):
    s = MODELS[name]
    if "boost" in s and not linear:
        model = BoostModel(s["features"], half_life=s["half_life"], **s["boost"])
    else:
        model = RankModel(s["features"], l2=s["l2"], half_life=s["half_life"])
    return model.fit(frame, s["column"])
