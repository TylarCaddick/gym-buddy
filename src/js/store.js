// App data: the single `state` object, loading/saving it, and unit conversion.
// Everything is saved to one JSON file through window.api (see preload.js).

export const DEFAULT_STATE = {
  version: 2,
  profile: {
    name: '',
    units: 'lb',            // 'lb' (lb, mi, in) or 'kg' (kg, km, cm)
    theme: 'dark',          // 'dark' or 'light'
    startWeight: null,
    goalWeight: null,
    weeklyWorkoutGoal: 3,
    calorieTarget: null,    // kcal per day
    proteinTarget: null,    // grams per day
  },
  weights: [],       // { id, date, value }
  workouts: [],      // { id, date, type, title, duration, distance, exercises: [{name, sets, reps, weight}], notes }
  meals: [],         // { id, date, name, calories, protein }
  measurements: [],  // { id, date, waist, chest, hips, arm, thigh }
};

// [key, label, which direction counts as progress: -1 smaller, +1 bigger, 0 neutral]
export const MEASUREMENT_FIELDS = [
  ['waist', 'Waist', -1],
  ['chest', 'Chest', 0],
  ['hips', 'Hips', -1],
  ['arm', 'Arm', 1],
  ['thigh', 'Thigh', -1],
];

export let state = structuredClone(DEFAULT_STATE);

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);

export function normalize(data) {
  const d = data && typeof data === 'object' ? data : {};
  const arr = (v) => (Array.isArray(v) ? v : []);
  return {
    version: 2,
    profile: { ...DEFAULT_STATE.profile, ...(d.profile || {}) },
    weights: arr(d.weights),
    workouts: arr(d.workouts),
    meals: arr(d.meals),
    measurements: arr(d.measurements),
  };
}

export async function load() {
  state = normalize(await window.api.load());
  return state;
}

export function replaceState(data) {
  state = normalize(data);
}

// Save to disk, then tell every view to re-render.
export async function save() {
  await window.api.save(state);
  listeners.forEach((fn) => fn());
}

export const units = () => {
  const metric = state.profile.units === 'kg';
  return { weight: metric ? 'kg' : 'lb', dist: metric ? 'km' : 'mi', len: metric ? 'cm' : 'in' };
};

// Switching lb <-> kg converts every stored number so nothing is lost.
// Values keep 3 decimals so switching back and forth doesn't drift.
export function convertUnits(to) {
  const from = state.profile.units;
  if (from === to) return;
  const toMetric = to === 'kg';
  const f = (factor) => (v) => (v == null ? v : Math.round(v * (toMetric ? factor : 1 / factor) * 1000) / 1000);
  const w = f(0.45359237), dist = f(1.609344), len = f(2.54);

  const p = state.profile;
  p.startWeight = w(p.startWeight);
  p.goalWeight = w(p.goalWeight);
  state.weights.forEach((x) => (x.value = w(x.value)));
  state.workouts.forEach((wo) => {
    wo.distance = dist(wo.distance);
    (wo.exercises || []).forEach((ex) => (ex.weight = w(ex.weight)));
  });
  state.measurements.forEach((m) => {
    for (const [key] of MEASUREMENT_FIELDS) m[key] = len(m[key]);
  });
  p.units = to;
}
