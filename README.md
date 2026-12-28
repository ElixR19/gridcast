# Gridcast

Race win and pole predictions for motor racing fans, scored after every race. Built like an old arcade racer.

**[Play it here](https://gridcast-nine.vercel.app)**

![The home page, with a pixel art grandstand and the predicted starting grid](docs/home.png)

**Predictions**

- **Forecasts** for the next race: chances of winning, a podium and pole, and what helps or hurts each driver
- **Scorecard** of every prediction since 2022 next to what happened
- **Standings**, plus driver, team, car and track pages, and fun facts worked out from the results

**The arcade**

- **Ant farm:** watch a race travel through the model, in training and then in a test it has never seen
- **What-if machine:** drag the cars around the grid and the model predicts again
- **Race replay:** every car on the real track shape, with the lap chart and a commentary
- **Tyre wall:** every team's tyre strategy for the same races
- **Driver select:** put any two drivers head to head
- **Beat the model:** ten real races with the year hidden, you against the model
- **Title simulator:** plays the rest of the season 10,000 times

![The ant farm, with race data falling through the layers of a small neural network](docs/ant-farm.png)

## How the predictions work

1. `pipeline/fetch.py` downloads results since 2014 from the [Jolpica API](https://github.com/jolpica/jolpica-f1).
2. `pipeline/features.py` turns them into one row per driver per race: qualifying pace, grid position, recent form, the car, reliability. A row only uses what was known before that race.
3. `pipeline/model.py` trains three models. They give each driver a score, and a driver's share of the field's total is their chance of winning.
4. `pipeline/export.py` predicts the next race, replays every past one, and writes the site's data.

| 2026, 23 races | Model | Simple guess |
|---|---|---|
| Winner, after qualifying | **16** | 15 (whoever starts first) |
| Winner, before the weekend | 6 | 9 (championship leader) |
| Pole | 4 | 3 (best recent qualifier) |

Settings were chosen on 2022 to 2025, and 2026 was kept back as the test. From 2022 to 2026 the after-qualifying model picked 67 of 115 winners, against 66 for the driver starting first. Its main advantage is better percentages. The scorecard also shows this track by track.

The after-qualifying model does not know which track it is predicting. `pipeline/track_check.py` tests three measures of how hard each track is to pass on. None made its chances more accurate on 2022 to 2025, so it still works without one.

`pipeline/compare.py` compares a linear ranking model (Plackett-Luce) with XGBoost on the same inputs. XGBoost won for the race after qualifying, so the site uses it there and the simpler model elsewhere.

**Known limits:** no weather, practice times or upgrades, so forecasts before qualifying are weak. Until the official grid is out, qualifying order stands in for it, so grid penalties are missed.

## How the ant farm works

It has two colonies, and both really run in the browser.

- **The trees** are the kind of model behind the site's after-qualifying forecasts. This one is trained on seasons before 2026 and tested on 2026. `pipeline/colony.py` saves all of its trees, and a test checks that the page and XGBoost give the same scores.
- **The network** is there to teach. It is a small neural network with a two-number embedding for every driver and team, trained live from a new random start each time (`web/src/brain.ts`). It does not make the site's forecasts.

## Run it

Needs Python 3.12 and Node 22.

```bash
pip install -r requirements.txt
python pipeline/fetch.py 2014 2026   # skips seasons already in data/raw
python pipeline/fetch_laps.py 2023 2026   # lap times and tyres, skips races already in data/laps
python pipeline/export.py
python -m pytest

cd web
npm install
npm test
npm run dev
```

## Put it online

The site is static files, so any host works. For [Vercel](https://vercel.com), import the repository, set the root directory to `web` and select Deploy.

`.github/workflows/update.yml` fetches new results every morning, and every two hours at weekends. It predicts again and commits what changed, and Vercel publishes each commit. GitHub pauses scheduled workflows after 60 days without activity in a public repository, so check the Actions tab before a new season starts.

## Each new season

- `data/season_YYYY.json` holds the calendar and line-ups until the API has them.
- `data/teams.json` holds car names, engines and team colours.

## Credits

Results come from [Jolpica](https://github.com/jolpica/jolpica-f1). Lap times, tyres, safety cars and track shapes come from [OpenF1](https://openf1.org), which starts in 2023. Both are shared under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), so this site must stay non-commercial.

This project is unofficial and is not associated in any way with the Formula 1 companies. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trade marks of Formula One Licensing B.V.
