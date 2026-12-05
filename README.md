# Gym Buddy

A simple, private desktop app for tracking weight loss and workouts. Built with [Electron](https://www.electronjs.org/) and plain HTML, CSS and JavaScript. There is no account, no cloud and no tracking: your data stays on your computer. (The one exception is optional online food search, which sends only the words or barcode you search for. See below.)

## Features

- **Food search**: type a food like you would in Google ("chicken breast", "banana", "pizza"), pick it, choose how many servings, and calories, protein, carbs and fat are filled in. Includes ~155 common foods, including restaurant and fast-food items. Anything missing can be entered by hand, and it becomes searchable after that.
- **Online food search and barcodes**: if a food isn't built in, choose "Search online" to look it up in [Open Food Facts](https://world.openfoodfacts.org/), a free database of millions of packaged and brand-name foods. You can also type a barcode number. Only your search text is sent, and nothing else about you leaves your computer.
- **Daily reminders**: a notification to weigh in (default 8:00 AM) and to log food (default 8:00 PM), sent only if you haven't done it yet that day. Reminders still arrive when the window is closed, and turning on "Open at login" in Settings keeps them coming every day.
- **Automatic backups**: a copy of your data every day to iCloud Drive (or a folder you choose), keeping the last 30 days, with one-click restore in Settings.
- **Workout search with calorie-burn estimates**: search ~80 exercises and activities. Enter sets & reps for lifts, just distance for running/walking/cycling, or minutes for classes and sports. Calories burned are estimated from your body weight.
- **Workout routines**: save any workout as a routine (e.g. "Push Day") and start it in one click. Weights come from your last session so you can keep progressing, and you can update the routine as it changes.
- **My Plan**: enter your current weight, goal weight, height, age and sex to get a daily calorie target. It's a deficit if you're cutting, a surplus if you're bulking, or maintenance if you're at your goal. You also get protein/carb/fat targets, an estimated goal date, and food and fast-food picks for your goal that you can log in one click.
- **Weekly check-in**: once a week, Gym Buddy compares what you ate with what the scale did, works out how much you really burn, and suggests a new calorie target that keeps you on pace. You choose whether to use it. Changes are at most 200 kcal per week, and it waits until you have at least 3 weigh-ins and 5 fully logged food days. It can also send a reminder (default 10:00 AM) when a check-in is ready.
- **Do again / Edit**: repeat any past workout, or click any logged workout or food to change it
- **Undo**: deleting a weigh-in, workout, food or routine can be undone for a few seconds
- **Copy yesterday's foods** in one click
- **Dashboard**: current weight, BMI, total lost, weekly rate, projected goal date, goal progress, and today's calories eaten, burned and protein
- **Weight**: daily weigh-ins with an interactive trend chart, 7-day moving average, and goal line
- **Body metrics**: BMI with a visual scale, healthy weight range, resting burn (BMR), total daily burn (TDEE), a suggested calorie target for your chosen pace, and an estimated body-fat percentage
- **Energy balance**: calories eaten vs. burned each day, about how much fat that adds up to (≈3500 kcal per lb), an estimated weight from what you've logged since your last weigh-in, and whether your logged deficit matches what the scale shows
- **Macro split**: protein / carbs / fat percentages over the last week
- **Goal journey (rewards)**: your path from starting weight to goal is split into levels (every 1, 2.5 or 5 lb, or any amount you like). A cartoon hot air balloon floats up a winding path in the sky as your weight moves toward your goal. Each level unlocks a reward you choose ("Pizza night", "New gym shirt"…) that you can claim. It works for bulking too.
- **Progress**: insights and personal records
- **Light and dark themes**, imperial or metric units, and JSON backup/restore

## How the estimates work

These are standard formulas, good for tracking trends. They are not medical advice.

| Estimate | Method |
|----------|--------|
| Calories burned (lifting, classes, sports) | MET values from the Compendium of Physical Activities: `MET × body weight (kg) × hours`. For lifts, time comes from your sets × reps plus rest between sets. |
| Calories burned (running, walking, hiking) | Based on distance: about 1.0 kcal per kg per km for running and 0.55 for walking |
| Calories burned (cycling) | Speed-based MET, using your time if you enter it (otherwise ~12 mph is assumed) |
| BMR | Mifflin–St Jeor equation |
| TDEE | BMR × daily-life activity level + your average logged workout burn |
| Calorie target | TDEE minus a deficit (cutting: 250–1000 kcal/day by pace) or plus a smaller surplus (bulking: 150–500 kcal/day), never below 1500 (men) / 1200 (women). 3500 kcal ≈ 1 lb, 7700 kcal ≈ 1 kg. |
| Weekly check-in | Real burn ≈ average calories eaten − (scale trend per day × 3500 kcal/lb). The scale trend is a straight-line fit over your last 14 days of weigh-ins (21 if there are too few). Days with very little food logged are skipped. Your data is trusted up to 80%, blended with the formula. The suggested target moves at most 200 kcal per check-in. |
| Macro targets | Protein ~1 g per lb of goal weight when cutting, ~0.8 g per lb of body weight otherwise; fat ~25% of calories; carbs fill the rest |
| Body fat % | Deurenberg formula (from BMI, age, sex). A rough estimate, about ±5%. |
| Food values | Approximate, mostly from USDA FoodData Central and typical restaurant nutrition info. Online results come from Open Food Facts, which is crowd-sourced, so double-check anything that looks off. |

## Getting started

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
git clone https://github.com/TylarCaddick/gym-buddy.git
cd gym-buddy
npm install
npm start
```

### Build the installable app

```bash
npm run dist          # macOS: dist/Gym Buddy-<version>-<arch>.dmg
npm run dist:win      # Windows installer
npm run dist:linux    # Linux AppImage
```

On a Mac, open the `.dmg` and drag **Gym Buddy** into **Applications**. The app isn't signed with a paid Apple developer certificate. If you download a build from someone else, macOS may say it can't verify the developer: right-click the app, choose **Open**, then **Open** again. Apps you build yourself open normally.

Turn on **Settings → Daily reminders → Open Gym Buddy when I log in** so reminders keep arriving. The first time a reminder is sent, macOS asks whether Gym Buddy may send notifications. Choose **Allow**.

## Where is my data stored?

In a single file, `gym-data.json`, in your system's app-data folder:

| OS      | Location |
|---------|----------|
| macOS   | `~/Library/Application Support/Gym Buddy/` |
| Windows | `%APPDATA%\Gym Buddy\` |
| Linux   | `~/.config/Gym Buddy/` |

### Automatic backups

Once a day, Gym Buddy saves a copy of that file to a backup folder. On a Mac with iCloud Drive, the folder is **iCloud Drive › Gym Buddy Backups**, so your data survives losing or replacing the computer. Otherwise it's **Documents/Gym Buddy Backups**. The last 30 days are kept.

In **Settings → Backups** you can:
- choose a different folder, such as Dropbox or OneDrive,
- back up right away,
- restore any day's backup. Your current data is saved to the backup folder first, so a restore can be undone.

Each backup is a plain JSON file that **Import data** can also load.

## Project layout

```
main.js            Electron main process: window, data file, daily backups, reminders, online food lookup
preload.js         Safe bridge that exposes load/save/export/import to the page
src/
  index.html       App layout (all pages)
  styles.css       Styling and light/dark themes
  js/app.js        Page rendering and event handling
  js/store.js      App data, saving, unit conversion
  js/insights.js   Calculations: trends, projections, streaks, records
  js/journey.js    Goal journey levels and rewards
  js/checkin.js    Weekly check-in: real burn from your logs and suggested calories
  js/metrics.js    BMI, BMR/TDEE, calories burned, energy balance, macro split
  js/search.js     Search-as-you-type dropdown and ranking (with optional online results)
  js/online-foods.js  Turns Open Food Facts results into loggable foods
  js/data/foods.js       Built-in food database
  js/data/exercises.js   Exercise database and calorie-burn estimator
  js/data/goal-foods.js  Food and fast-food picks for cutting, bulking and maintaining
  js/charts.js     Canvas line/bar charts with hover tooltips, progress rings
  js/icons.js      Inline SVG icons
  js/utils.js      Date, number and DOM helpers
```

## Contributing

Ideas, bug reports and pull requests are welcome.

1. Fork the repo and create a branch: `git checkout -b my-feature`
2. Make your change and test it with `npm start`
3. Open a pull request describing what you changed

Some ideas for next features: more foods and exercises (PRs to the database files are an easy first contribution!), barcode lookup, editing logged foods, and packaged installers.

## License

[MIT](LICENSE). Free to use, modify and share.
