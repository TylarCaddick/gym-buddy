// Weekly check-in: compares what you ate with what the scale did, works out your
// real daily burn, and suggests a calorie target that keeps you on pace.
//
//   real burn ≈ average calories eaten − (weight change per day × kcal per lb/kg)
//
// e.g. eating 2,000/day while losing 0.2 lb/day (1.4 lb/week) means you burn about
// 2,000 + 0.2 × 3,500 = 2,700/day.
import { state } from './store.js';
import { todayISO, addDays, daysBetween, sum } from './utils.js';
import * as M from './metrics.js';

export const CHECKIN_EVERY = 7;   // days between check-ins
export const MAX_STEP = 200;      // most a single check-in changes your target (kcal/day)
const MIN_WEIGH_INS = 3, MIN_SPAN = 6, MIN_FOOD_DAYS = 5;

const round10 = (v) => Math.round(v / 10) * 10;

// Least-squares slope of weight over time, in weight units per day.
function slopePerDay(weights) {
  const t0 = weights[0].date;
  const xs = weights.map((w) => daysBetween(t0, w.date)), ys = weights.map((w) => w.value);
  const mx = sum(xs) / xs.length, my = sum(ys) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  return den ? num / den : 0;
}

export function lastCheckIn() {
  return state.checkins.length ? state.checkins[state.checkins.length - 1] : null;
}

// When the next check-in is due (today or earlier = due now).
export function nextCheckInDate() {
  const last = lastCheckIn();
  if (last) return addDays(last.date, CHECKIN_EVERY);
  const first = [...state.weights].sort((a, b) => a.date.localeCompare(b.date))[0];
  return first ? addDays(first.date, CHECKIN_EVERY) : null;
}

export const checkInDue = () => {
  const next = nextCheckInDate();
  return !!next && next <= todayISO();
};

/**
 * The analysis for a check-in today. Uses the last 14 days (21 if there aren't
 * enough weigh-ins), counting only full days (not today) and skipping days with
 * so little food logged that they were probably not logged completely.
 */
export function analyzeCheckIn(today = todayISO()) {
  const p = state.profile;
  const K = M.kcalPerWeightUnit();
  const bmr = M.bmr();
  const minDay = Math.round(bmr ? bmr * 0.6 : 900);

  const weighInsWithin = (days) => [...state.weights]
    .filter((w) => w.date >= addDays(today, -days) && w.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const spanOf = (ws) => (ws.length > 1 ? daysBetween(ws[0].date, ws[ws.length - 1].date) : 0);
  let windowDays = 14;
  let ws = weighInsWithin(14);
  if (ws.length < MIN_WEIGH_INS || spanOf(ws) < MIN_SPAN) { windowDays = 21; ws = weighInsWithin(21); }

  const days = [];
  for (let d = addDays(today, -windowDays); d < today; d = addDays(d, 1)) {
    const eaten = sum(state.meals.filter((m) => m.date === d).map((m) => m.calories));
    if (eaten >= minDay) days.push(eaten);
  }

  const have = { weighIns: ws.length, span: spanOf(ws), foodDays: days.length };
  const ready = have.weighIns >= MIN_WEIGH_INS && have.span >= MIN_SPAN && have.foodDays >= MIN_FOOD_DAYS;
  if (!ready) return { ready: false, have, need: { weighIns: MIN_WEIGH_INS, span: MIN_SPAN, foodDays: MIN_FOOD_DAYS }, windowDays, minDay };

  const slope = slopePerDay(ws);
  const avgIntake = sum(days) / days.length;
  const observed = avgIntake - slope * K;                       // what your body actually burned
  const formula = M.tdeeFormula();                              // what the formula says (no correction)
  // Trust your data more the more days you logged (up to 80%), so one odd week can't swing it too far.
  const trust = Math.min(0.8, days.length / windowDays);
  const burn = formula == null ? observed : formula + (observed - formula) * trust;

  const mode = M.goalMode();
  const change = M.paceChange(mode);
  const floor = M.calorieFloor();
  const ideal = Math.max(floor, round10(burn + change));
  const current = p.calorieTarget ?? M.suggestedCalories()?.target ?? ideal;
  const diff = ideal - current;
  const onTrack = Math.abs(diff) < 50;
  const step = Math.max(-MAX_STEP, Math.min(MAX_STEP, diff));
  const newTarget = onTrack ? current : Math.max(floor, round10(current + step));

  return {
    ready: true, windowDays, minDay, have, mode,
    avgIntake, observed, formula, burn, trust,
    actualPerWeek: slope * 7,
    plannedPerWeek: (change * 7) / K,
    current, ideal, newTarget, onTrack,
    capped: !onTrack && Math.abs(diff) > MAX_STEP,
    floored: newTarget === floor && current + step < floor,
    // Burn correction that makes the rest of the app (My Plan, energy balance) agree with the new target.
    burnAdjust: formula == null ? 0 : Math.round(newTarget - change - formula),
  };
}
