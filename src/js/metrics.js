// Body metrics and energy balance: BMI, BMR/TDEE, calories burned, calorie targets.
// All formulas are standard population estimates, not medical advice.
import { state } from './store.js';
import { addDays, todayISO, sum } from './utils.js';
import { estimateBurn } from './data/exercises.js';

const LB = 0.45359237;
export const isMetric = () => state.profile.units === 'kg';
export const toKg = (v) => (v == null ? null : isMetric() ? v : v * LB);
export const fromKg = (kg) => (kg == null ? null : isMetric() ? kg : kg / LB);

// Your body weight (kg) on a given day: the latest weigh-in on or before it.
export function weightKgOn(date = todayISO()) {
  const sorted = [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
  let w = null;
  for (const x of sorted) { if (x.date <= date) w = x.value; else break; }
  if (w == null) w = sorted[0]?.value ?? state.profile.startWeight;
  return toKg(w);
}

/* ---------- Calories burned ---------- */
export function activityCalories(ex, date) {
  return estimateBurn(ex, weightKgOn(date) || 70, isMetric());
}

// Total for a workout. Uses the stored estimate, or works one out for older entries.
export function workoutCalories(w) {
  if (w.calories != null) return w.calories;
  const kg = weightKgOn(w.date) || 70;
  let total = sum((w.exercises || []).map((ex) => ex.calories ?? estimateBurn(ex, kg, isMetric())));
  if (!total && w.distance) total = estimateBurn({ name: 'Running', kind: 'distance', distance: w.distance, minutes: w.duration }, kg, isMetric());
  if (!total && w.duration) total = estimateBurn({ name: w.type === 'cardio' ? 'Circuit Training' : 'Weight Training (general)', kind: 'time', minutes: w.duration }, kg, isMetric());
  return total;
}

export const burnedOn = (date) => sum(state.workouts.filter((w) => w.date === date).map(workoutCalories));
export const totalBurned = () => sum(state.workouts.map(workoutCalories));

/* ---------- Body metrics ---------- */
export function bmi(kg = weightKgOn(), cm = state.profile.heightCm) {
  if (!kg || !cm) return null;
  return kg / (cm / 100) ** 2;
}

export function bmiCategory(b) {
  if (b == null) return null;
  if (b < 18.5) return { label: 'Underweight', tone: 'info' };
  if (b < 25) return { label: 'Healthy', tone: 'good' };
  if (b < 30) return { label: 'Overweight', tone: 'warn' };
  return { label: 'Obese', tone: 'bad' };
}

// Weight range (kg) that puts BMI between 18.5 and 24.9 for your height.
export function healthyRangeKg(cm = state.profile.heightCm) {
  if (!cm) return null;
  const m2 = (cm / 100) ** 2;
  return [18.5 * m2, 24.9 * m2];
}

// Basal metabolic rate (Mifflin–St Jeor): calories your body uses at complete rest.
export function bmr(kg = weightKgOn()) {
  const { heightCm, age, sex } = state.profile;
  if (!kg || !heightCm || !age || !sex) return null;
  return 10 * kg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}

// Daily-life activity, NOT counting logged workouts (those are added separately).
export const ACTIVITY = {
  sedentary: { label: 'Sedentary (desk job, little walking)', factor: 1.2 },
  light: { label: 'Lightly active (on your feet some of the day)', factor: 1.35 },
  active: { label: 'Active (on your feet most of the day)', factor: 1.5 },
  very: { label: 'Very active (physical job)', factor: 1.7 },
};

// Daily calories below (cutting) or above (bulking) your burn. Bulks use smaller
// surpluses than cuts use deficits, so most of the weight gained is muscle, not fat.
export const PACE = {
  slow: { label: 'Slow', deficit: 250, surplus: 150 },
  moderate: { label: 'Moderate', deficit: 500, surplus: 250 },
  fast: { label: 'Fast', deficit: 750, surplus: 400 },
  aggressive: { label: 'Aggressive', deficit: 1000, surplus: 500 },
};

// 'cut' if your goal is below your current weight, 'bulk' if above, 'maintain' if
// you're within about 2 lb (1 kg). With no goal set, assume a cut.
export function goalMode() {
  const goalKg = toKg(state.profile.goalWeight), kg = weightKgOn();
  if (goalKg == null || kg == null) return 'cut';
  if (goalKg < kg - 1) return 'cut';
  if (goalKg > kg + 1) return 'bulk';
  return 'maintain';
}

export const paceText = (key, mode = goalMode()) => {
  const d = mode === 'bulk' ? PACE[key].surplus : PACE[key].deficit;
  return isMetric() ? `${(d * 7 / 7700).toFixed(2).replace(/0$/, '')} kg/week` : `${(d * 7 / 3500).toFixed(1).replace(/\.0$/, '')} lb/week`;
};

// Calories burned in a day without workouts: BMR × daily-life activity.
// Includes the correction from your weekly check-ins (profile.burnAdjust), unless `raw`.
export function baseBurn(date = todayISO(), raw = false) {
  const b = bmr(weightKgOn(date));
  if (b == null) return null;
  return b * (ACTIVITY[state.profile.activity]?.factor || 1.2) + (raw ? 0 : state.profile.burnAdjust || 0);
}

// Average calories burned from workouts per day over the last `days` days.
export function avgExerciseBurn(days = 14) {
  let total = 0;
  for (let i = 0; i < days; i++) total += burnedOn(addDays(todayISO(), -i));
  return total / days;
}

// Total daily energy expenditure: base burn + your average workout burn.
export function tdee() {
  const base = baseBurn();
  return base == null ? null : base + avgExerciseBurn();
}

// The same, from the formula alone (before any check-in correction).
export function tdeeFormula() {
  const base = baseBurn(todayISO(), true);
  return base == null ? null : base + avgExerciseBurn();
}

// Daily calories added to (bulk) or taken from (cut) your burn for your pace.
export function paceChange(mode = goalMode()) {
  const pace = PACE[state.profile.pace || 'moderate'];
  return mode === 'cut' ? -pace.deficit : mode === 'bulk' ? pace.surplus : 0;
}
export const calorieFloor = () => (state.profile.sex === 'male' ? 1500 : 1200);

// Suggested daily calories for your goal. `change` is the daily deficit (negative)
// or surplus (positive) actually used; `weeks` is the rough time to reach your goal.
export function suggestedCalories() {
  const t = tdee();
  if (t == null) return null;
  const mode = goalMode();
  const wanted = paceChange(mode);
  const floor = calorieFloor();
  const target = Math.max(floor, Math.round((t + wanted) / 10) * 10);
  const change = target - t;
  const goalKg = toKg(state.profile.goalWeight), kg = weightKgOn();
  const weeks = mode !== 'maintain' && goalKg != null && Math.abs(change) >= 50
    ? Math.abs(goalKg - kg) * 7700 / (Math.abs(change) * 7) : null;
  return { target, floored: t + wanted < floor, tdee: t, mode, change, weeks };
}

// Daily macro targets for a calorie target. Protein is set first (more on a cut, to
// keep muscle), fat is about 25% of calories, and carbs fill the rest.
export function suggestedMacros(calories, mode = goalMode()) {
  const kg = weightKgOn();
  if (!calories || !kg) return null;
  const goalKg = toKg(state.profile.goalWeight) || kg;
  // Cut: ~1 g per lb of goal weight. Bulk/maintain: ~0.8 g per lb of body weight.
  const protein = Math.round((mode === 'cut' ? goalKg * 2.2 : kg * 1.8) / 5) * 5;
  const fat = Math.round((calories * 0.25) / 9 / 5) * 5;
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4 / 5) * 5);
  return { protein, fat, carbs };
}

// Rough body-fat estimate from BMI, age, and sex (Deurenberg formula). ±5% or so.
export function bodyFatEstimate() {
  const b = bmi();
  const { age, sex } = state.profile;
  if (b == null || !age || !sex) return null;
  return 1.2 * b + 0.23 * age - 10.8 * (sex === 'male' ? 1 : 0) - 5.4;
}

/* ---------- Energy balance ---------- */
export function energyBalance(date = todayISO()) {
  const meals = state.meals.filter((m) => m.date === date);
  const eaten = sum(meals.map((m) => m.calories));
  const exercise = burnedOn(date);
  const base = baseBurn(date);
  return { eaten, exercise, base, logged: meals.length > 0, net: base == null ? null : eaten - base - exercise };
}

// Average daily surplus/deficit over days where you logged food, and what that
// predicts your weight should do (7700 kcal ≈ 1 kg, 3500 kcal ≈ 1 lb).
export function balanceTrend(days = 7) {
  const rows = [];
  for (let i = 0; i < days; i++) {
    const b = energyBalance(addDays(todayISO(), -i));
    if (b.logged && b.net != null) rows.push(b.net);
  }
  if (!rows.length) return null;
  const avgNet = sum(rows) / rows.length;
  const perWeek = (avgNet * 7) / (isMetric() ? 7700 : 3500);
  return { avgNet, perWeek, days: rows.length };
}

/* ---------- Fat lost from your logged deficit ---------- */
// About 3500 kcal per lb (7700 per kg) of body fat.
export const kcalPerWeightUnit = () => (isMetric() ? 7700 : 3500);

// Weight of fat a day's net calories adds up to. Positive = lost, negative = gained.
export const fatFromNet = (net) => (net == null ? null : -net / kcalPerWeightUnit());

// Fat lost since your latest weigh-in, from the days you logged food (that day included,
// since most people weigh in before eating). Days without any food logged are skipped.
export function fatSinceWeighIn() {
  const sorted = [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted[sorted.length - 1];
  if (!last || baseBurn() == null) return null;
  let net = 0, logged = 0, total = 0;
  for (let d = last.date; d <= todayISO(); d = addDays(d, 1)) {
    total++;
    const b = energyBalance(d);
    if (b.logged && b.net != null) { net += b.net; logged++; }
  }
  if (!logged) return { since: last.date, weight: last.value, logged, total, fat: 0, estimate: last.value };
  const fat = fatFromNet(net);
  return { since: last.date, weight: last.value, logged, total, net, fat, estimate: last.value - fat };
}

// Share of calories from protein / carbs / fat over the last `days` days.
export function macroSplit(days = 7) {
  const from = addDays(todayISO(), -(days - 1));
  const meals = state.meals.filter((m) => m.date >= from && m.carbs != null && m.fat != null);
  const p = sum(meals.map((m) => m.protein)) * 4;
  const c = sum(meals.map((m) => m.carbs)) * 4;
  const f = sum(meals.map((m) => m.fat)) * 9;
  const total = p + c + f;
  if (!total) return null;
  return { protein: p / total, carbs: c / total, fat: f / total, count: meals.length };
}

/* ---------- Height display helpers ---------- */
export function heightText(cm = state.profile.heightCm) {
  if (!cm) return '–';
  if (isMetric()) return `${Math.round(cm)} cm`;
  const inches = cm / 2.54;
  return `${Math.floor(inches / 12)}′${Math.round(inches % 12)}″`;
}
