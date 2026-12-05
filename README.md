# Gym Buddy

A simple, private desktop app for tracking weight loss and workouts. Built with [Electron](https://www.electronjs.org/) and plain HTML, CSS and JavaScript. There is no account, no cloud and no tracking: your data stays on your computer.

## Features

- **Dashboard**: current weight, total lost, distance to goal, a goal progress bar, workouts this week, and a weekly streak
- **Weight log**: daily weigh-ins with a trend chart and goal line
- **Workout log**: strength (exercises, sets, reps, weight), cardio (time, distance) or other
- **Personal records**: your best lift for every exercise, calculated automatically
- **Units**: pounds/miles or kilograms/kilometers, with your existing data converted when you switch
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
main.js        Electron main process: window and reading/writing the data file
preload.js     Safe bridge that exposes load/save/export/import to the page
src/
  index.html   App layout
  styles.css   Styling
  app.js       All app logic: state, rendering, charts, forms
```

## Contributing

Ideas, bug reports and pull requests are welcome.

1. Fork the repo and create a branch: `git checkout -b my-feature`
2. Make your change and test it with `npm start`
3. Open a pull request describing what you changed

Some ideas for next features: workout templates/routines, body measurements, calorie and protein tracking, rest timer, and packaged installers.

## License

[MIT](LICENSE). Free to use, modify and share.
