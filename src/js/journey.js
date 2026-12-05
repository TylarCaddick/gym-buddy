// Goal journey: your path from starting weight to goal weight, split into levels
// (e.g. every 2.5 lb). Reaching a level unlocks a reward you choose.
//
// state.profile.journey = {
//   step:    2.5,              // weight per level, in your units
//   rewards: { 3: 'Pizza' },   // custom reward per level number (otherwise a default)
//   claimed: { 1: '2026-12-05' } // date you claimed each level's reward
// }
import { state, units } from './store.js';

export const MAX_LEVELS = 40;
export const defaultStep = () => (units().weight === 'kg' ? 1 : 2.5);

// Treats that fit around a diet, getting a bit bigger as you go.
const DEFAULT_REWARDS = [
  'Your favorite snack, guilt-free',
  'Movie night',
  'Fancy coffee or smoothie',
  'Cheat meal',
  'New gym shirt',
  'Dessert out',
  'Sleep in + brunch',
  'New workout gear',
  'Massage or spa day',
  'Day trip somewhere fun',
];
const FINAL_REWARD = 'Big reward: something you’ve really wanted';

export const defaultReward = (level, total) =>
  level === total ? FINAL_REWARD : DEFAULT_REWARDS[(level - 1) % DEFAULT_REWARDS.length];

const r1 = (v) => Math.round(v * 10) / 10;

/**
 * Everything the journey page needs. `ready` is false (with `missing`) until
 * there's a starting weight and a goal weight that differ.
 */
export function journey() {
  const p = state.profile;
  const j = p.journey;
  const start = p.startWeight, goal = p.goalWeight;
  const missing = [];
  if (start == null) missing.push('starting weight');
  if (goal == null) missing.push('goal weight');
  if (missing.length) return { ready: false, missing };
  const dir = goal < start ? -1 : goal > start ? 1 : 0; // -1 = cutting, 1 = bulking
  if (!dir) return { ready: false, missing: [], same: true };

  const total = Math.abs(goal - start);
  let step = j.step > 0 ? j.step : defaultStep();
  const capped = total / step > MAX_LEVELS;
  if (capped) step = total / MAX_LEVELS;
  const n = Math.max(1, Math.ceil(total / step - 1e-9));

  const weighIns = [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
  const passed = (value, target) => (dir < 0 ? value <= target + 1e-9 : value >= target - 1e-9);

  const levels = [];
  for (let i = 1; i <= n; i++) {
    const weight = i === n ? goal : r1(start + dir * step * i);
    const hit = weighIns.find((w) => passed(w.value, weight));
    const reachedOn = hit?.date || null;
    levels.push({
      level: i,
      weight,
      reward: j.rewards[i]?.trim() || defaultReward(i, n),
      custom: !!j.rewards[i]?.trim(),
      reachedOn,
      claimedOn: reachedOn ? j.claimed[i] || null : null,
      final: i === n,
    });
  }

  const sorted = weighIns.length ? weighIns[weighIns.length - 1].value : null;
  const current = sorted ?? start;
  const progress = Math.min(1, Math.max(0, (current - start) / (goal - start)));
  const reached = levels.filter((l) => l.reachedOn);
  const next = levels.find((l) => !l.reachedOn) || null;
  return {
    ready: true, start, goal, dir, step, capped, levels, current, progress,
    reachedCount: reached.length,
    toClaim: reached.filter((l) => !l.claimedOn),
    next,
    toNext: next ? Math.max(0, (current - next.weight) * -dir) : 0,
    done: !next,
  };
}

// Levels reached now that weren't before (used for "Level up!" messages).
export const reachedLevels = () => {
  const j = journey();
  return j.ready ? j.levels.filter((l) => l.reachedOn).map((l) => l.level) : [];
};
