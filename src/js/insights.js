// Calculations derived from your data: trends, projections, streaks, records, achievements.
import { state, units } from './store.js';
import { todayISO, addDays, daysBetween, parseISO, toISO, weekStart, sum, DAY } from './utils.js';
import { totalBurned } from './metrics.js';

export const sortedWeights = () => [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
// Newest first; workouts on the same day keep the most recently logged on top.
export const sortedWorkouts = () => state.workouts
  .map((w, i) => [w, i])
  .sort((a, b) => b[0].date.localeCompare(a[0].date) || b[1] - a[1])
  .map(([w]) => w);

export function currentWeight() {
  const w = sortedWeights();
  return w.length ? w[w.length - 1].value : state.profile.startWeight;
}

// Average of weigh-ins in the 7 days ending on `date`. Smooths out daily water-weight swings.
export function avgWeightAround(date = todayISO(), days = 7) {
  const from = addDays(date, -(days - 1));
  const vals = state.weights.filter((w) => w.date >= from && w.date <= date).map((w) => w.value);
  return vals.length ? sum(vals) / vals.length : null;
}

// 7-day moving average for every weigh-in date (used for the chart's trend line).
export function movingAverage(points, days = 7) {
  return points.map((p) => {
    const from = addDays(p.date, -(days - 1));
    const win = points.filter((q) => q.date >= from && q.date <= p.date);
    return { date: p.date, value: sum(win.map((q) => q.value)) / win.length };
  });
}

// Least-squares slope over the last `days` days of weigh-ins, in weight units per week.
export function weeklyRate(days = 28) {
  const from = addDays(todayISO(), -days);
  const pts = sortedWeights().filter((w) => w.date >= from);
  if (pts.length < 3 || daysBetween(pts[0].date, pts[pts.length - 1].date) < 6) return null;
  const xs = pts.map((p) => parseISO(p.date) / DAY);
  const ys = pts.map((p) => p.value);
  const mx = sum(xs) / xs.length, my = sum(ys) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  return den ? (num / den) * 7 : null;
}

// When will you reach your goal at your current rate?
export function projection() {
  const goal = state.profile.goalWeight;
  const rate = weeklyRate();
  const cur = avgWeightAround() ?? currentWeight();
  if (goal == null || cur == null) return { status: 'no-goal' };
  if (reachedGoal()) return { status: 'reached' };
  if (rate == null) return { status: 'need-data' };
  const remaining = goal - cur;
  if (Math.abs(rate) < 0.05 || Math.sign(rate) !== Math.sign(remaining)) return { status: 'off-track', rate };
  const weeks = remaining / rate;
  const date = addDays(todayISO(), Math.round(weeks * 7));
  return { status: 'on-track', rate, weeks, date };
}

export function reachedGoal() {
  const { startWeight: start, goalWeight: goal } = state.profile;
  const cur = currentWeight();
  if (goal == null || cur == null) return false;
  const losing = (start ?? cur) >= goal;
  return losing ? cur <= goal : cur >= goal;
}

// Healthy loss is usually 0.5–1% of body weight per week.
export function rateAdvice(rate) {
  const cur = currentWeight();
  if (rate == null || !cur) return '';
  const pct = (-rate / cur) * 100;
  if (pct > 1.2) return 'Faster than the usually recommended 0.5–1% per week. Make sure you’re eating enough.';
  if (pct >= 0.4) return 'Right in the healthy 0.5–1% per week range.';
  if (pct > 0) return 'Slow and steady. A small calorie adjustment could speed things up.';
  return '';
}

export function goalProgress() {
  const { startWeight: start, goalWeight: goal } = state.profile;
  const cur = currentWeight();
  if (start == null || goal == null || cur == null || start === goal) return null;
  return Math.max(0, Math.min(1, (start - cur) / (start - goal)));
}

/* ---------- Workouts ---------- */
export function workoutsPerWeek() {
  const counts = {};
  for (const w of state.workouts) {
    const key = toISO(weekStart(parseISO(w.date)));
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

export const workoutsThisWeek = () => workoutsPerWeek()[toISO(weekStart(new Date()))] || 0;

// Consecutive weeks hitting your weekly goal. This week only counts once it's hit,
// but not having hit it yet doesn't break the streak.
export function weekStreak() {
  const goal = state.profile.weeklyWorkoutGoal || 3;
  const counts = workoutsPerWeek();
  const ws = weekStart(new Date());
  let streak = (counts[toISO(ws)] || 0) >= goal ? 1 : 0;
  ws.setDate(ws.getDate() - 7);
  while ((counts[toISO(ws)] || 0) >= goal) {
    streak++;
    ws.setDate(ws.getDate() - 7);
  }
  return streak;
}

export function personalRecords() {
  const prs = {};
  for (const w of state.workouts) {
    for (const ex of w.exercises || []) {
      if (!ex.name || ex.weight == null) continue;
      const key = ex.name.trim().toLowerCase();
      const cur = prs[key];
      if (!cur || ex.weight > cur.weight || (ex.weight === cur.weight && (ex.reps || 0) > (cur.reps || 0))) {
        prs[key] = { name: ex.name.trim(), weight: ex.weight, reps: ex.reps, date: w.date };
      }
    }
  }
  return Object.values(prs).sort((a, b) => a.name.localeCompare(b.name));
}

// What you did for an exercise the last time you logged it.
export function lastTimeFor(name) {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  for (const w of sortedWorkouts()) {
    const ex = (w.exercises || []).find((e) => e.name.trim().toLowerCase() === key);
    if (ex) return { ...ex, date: w.date };
  }
  return null;
}

/* ---------- Nutrition ---------- */
export function dayTotals(date) {
  const meals = state.meals.filter((m) => m.date === date);
  return { calories: sum(meals.map((m) => m.calories)), protein: sum(meals.map((m) => m.protein)), carbs: sum(meals.map((m) => m.carbs)), fat: sum(meals.map((m) => m.fat)), count: meals.length };
}

export function nutritionHistory(days = 14) {
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(todayISO(), -i);
    out.push({ date, ...dayTotals(date) });
  }
  return out;
}

export function avgCalories(days = 7) {
  const logged = nutritionHistory(days).filter((d) => d.count > 0);
  if (!logged.length) return null;
  return { calories: sum(logged.map((d) => d.calories)) / logged.length, protein: sum(logged.map((d) => d.protein)) / logged.length, days: logged.length };
}

export function mealStreak() {
  const dates = new Set(state.meals.map((m) => m.date));
  let d = todayISO();
  if (!dates.has(d)) d = addDays(d, -1);
  let n = 0;
  while (dates.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

export function recentFoods(limit = 8) {
  const seen = new Map();
  for (const m of [...state.meals].sort((a, b) => b.date.localeCompare(a.date))) {
    const key = m.name.trim().toLowerCase();
    if (!seen.has(key)) seen.set(key, m);
    if (seen.size >= limit) break;
  }
  return [...seen.values()];
}

/* ---------- Achievements ---------- */
export function achievements() {
  const metric = units().weight === 'kg';
  const lost = state.profile.startWeight != null && currentWeight() != null ? state.profile.startWeight - currentWeight() : 0;
  const progress = goalProgress() ?? 0;
  const nWorkouts = state.workouts.length;
  const loss = metric ? [2, 5, 10, 20] : [5, 10, 25, 50];
  const u = units().weight;
  const list = [
    ['first-weigh', 'First step', 'Log your first weigh-in', state.weights.length >= 1],
    ['first-workout', 'Showed up', 'Log your first workout', nWorkouts >= 1],
    ['workouts-10', 'Regular', 'Log 10 workouts', nWorkouts >= 10],
    ['workouts-50', 'Gym rat', 'Log 50 workouts', nWorkouts >= 50],
    ['workouts-100', 'Iron will', 'Log 100 workouts', nWorkouts >= 100],
    ...loss.map((n, i) => [`lost-${i}`, `Down ${n}`, `Lose ${n} ${u}`, lost >= n]),
    ['halfway', 'Halfway there', 'Reach 50% of your goal', progress >= 0.5],
    ['goal', 'Goal crushed', 'Reach your goal weight', reachedGoal()],
    ['streak-4', 'Consistent', 'Hit your workout goal 4 weeks in a row', weekStreak() >= 4],
    ['meals-7', 'Mindful eater', 'Log food 7 days in a row', mealStreak() >= 7],
    ['prs-5', 'Getting strong', 'Set records in 5 different exercises', personalRecords().length >= 5],
    ['burn-5k', 'Calorie burner', 'Burn 5,000 kcal in workouts', totalBurned() >= 5000],
    ['burn-25k', 'Furnace', 'Burn 25,000 kcal in workouts', totalBurned() >= 25000],
  ];
  return list.map(([id, title, desc, earned]) => ({ id, title, desc, earned }));
}
