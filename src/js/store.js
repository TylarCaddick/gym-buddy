// App data: the single `state` object, loading/saving it, and unit conversion.
// Everything is saved to one JSON file through window.api (see preload.js).

export const DEFAULT_STATE = {
  version: 3,
  profile: {
    name: '',
    units: 'lb',            // 'lb' (lb, mi, in) or 'kg' (kg, km, cm)
    theme: 'dark',          // 'dark' or 'light'
    startWeight: null,
    goalWeight: null,
    weeklyWorkoutGoal: 3,
    calorieTarget: null,    // kcal per day
    proteinTarget: null,    // grams per day
    heightCm: null,         // always stored in cm
    age: null,
    sex: null,              // 'male' | 'female' (used for BMR / body-fat formulas)
    activity: 'sedentary',  // daily-life activity, see ACTIVITY in metrics.js
    pace: 'moderate',       // weight-loss pace, see PACE in metrics.js
    // Daily notifications (sent by main.js, even when the window is closed).
    // Each one is skipped if you've already done it that day.
    reminders: {
      weighIn: { on: true, time: '08:00' },
      food: { on: true, time: '20:00' },
      checkIn: { on: true, time: '10:00' },
    },
    // Goal journey (see journey.js): weight per level, your rewards, and claims.
    journey: { step: null, rewards: {}, claimed: {} },
    // kcal/day added to the formula's burn estimate by weekly check-ins (see checkin.js)
    burnAdjust: 0,
  },
  weights: [],       // { id, date, value }
  // workouts: { id, date, type, title, duration, notes, calories,
  //   exercises: [{ name, kind: 'strength'|'distance'|'time', sets, reps, weight, distance, minutes, calories }] }
  workouts: [],
  // meals: { id, date, name, serving, servings, calories, protein, carbs, fat }
  meals: [],
  // routines: { id, name, exercises: [{ name, kind, sets, reps, weight, distance, minutes }] }
  routines: [],
  // checkins: { id, date, skipped?, avgIntake, loggedDays, rate (weight/week), burn, oldTarget, newTarget, applied }
  checkins: [],
};

export let state = structuredClone(DEFAULT_STATE);

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);

export function normalize(data) {
  const d = data && typeof data === 'object' ? data : {};
  const arr = (v) => (Array.isArray(v) ? v : []);
  return {
    version: 3,
    profile: {
      ...DEFAULT_STATE.profile,
      ...(d.profile || {}),
      reminders: {
        weighIn: { ...DEFAULT_STATE.profile.reminders.weighIn, ...(d.profile?.reminders?.weighIn || {}) },
        food: { ...DEFAULT_STATE.profile.reminders.food, ...(d.profile?.reminders?.food || {}) },
        checkIn: { ...DEFAULT_STATE.profile.reminders.checkIn, ...(d.profile?.reminders?.checkIn || {}) },
      },
      journey: {
        step: d.profile?.journey?.step ?? null,
        rewards: { ...(d.profile?.journey?.rewards || {}) },
        claimed: { ...(d.profile?.journey?.claimed || {}) },
      },
    },
    weights: arr(d.weights),
    workouts: arr(d.workouts),
    meals: arr(d.meals),
    routines: arr(d.routines),
    checkins: arr(d.checkins),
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
  // A drawing error in one view must never stop the save (or what comes after it).
  listeners.forEach((fn) => { try { fn(); } catch (err) { console.error('Render failed:', err); } });
}

export const units = () => {
  const metric = state.profile.units === 'kg';
  return { weight: metric ? 'kg' : 'lb', dist: metric ? 'km' : 'mi' };
};

// Switching lb <-> kg converts every stored number so nothing is lost.
// Values keep 3 decimals so switching back and forth doesn't drift.
export function convertUnits(to) {
  const from = state.profile.units;
  if (from === to) return;
  const toMetric = to === 'kg';
  const f = (factor) => (v) => (v == null ? v : Math.round(v * (toMetric ? factor : 1 / factor) * 1000) / 1000);
  const w = f(0.45359237), dist = f(1.609344);

  const p = state.profile;
  p.startWeight = w(p.startWeight);
  p.goalWeight = w(p.goalWeight);
  // Level size: swap the standard sizes (2.5 lb <-> 1 kg, etc.), convert anything else.
  if (p.journey.step) {
    const swap = toMetric ? { 1: 0.5, 2.5: 1, 5: 2 } : { 0.5: 1, 1: 2.5, 2: 5 };
    p.journey.step = swap[p.journey.step] ?? (Math.round(w(p.journey.step) * 10) / 10 || null);
  }
  state.weights.forEach((x) => (x.value = w(x.value)));
  state.workouts.forEach((wo) => {
    wo.distance = dist(wo.distance);
    (wo.exercises || []).forEach((ex) => { ex.weight = w(ex.weight); ex.distance = dist(ex.distance); });
  });
  state.checkins.forEach((c) => (c.rate = w(c.rate)));
  state.routines.forEach((r) => r.exercises.forEach((ex) => { ex.weight = w(ex.weight); ex.distance = dist(ex.distance); }));
  p.units = to;
}
