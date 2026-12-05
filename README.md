# Gym Buddy

A simple, private desktop app for tracking weight loss and workouts. Built with [Electron](https://www.electronjs.org/) and plain HTML, CSS and JavaScript. There is no account, no cloud and no tracking: your data stays on your computer.

## Features

- **Dashboard**: current weight with 7-day average, total lost, weekly rate, projected goal date, goal progress bar, today's calorie/protein/workout rings, recent workouts, and achievements
- **Weight**: daily weigh-ins with an interactive trend chart (hover for details), a 7-day moving average line, goal line, and 30d/90d/1y/All ranges
- **Workouts**: strength (exercises, sets, reps, weight), cardio (time, distance) or other. Shows what you lifted *last time* for each exercise and flags new personal records.
- **Nutrition**: log meals with calories and protein, set daily targets, quick-add recent foods, browse past days, and see a 14-day calorie chart
- **Progress**: insights (weekly rate with healthy-range advice, projected goal date, 7-day averages), body measurements with change over time, and 15 achievements to unlock
- **Light and dark themes**
- **Units**: imperial (lb, mi, in) or metric (kg, km, cm), with existing data converted when you switch
- **Backup**: export and import all of your data as a JSON file

## Getting started

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
git clone https://github.com/<your-username>/gym-buddy.git
cd gym-buddy
npm install
npm start
```

## Where is my data stored?

In a single file, `gym-data.json`, in your system's app-data folder:

| OS      | Location |
|---------|----------|
| macOS   | `~/Library/Application Support/Gym Buddy/` |
| Windows | `%APPDATA%\Gym Buddy\` |
| Linux   | `~/.config/Gym Buddy/` |

## Project layout

```
main.js            Electron main process: window and reading/writing the data file
preload.js         Safe bridge that exposes load/save/export/import to the page
src/
  index.html       App layout (all pages)
  styles.css       Styling and light/dark themes
  js/app.js        Page rendering and event handling
  js/store.js      App data, saving, unit conversion
  js/insights.js   Calculations: trends, projections, streaks, records, achievements
  js/charts.js     Canvas line/bar charts with hover tooltips, progress rings
  js/icons.js      Inline SVG icons
  js/utils.js      Date, number and DOM helpers
```

## Contributing

Ideas, bug reports and pull requests are welcome.

1. Fork the repo and create a branch: `git checkout -b my-feature`
2. Make your change and test it with `npm start`
3. Open a pull request describing what you changed

Some ideas for next features: workout templates/routines, a rest timer, a food database, progress photos, and packaged installers.

## License

[MIT](LICENSE). Free to use, modify and share.
