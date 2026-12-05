// Gym Buddy – views and event handling.
import { $, $$, uid, round1, num, esc, todayISO, addDays, parseISO, fmtDate, fmtShort, relativeDay, fmtNum, sum } from './utils.js';
import { state, load, save, onChange, replaceState, convertUnits, units } from './store.js';
import * as I from './insights.js';
import * as M from './metrics.js';
import { lineChart, barChart, ring } from './charts.js';
import { icon, renderIcons } from './icons.js';
import { searchBox, rank } from './search.js';
import { EXERCISES, findExercise } from './data/exercises.js';
import { FOODS } from './data/foods.js';
import { GOALS } from './data/goal-foods.js';
import { toFoods, isBarcode } from './online-foods.js';
import { journey, reachedLevels, defaultReward, MAX_LEVELS } from './journey.js';
import { analyzeCheckIn, checkInDue, nextCheckInDate, lastCheckIn, MAX_STEP } from './checkin.js';

let currentView = 'dashboard';
let nutDate = todayISO();
let weightRange = 90;
let activities = [];   // exercises in the workout currently being logged
let pickedFood = null; // food chosen in the nutrition search
let editingWorkoutId = null; // set while editing a past workout
let activeRoutineId = null;  // set when the form was started from a routine

/* ================= Helpers ================= */
// Small message in the corner. `action` adds a button, e.g. { label: 'Undo', run: fn }.
function toast(msg, ico = 'check', action = null) {
  const t = $('#toast');
  t.innerHTML = `${icon(ico, 16)}<span>${esc(msg)}</span>${action ? `<button type="button" class="toast-action">${esc(action.label)}</button>` : ''}`;
  if (action) $('.toast-action', t).addEventListener('click', () => { t.hidden = true; action.run(); }, { once: true });
  t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), action ? 6000 : 2400);
}

// Levels reached as of the last save. Kept up to date on every save, so only
// commit() (logging something) announces a level-up, not e.g. changing the level size.
let knownLevels = new Set();
let committing = false;
const syncKnownLevels = () => { if (!committing) knownLevels = new Set(reachedLevels()); };

// Save, re-render, and celebrate any goal-journey levels you just reached.
async function commit(msg) {
  committing = true;
  try { await save(); } finally { committing = false; }
  const j = journey();
  const fresh = j.ready ? j.levels.filter((l) => l.reachedOn && !knownLevels.has(l.level)) : [];
  knownLevels = new Set(reachedLevels());
  if (fresh.length) {
    const top = fresh[fresh.length - 1];
    const what = top.final ? `You reached your goal of ${fmtNum(top.weight, 1)} ${units().weight}! 🎉` : `Level up! You hit ${fmtNum(top.weight, 1)} ${units().weight}.`;
    toast(`${what} Reward unlocked: ${top.reward}`, 'trophy', { label: 'See it', run: () => showView('progress') });
  } else if (msg) toast(msg);
}

// Delete an item, with a few seconds to undo instead of an "are you sure?" pop-up.
async function removeWithUndo(key, id, label) {
  const idx = state[key].findIndex((x) => x.id === id);
  if (idx < 0) return;
  const [item] = state[key].splice(idx, 1);
  await save();
  toast(`${label} deleted`, 'x', {
    label: 'Undo',
    run: async () => { state[key].splice(Math.min(idx, state[key].length), 0, item); await save(); toast('Restored'); },
  });
}

const W = (v, digits = 1) => (v == null ? '–' : `${fmtNum(round1(v), digits)} <small>${units().weight}</small>`);
const signed = (v, digits = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtNum(Math.abs(v), digits)}`;
const kcal = (v) => fmtNum(Math.round(v || 0));
const TYPE_ICON = { strength: 'dumbbell', cardio: 'flame', mixed: 'progress', other: 'target' };
const typeIcon = (type) => `<span class="type-icon ${esc(type)}">${icon(TYPE_ICON[type] || 'dumbbell', 17)}</span>`;
const kindIcon = (kind) => (kind === 'strength' ? 'dumbbell' : kind === 'distance' ? 'progress' : 'flame');

function stat({ label, value, sub = '', ico, tone = '' }) {
  return `<div class="card stat">
    <div class="stat-top"><span>${label}</span><span class="stat-icon ${tone}">${icon(ico, 16)}</span></div>
    <div class="stat-value">${value}</div>
    <div class="stat-sub">${sub}</div>
  </div>`;
}

function applyTheme() {
  const theme = state.profile.theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  $('#theme-toggle').innerHTML = theme === 'dark' ? `${icon('sun', 16)}Light mode` : `${icon('moon', 16)}Dark mode`;
}

/* ================= Navigation ================= */
function showView(name) {
  currentView = name;
  $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  if (name === 'settings') fillSettings();
  if (name === 'plan') fillPlanForm();
  $('main').scrollTop = 0;
  renderCurrent();
}

function renderAll() {
  $$('.u-weight').forEach((el) => (el.textContent = units().weight));
  $$('.u-dist').forEach((el) => (el.textContent = units().dist));
  applyTheme();
  renderCurrent();
}

// Only the visible view is rendered, so charts measure their real size.
function renderCurrent() {
  ({ dashboard: renderDashboard, weight: renderWeight, workouts: renderWorkouts,
    nutrition: renderNutrition, plan: renderPlan, progress: renderProgress, settings: () => {} })[currentView]();
}

/* ================= Dashboard ================= */
function renderDashboard() {
  const p = state.profile;
  const u = units().weight;
  const cur = I.currentWeight();
  const avg = I.avgWeightAround();
  const rate = I.weeklyRate();
  const proj = I.projection();
  const bmi = M.bmi();
  const cat = M.bmiCategory(bmi);

  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  $('#greeting').textContent = p.name ? `${hello}, ${p.name}` : hello;
  $('#today-label').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  $('#welcome').hidden = p.startWeight != null && p.goalWeight != null && p.heightCm != null;

  const lost = p.startWeight != null && cur != null ? p.startWeight - cur : null;
  const toGo = p.goalWeight != null && cur != null ? Math.abs(cur - p.goalWeight) : null;
  const towardGoal = rate != null && p.goalWeight != null && cur != null && Math.sign(rate) === Math.sign(p.goalWeight - cur);

  let projValue = '–', projSub = 'Set a goal in Settings';
  if (proj.status === 'reached') { projValue = 'Reached!'; projSub = 'Time to set a new goal?'; }
  else if (proj.status === 'need-data') projSub = 'Log weigh-ins for 1+ week';
  else if (proj.status === 'off-track') { projValue = '—'; projSub = 'Trend is moving away from goal'; }
  else if (proj.status === 'on-track') {
    projValue = fmtDate(proj.date, { month: 'short', day: 'numeric' });
    projSub = `in about ${Math.max(1, Math.round(proj.weeks))} weeks at this pace`;
  }

  const curSub = [avg != null ? `7-day avg ${fmtNum(round1(avg), 1)}` : '', bmi != null ? `BMI ${fmtNum(bmi, 1)} <span class="${cat.tone === 'good' ? 'good' : ''}">(${cat.label})</span>` : ''].filter(Boolean).join(' · ');
  $('#dash-stats').innerHTML = [
    stat({ label: 'Current weight', ico: 'scale', value: W(cur), sub: curSub }),
    stat({ label: lost != null && lost < 0 ? 'Gained' : 'Total lost', ico: 'trendDown', tone: 'line', value: lost == null ? '–' : W(Math.abs(lost)),
      sub: I.reachedGoal() ? '<span class="good">Goal reached!</span>' : toGo != null ? `${fmtNum(round1(toGo), 1)} ${u} to go` : '' }),
    stat({ label: 'Weekly rate', ico: 'progress', tone: 'info',
      value: rate == null ? '–' : `<span class="${towardGoal ? 'good' : 'bad'}">${signed(rate)}</span> <small>${u}/wk</small>`,
      sub: rate == null ? 'Needs 1+ week of weigh-ins' : 'Based on the last 4 weeks' }),
    stat({ label: 'Goal date', ico: 'calendar', tone: 'goal', value: projValue, sub: projSub }),
  ].join('');

  // Goal progress
  const pct = I.goalProgress();
  $('#goal-pct').textContent = pct == null ? '–' : `${Math.round(pct * 100)}%`;
  $('#goal-bar').style.width = `${(pct ?? 0) * 100}%`;
  $('#goal-labels').innerHTML = p.startWeight != null && p.goalWeight != null
    ? `<span>Start <b>${fmtNum(round1(p.startWeight), 1)} ${u}</b></span><span>Now <b>${fmtNum(round1(cur), 1)} ${u}</b></span><span>Goal <b>${fmtNum(round1(p.goalWeight), 1)} ${u}</b></span>`
    : '<span>Set a starting and goal weight in Settings</span>';

  drawWeightChart($('#dash-chart'), 90);

  // Today: eaten, burned, protein
  const today = I.dayTotals(todayISO());
  const burned = M.burnedOn(todayISO());
  $('#today-rings').innerHTML = [
    ring(p.calorieTarget ? today.calories / p.calorieTarget : 0, {
      color: calStatus(today.calories, p.calorieTarget) === 'over' ? 'var(--danger)' : 'var(--accent)',
      center: kcal(today.calories), sub: p.calorieTarget ? `/ ${kcal(p.calorieTarget)}` : 'kcal', label: 'Eaten' }),
    ring(burned / 500, { color: 'var(--warn)', center: kcal(burned), sub: 'kcal', label: 'Burned in workouts' }),
    ring(p.proteinTarget ? today.protein / p.proteinTarget : 0, {
      color: 'var(--line)', center: `${fmtNum(today.protein)}g`, sub: p.proteinTarget ? `/ ${p.proteinTarget}g` : 'protein', label: 'Protein' }),
  ].join('');
  const bal = M.energyBalance();
  const wk = I.workoutsThisWeek();
  const streak = I.weekStreak();
  $('#today-foot').innerHTML = `
    <span>${icon('dumbbell', 15)} <b>${wk}/${p.weeklyWorkoutGoal}</b> workouts this week</span>
    <span>${icon('flame', 15)} <b>${streak}</b> week streak</span>
    ${bal.net != null && bal.logged ? `<span>Net today: <b class="${bal.net < 0 ? 'good' : 'bad'}">${signed(Math.round(bal.net), 0)}</b> kcal <span class="muted">(≈ ${fmtNum(Math.abs(M.fatFromNet(bal.net)), 2)} ${units().weight} fat ${bal.net < 0 ? 'lost' : 'gained'})</span></span>` : ''}`;

  // Recent workouts
  const recent = I.sortedWorkouts().slice(0, 5);
  $('#recent-workouts').innerHTML = recent.length
    ? recent.map((w) => `<li>${typeIcon(w.type)}
        <div class="grow"><div class="title">${esc(w.title)}</div>
        <div class="muted small">${relativeDay(w.date)}${w.duration ? ` · ${w.duration} min` : ''}</div></div>
        <span class="burn-badge">${icon('flame', 13)} ${kcal(M.workoutCalories(w))} kcal</span></li>`).join('')
    : '<li class="muted">No workouts yet. Hit “+ Workout” to log one.</li>';

  renderDashJourney();
  renderCheckInBanner();
}

/* ================= Weight ================= */
function drawWeightChart(canvas, rangeDays) {
  let pts = I.sortedWeights();
  if (rangeDays) {
    const from = addDays(todayISO(), -rangeDays);
    pts = pts.filter((p) => p.date >= from);
  }
  const avg = I.movingAverage(I.sortedWeights()).filter((a) => pts.some((p) => p.date === a.date));
  const u = units().weight;
  const toPt = (p) => ({ t: parseISO(p.date).getTime(), v: p.value, date: p.date });
  const goal = state.profile.goalWeight;
  lineChart(canvas, {
    empty: 'Log at least two weigh-ins to see your trend',
    series: [
      { points: pts.map(toPt), color: '--accent', width: 1.5, dots: true, area: true },
      { points: avg.map(toPt), color: '--line', width: 2.5 },
    ],
    hLines: goal != null ? [{ v: goal, color: '--goal', label: `Goal ${fmtNum(round1(goal), 1)}` }] : [],
    yFmt: (v) => fmtNum(v, 1),
    xFmt: (p) => fmtShort(p.date),
    tip: (i) => {
      const b = M.bmi(M.toKg(pts[i].value));
      return `<b>${fmtDate(pts[i].date, { weekday: 'short', month: 'short', day: 'numeric' })}</b>
      ${fmtNum(round1(pts[i].value), 1)} ${u}${b != null ? ` · BMI ${fmtNum(b, 1)}` : ''}<br><span class="muted">7-day avg ${fmtNum(round1(avg[i].value), 1)} ${u}</span>`;
    },
  });
}

function renderWeight() {
  const u = units().weight;
  drawWeightChart($('#weight-chart'), weightRange);
  $$('#weight-range button').forEach((b) => b.classList.toggle('active', +b.dataset.range === weightRange));
  updateWeightHint();

  const list = I.sortedWeights();
  const avg = I.movingAverage(list);
  $('#weight-empty').hidden = list.length > 0;
  const rows = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const w = list[i], prev = list[i - 1];
    let change = '';
    if (prev) {
      const d = round1(w.value - prev.value);
      change = d === 0 ? '<span class="muted">0</span>' : `<span class="${d < 0 ? 'down' : 'up'}">${signed(d)}</span>`;
    }
    rows.push(`<tr>
      <td>${fmtDate(w.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</td>
      <td><b>${fmtNum(round1(w.value), 1)}</b> ${u}</td>
      <td>${change}</td>
      <td class="muted">${fmtNum(round1(avg[i].value), 1)}</td>
      <td><button class="icon-btn del" data-del-weight="${esc(w.id)}" title="Delete">${icon('x', 15)}</button></td>
    </tr>`);
  }
  $('#weight-rows').innerHTML = rows.join('');
}

function updateWeightHint() {
  const existing = state.weights.find((w) => w.date === $('#weight-date').value);
  $('#weight-hint').textContent = existing ? `Already logged ${fmtNum(round1(existing.value), 1)} ${units().weight} for this day. Saving will update it.` : '';
}

/* ================= Workouts ================= */
function describeExercise(ex) {
  const parts = [];
  const kind = ex.kind || findExercise(ex.name)?.kind || 'strength';
  if (kind === 'distance') {
    if (ex.distance) parts.push(`${fmtNum(round1(ex.distance), 2)} ${units().dist}`);
    if (ex.minutes) parts.push(`${ex.minutes} min`);
  } else if (kind === 'time') {
    if (ex.minutes) parts.push(`${ex.minutes} min`);
  } else {
    if (ex.sets && ex.reps) parts.push(`${ex.sets}×${ex.reps}`);
    else if (ex.sets) parts.push(`${ex.sets} sets`);
    else if (ex.reps) parts.push(`${ex.reps} reps`);
    if (ex.weight != null) parts.push(`@ ${fmtNum(round1(ex.weight), 1)} ${units().weight}`);
  }
  return parts.join(' ');
}

function renderWorkouts() {
  const p = state.profile;
  $('#workout-sub').textContent = `${I.workoutsThisWeek()} of ${p.weeklyWorkoutGoal} this week · ${state.workouts.length} total · ${kcal(M.totalBurned())} kcal burned all-time`;
  const u = units().weight;
  const prs = I.personalRecords();
  const isPR = (w, ex) => prs.some((r) => r.name.toLowerCase() === ex.name.trim().toLowerCase() && r.date === w.date && r.weight === ex.weight);

  const list = I.sortedWorkouts();
  $('#workout-empty').hidden = list.length > 0;
  $('#workout-list').innerHTML = list.map((w) => {
    const meta = [fmtDate(w.date, { weekday: 'short', month: 'short', day: 'numeric' })];
    if (w.duration) meta.push(`${w.duration} min`);
    if (w.distance) meta.push(`${round1(w.distance)} ${units().dist}`);
    const exercises = (w.exercises || []).length
      ? `<ul>${w.exercises.map((ex) => `<li>${esc(ex.name)}${describeExercise(ex) ? ' — ' + describeExercise(ex) : ''}${ex.calories ? ` <span class="muted">· ${kcal(ex.calories)} kcal</span>` : ''}${isPR(w, ex) ? '<span class="pr-tag">PR</span>' : ''}</li>`).join('')}</ul>` : '';
    return `<div class="workout${editingWorkoutId === w.id ? ' editing' : ''}" data-workout="${esc(w.id)}">
      <div class="workout-top">${typeIcon(w.type)}
        <button type="button" class="grow workout-main" data-edit-workout="${esc(w.id)}" title="Edit this workout"><div class="workout-title">${esc(w.title)}</div><div class="workout-meta">${meta.join(' · ')}</div></button>
        <span class="burn-badge">${icon('flame', 13)} ${kcal(M.workoutCalories(w))} kcal</span>
        <button class="btn sm" data-repeat-workout="${esc(w.id)}" title="Log this workout again today">Do again</button>
        <button class="icon-btn" data-edit-workout="${esc(w.id)}" title="Edit this workout">${icon('pencil', 15)}</button>
        <button class="icon-btn del" data-del-workout="${esc(w.id)}" title="Delete">${icon('x', 15)}</button>
      </div>
      ${exercises}${w.notes ? `<p class="notes">${esc(w.notes)}</p>` : ''}
    </div>`;
  }).join('');

  $('#pr-empty').hidden = prs.length > 0;
  $('#pr-rows').innerHTML = prs.map((pr) => `<tr>
    <td>${esc(pr.name)}</td>
    <td><b>${fmtNum(round1(pr.weight), 1)}</b> ${u}${pr.reps ? ` × ${pr.reps}` : ''}</td>
    <td class="muted">${fmtShort(pr.date)}</td>
  </tr>`).join('');

  renderRoutines();
  renderActivityRows();
}

/* ----- Routines ----- */
function renderRoutines() {
  const list = [...state.routines].sort((a, b) => a.name.localeCompare(b.name));
  $('#routine-empty').hidden = list.length > 0;
  $('#routine-list').innerHTML = list.map((r) => {
    const est = sum(r.exercises.map((ex) => M.activityCalories(ex, todayISO())));
    const names = r.exercises.map((ex) => esc(ex.name));
    return `<div class="routine">
      <div class="routine-top"><span class="routine-name">${esc(r.name)}</span>
        <button class="icon-btn del" data-del-routine="${esc(r.id)}" title="Delete routine">${icon('x', 15)}</button></div>
      <div class="routine-ex">${names.slice(0, 5).join(' · ')}${names.length > 5 ? ` · +${names.length - 5} more` : ''}</div>
      <div class="routine-foot">
        <span class="muted small">${r.exercises.length} exercise${r.exercises.length === 1 ? '' : 's'} · ~${kcal(est)} kcal</span>
        <button class="btn primary sm" data-start-routine="${esc(r.id)}">Start</button>
      </div>
    </div>`;
  }).join('');
}

// Exercises in the form, in the shape we store them.
function currentExercises() {
  updateBurns();
  return activities.map((a) => {
    const ex = { name: a.name, kind: a.kind, calories: Math.round(a.calories || 0) };
    if (a.kind === 'strength') Object.assign(ex, { sets: a.sets, reps: a.reps, weight: a.weight });
    if (a.kind === 'distance') Object.assign(ex, { distance: a.distance, minutes: a.minutes });
    if (a.kind === 'time') Object.assign(ex, { minutes: a.minutes });
    return ex;
  });
}

// Fill the form's exercise list. With useLastTime, weights come from the last time
// you did each exercise (so routines keep up with your progress).
function loadActivities(exercises, { useLastTime = false } = {}) {
  activities = exercises.map((ex) => {
    const def = findExercise(ex.name);
    const kind = ex.kind || def?.kind || 'strength';
    const last = I.lastTimeFor(ex.name);
    const a = { key: uid(), name: ex.name, kind, group: def?.group || 'Custom', last };
    const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
    if (kind === 'strength') Object.assign(a, { sets: ex.sets, reps: ex.reps, weight: r2(useLastTime && last?.weight != null ? last.weight : ex.weight) });
    if (kind === 'distance') Object.assign(a, { distance: r2(ex.distance), minutes: ex.minutes });
    if (kind === 'time') Object.assign(a, { minutes: ex.minutes });
    return a;
  });
  renderActivityRows();
}

function setFormContext(html) {
  const el = $('#form-context');
  el.hidden = !html;
  el.innerHTML = html || '';
  $('#wo-form-title').textContent = editingWorkoutId ? 'Edit workout' : 'Log a workout';
  $('#wo-submit').textContent = editingWorkoutId ? 'Update workout' : 'Save workout';
}

function scrollToForm() {
  $('#workout-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function startRoutine(id) {
  const r = state.routines.find((x) => x.id === id);
  if (!r) return;
  resetWorkoutForm();
  activeRoutineId = r.id;
  $('#wo-title').value = r.name;
  loadActivities(r.exercises, { useLastTime: true });
  setFormContext(`<span class="grow">Started from routine <b>${esc(r.name)}</b>. Weights are from your last session, so adjust anything you change today.</span>
    <button type="button" class="btn sm" data-update-routine>Update routine with these changes</button>
    <button type="button" class="btn sm" data-clear-form>Clear</button>`);
  scrollToForm();
}

// A workout's exercises. Workouts logged in older versions only have a duration
// and/or distance, so turn those into an exercise (the same one used to estimate their burn).
function exercisesOf(w) {
  if ((w.exercises || []).length) return w.exercises;
  if (w.distance) return [{ name: 'Running', kind: 'distance', distance: w.distance, minutes: w.duration }];
  if (w.duration) return [{ name: w.type === 'cardio' ? 'Circuit Training' : 'Weight Training (general)', kind: 'time', minutes: w.duration }];
  return [];
}

function markEditingWorkout() {
  $$('#workout-list .workout').forEach((el) => el.classList.toggle('editing', !!editingWorkoutId && el.dataset.workout === editingWorkoutId));
}

function repeatWorkout(id, edit = false) {
  const w = state.workouts.find((x) => x.id === id);
  if (!w) return;
  resetWorkoutForm();
  $('#wo-title').value = w.title;
  if (edit) {
    editingWorkoutId = w.id;
    $('#wo-date').value = w.date;
    $('#wo-duration').value = w.duration ?? '';
    $('#wo-notes').value = w.notes || '';
  }
  loadActivities(exercisesOf(w));
  markEditingWorkout();
  setFormContext(edit
    ? `<span class="grow">Editing your workout from <b>${fmtDate(w.date, { weekday: 'short', month: 'short', day: 'numeric' })}</b>.</span><button type="button" class="btn sm" data-clear-form>Cancel editing</button>`
    : `<span class="grow">Repeating <b>${esc(w.title)}</b> from ${relativeDay(w.date).toLowerCase()}. Change anything, then save.</span><button type="button" class="btn sm" data-clear-form>Clear</button>`);
  scrollToForm();
}

async function saveRoutine(name, existingId = null) {
  const exercises = currentExercises().map(({ calories, ...ex }) => ex);
  if (!exercises.length) { toast('Add at least one exercise first', 'x'); return false; }
  let r = existingId ? state.routines.find((x) => x.id === existingId)
    : state.routines.find((x) => x.name.toLowerCase() === name.toLowerCase());
  const updated = !!r;
  if (!r) { r = { id: uid(), name }; state.routines.push(r); }
  r.name = name || r.name;
  r.exercises = exercises;
  activeRoutineId = r.id;
  await commit(updated ? `Routine “${r.name}” updated` : `Routine “${r.name}” saved`);
  return true;
}

// --- Exercise search
function setupExerciseSearch() {
  searchBox($('#ex-search'), {
    search: (q) => rank(EXERCISES, q, { limit: 8, extra: (e) => e.group }),
    render: (e) => `${typeIcon(e.kind === 'strength' ? 'strength' : 'cardio')}
      <div class="grow"><div class="title">${esc(e.name)}</div><div class="sub">${esc(e.group)} · ${e.kind === 'strength' ? 'sets & reps' : e.kind === 'distance' ? `distance (${units().dist})` : 'minutes'}</div></div>
      <div class="right">${burnPreview(e)}</div>`,
    onPick: (e) => addActivity(e),
    custom: (q) => `${icon('plus', 16)} Add “${q}” as a custom exercise (sets & reps)`,
    onCustom: (q) => addActivity({ name: q, kind: 'strength', custom: true }),
  });
}

// Typical burn shown in search results so you can compare activities.
function burnPreview(e) {
  const kg = M.weightKgOn() || 70;
  const sample = e.kind === 'strength' ? { sets: 3, reps: 10 } : e.kind === 'distance' ? { distance: 1 } : { minutes: 30 };
  const est = M.activityCalories({ name: e.name, kind: e.kind, ...sample }, todayISO());
  const label = e.kind === 'strength' ? '3×10' : e.kind === 'distance' ? `per ${units().dist}` : '30 min';
  return kg ? `<b>~${kcal(est)}</b> kcal<br>${label}` : '';
}

function addActivity(def) {
  const a = { key: uid(), name: def.name, kind: def.kind, group: def.group || 'Custom', custom: !!def.custom };
  const last = I.lastTimeFor(def.name);
  const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
  if (def.kind === 'strength') Object.assign(a, { sets: last?.sets ?? 3, reps: last?.reps ?? 10, weight: def.bodyweight ? null : r2(last?.weight) });
  else if (def.kind === 'distance') Object.assign(a, { distance: last?.distance ?? null, minutes: null });
  else Object.assign(a, { minutes: last?.minutes ?? 30 });
  a.last = last;
  activities.push(a);
  renderActivityRows();
  const first = $(`[data-act="${a.key}"] input`);
  if (first) { first.focus(); first.select(); }
}

function activityInputs(a) {
  // step="any" so values like 2.5 kg plates or converted units never block saving
  const f = (field, label, ph, step = 1) => {
    const v = a[field] == null ? '' : Math.round(a[field] * 100) / 100;
    return `<label>${label}<input type="number" min="0" step="${step}" data-field="${field}" value="${v}" placeholder="${ph}" /></label>`;
  };
  if (a.kind === 'strength') return f('sets', 'Sets', 3) + f('reps', 'Reps', 10) + f('weight', `Weight (${units().weight})`, 'optional', 'any');
  if (a.kind === 'distance') return f('distance', `Distance (${units().dist})`, '3.1', 'any') + f('minutes', 'Minutes', 'optional');
  return f('minutes', 'Minutes', 30);
}

function renderActivityRows() {
  $('#activity-empty').hidden = activities.length > 0;
  $('#activity-rows').innerHTML = activities.map((a) => `<div class="activity" data-act="${a.key}">
      <div class="activity-name">${typeIcon(a.kind === 'strength' ? 'strength' : 'cardio')}
        <div><div class="title">${esc(a.name)}</div><div class="sub">${esc(a.group)}</div></div></div>
      <div class="activity-inputs">${activityInputs(a)}</div>
      <div class="activity-burn"><span class="burn-val"></span> <button type="button" class="icon-btn del" data-remove="${a.key}" title="Remove">${icon('x', 15)}</button></div>
      <div class="last-time">${a.last ? `Last time (${relativeDay(a.last.date)}): ${esc(describeExercise(a.last))}` : ''}</div>
    </div>`).join('');
  updateBurns();
}

function updateBurns() {
  const date = $('#wo-date').value || todayISO();
  let total = 0;
  for (const a of activities) {
    a.calories = M.activityCalories(a, date);
    total += a.calories;
    const el = $(`[data-act="${a.key}"] .burn-val`);
    if (el) el.innerHTML = a.calories ? `≈ ${kcal(a.calories)} <small>kcal</small>` : '<small>–</small>';
  }
  const box = $('#burn-total');
  box.hidden = !activities.length;
  const kg = M.weightKgOn(date);
  const basis = kg
    ? `Based on your weight of ${fmtNum(round1(M.fromKg(kg)), 1)} ${units().weight}`
    : `<span class="bad">Log your weight for accurate estimates (using ${units().weight === 'kg' ? '70 kg' : '154 lb'} for now)</span>`;
  box.innerHTML = `<span>${icon('flame', 18)} Estimated burn <b>≈ ${kcal(total)} kcal</b></span><span class="muted small">${basis}</span>`;
}

function resetWorkoutForm() {
  $('#workout-form').reset();
  $('#wo-date').value = todayISO();
  activities = [];
  editingWorkoutId = null;
  activeRoutineId = null;
  $('#routine-name-row').hidden = true;
  $('#save-routine-btn').hidden = false;
  setFormContext('');
  renderActivityRows();
  markEditingWorkout();
}

/* ================= Nutrition ================= */
// Calorie counts are never exact, so within 50 kcal of your target counts as hitting it.
const ON_TARGET_KCAL = 50;
const calStatus = (value, target) =>
  !target ? null : Math.abs(value - target) <= ON_TARGET_KCAL ? 'on' : value > target ? 'over' : 'under';

function macroBar(el, { label, value, target, unit, cls = '', tolerance = 0 }) {
  const over = target && value > target + tolerance;
  const onTarget = target && tolerance && Math.abs(value - target) <= tolerance;
  const pct = target ? Math.min(1, value / target) : 0;
  let right = `${fmtNum(value)}${unit}`;
  if (target) right += ` / ${fmtNum(target)}${unit} · ${onTarget ? '<span class="good">on target</span>' : over ? `${fmtNum(value - target)}${unit} over` : `${fmtNum(target - value)}${unit} left`}`;
  else right += ' · <button class="link-btn" data-goto="settings">set a target</button>';
  el.className = `macro ${cls} ${over && cls !== 'protein' ? 'over' : ''}`;
  el.innerHTML = `<div class="macro-head"><b>${label}</b><span>${right}</span></div>
    <div class="progress"><div class="progress-fill"></div></div>`;
  $('.progress-fill', el).style.width = `${pct * 100}%`; // set via JS: the CSP blocks inline style attributes
  $$('[data-goto]', el).forEach((b) => b.addEventListener('click', () => showView(b.dataset.goto)));
}

// Foods you've entered yourself become searchable too.
function customFoods() {
  const known = new Set(FOODS.map((f) => f.name.toLowerCase()));
  const seen = new Map();
  for (const m of [...state.meals].reverse()) {
    const key = m.name.toLowerCase();
    if (known.has(key) || seen.has(key)) continue;
    const s = m.servings || 1;
    seen.set(key, { name: m.name, serving: m.serving || '1 serving', kcal: m.calories / s, protein: (m.protein || 0) / s,
      carbs: m.carbs != null ? m.carbs / s : null, fat: m.fat != null ? m.fat / s : null, aliases: 'my food', group: 'My foods', boost: 3 });
  }
  return [...seen.values()];
}

function setupFoodSearch() {
  searchBox($('#food-search'), {
    search: (q) => rank([...customFoods(), ...FOODS], q, { limit: 8, extra: (f) => f.group }),
    render: (f) => `<div class="grow"><div class="title">${esc(f.name)}</div><div class="sub">${esc(f.serving)}${f.group === 'My foods' ? ' · my food' : ''}${f.online ? ' · online' : ''}</div></div>
      <div class="right"><b>${kcal(f.kcal)}</b> kcal<br>${fmtNum(f.protein)}g protein</div>`,
    onPick: (f) => { pickedFood = { ...f, servings: 1 }; renderPickedFood(); },
    custom: (q) => `${icon('plus', 16)} Enter “${q}” manually`,
    onCustom: (q) => { pickedFood = { custom: true, name: q, servings: 1 }; renderPickedFood(); },
    online: window.api.searchFoodsOnline && {
      label: (q) => `${icon('search', 16)} ${isBarcode(q) ? `Look up barcode ${q} online` : `Search online for “${q}” <span class="muted">(brands &amp; packaged foods)</span>`}`,
      run: async (q) => {
        const res = await window.api.searchFoodsOnline(q);
        if (!res.ok) return { items: [], error: res.error };
        return { items: toFoods(res.products), empty: res.barcode ? `No product found for barcode ${q}.` : undefined };
      },
    },
  });
}

function renderPickedFood() {
  const box = $('#food-picked');
  box.hidden = !pickedFood;
  $$('#meal-list li').forEach((li) => li.classList.toggle('editing', !!pickedFood?.editingId && li.dataset.meal === pickedFood.editingId));
  if (!pickedFood) return;
  const f = pickedFood;
  const editing = !!f.editingId;
  const actionBtn = `<button type="button" class="btn primary" data-fp-add>${editing ? 'Save changes' : `${icon('plus', 16)}Add`}</button>`;
  const dateField = editing ? `<label>Day <input type="date" id="fp-date" value="${esc(f.date)}" max="${todayISO()}" /></label>` : '';
  const cancel = `<button type="button" class="icon-btn" data-fp-cancel title="Cancel">${icon('x', 15)}</button>`;

  if (f.custom) {
    const v = (x) => (x == null ? '' : Math.round(x * 10) / 10);
    const pre = f.prefill || {};
    box.innerHTML = `<div class="fp-head"><div class="fp-title">${editing ? `Edit ${esc(f.name)}` : 'Add a food manually'}</div>${cancel}</div>
      <div class="fp-row">
        <label>Name <input type="text" class="wide" id="fp-name" value="${esc(f.name)}" /></label>
        <label>Calories <input type="number" min="0" step="any" id="fp-cal" placeholder="350" value="${v(pre.calories)}" /></label>
        <label>Protein (g) <input type="number" min="0" step="any" id="fp-pro" placeholder="optional" value="${v(pre.protein)}" /></label>
        <label>Carbs (g) <input type="number" min="0" step="any" id="fp-carb" placeholder="optional" value="${v(pre.carbs)}" /></label>
        <label>Fat (g) <input type="number" min="0" step="any" id="fp-fat" placeholder="optional" value="${v(pre.fat)}" /></label>
        ${dateField}
        ${actionBtn}
      </div>`;
    $('#fp-cal').focus();
    $('#fp-cal').select();
    return;
  }
  box.innerHTML = `<div class="fp-head">
      <div><div class="fp-title">${editing ? 'Edit ' : ''}${esc(f.name)}</div><div class="muted small">1 serving = ${esc(f.serving)}</div></div>
      ${cancel}</div>
    <div class="fp-row">
      <div class="field"><span class="field-label">Servings</span>
        <span class="stepper"><button type="button" data-step="-0.5" aria-label="Fewer servings">−</button><input type="number" id="fp-servings" aria-label="Servings" min="0.25" step="any" value="${f.servings}" /><button type="button" data-step="0.5" aria-label="More servings">+</button></span>
      </div>
      <div class="macro-pills" id="fp-macros"></div>
      ${dateField}
      ${actionBtn}
    </div>
    ${editing ? '<button type="button" class="link-btn small" data-fp-manual>Change calories &amp; macros by hand</button>' : ''}`;
  updatePickedMacros();
  $('#fp-servings').select();
}

function updatePickedMacros() {
  const f = pickedFood;
  if (!f || f.custom) return;
  const s = num($('#fp-servings').value) || 0;
  f.servings = s;
  const pill = (label, v, unit = 'g') => `<span class="pill">${label} <b>${fmtNum(Math.round(v))}${unit}</b></span>`;
  $('#fp-macros').innerHTML = pill('', f.kcal * s, ' kcal').replace('pill"> ', 'pill">')
    + pill('Protein', f.protein * s) + (f.carbs != null ? pill('Carbs', f.carbs * s) : '') + (f.fat != null ? pill('Fat', f.fat * s) : '');
}

// Open a logged food in the panel above the list so you can change it.
function startEditMeal(id) {
  const m = state.meals.find((x) => x.id === id);
  if (!m) return;
  const s = m.servings || 1;
  const per = (v) => (v == null ? null : v / s);
  pickedFood = {
    editingId: m.id, date: m.date, name: m.name, serving: m.serving, servings: s,
    kcal: m.calories / s, protein: per(m.protein) ?? 0, carbs: per(m.carbs), fat: per(m.fat),
    // Foods entered by hand in older versions have no serving info: edit their numbers directly.
    custom: !m.serving,
    prefill: { calories: m.calories, protein: m.protein, carbs: m.carbs, fat: m.fat },
  };
  renderPickedFood();
  $('#food-picked').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Switch an edit from "servings" to typing the numbers in directly.
function switchToManualEdit() {
  const f = pickedFood;
  const s = f.servings || 1;
  const r = (v) => (v == null ? null : v * s);
  f.prefill = { calories: f.kcal * s, protein: r(f.protein), carbs: r(f.carbs), fat: r(f.fat) };
  f.custom = true;
  renderPickedFood();
}

async function addPickedFood() {
  const f = pickedFood;
  if (!f) return;
  let meal;
  if (f.custom) {
    const name = $('#fp-name').value.trim();
    const calories = num($('#fp-cal').value);
    if (!name || calories == null) return toast('Enter a name and calories', 'x');
    // When editing a serving-based food by hand, keep a description of how much it was.
    const serving = f.editingId && f.serving ? (f.servings && f.servings !== 1 ? `${fmtNum(f.servings, 2)} × ${f.serving}` : f.serving) : '1 serving';
    meal = { name, serving, servings: 1, calories: Math.round(calories), protein: num($('#fp-pro').value), carbs: num($('#fp-carb').value), fat: num($('#fp-fat').value) };
  } else {
    const s = f.servings;
    if (!s) return toast('Enter how many servings', 'x');
    const r = (v) => (v == null ? null : Math.round(v * s * 10) / 10);
    meal = { name: f.name, serving: f.serving, servings: s, calories: Math.round(f.kcal * s), protein: r(f.protein), carbs: r(f.carbs), fat: r(f.fat) };
  }

  if (f.editingId) {
    const existing = state.meals.find((m) => m.id === f.editingId);
    if (!existing) { pickedFood = null; renderPickedFood(); return; }
    const before = { ...existing };
    const date = $('#fp-date')?.value || existing.date;
    Object.assign(existing, meal, { date });
    pickedFood = null;
    renderPickedFood();
    await save();
    const moved = date !== before.date ? ` and moved it to ${relativeDay(date).toLowerCase()}` : '';
    toast(`Updated ${meal.name}${moved}`, 'check', {
      label: 'Undo',
      run: async () => { const m = state.meals.find((x) => x.id === before.id); if (m) Object.assign(m, before); await save(); toast('Change undone'); },
    });
    return;
  }

  state.meals.push({ id: uid(), date: nutDate, ...meal });
  pickedFood = null;
  renderPickedFood();
  $('#food-search').focus();
  await commit(`Added ${meal.name} (${kcal(meal.calories)} kcal)`);
}

function renderNutrition() {
  const p = state.profile;
  $('#nut-date').value = nutDate;
  $('#day-next').disabled = nutDate >= todayISO();
  const rel = relativeDay(nutDate);
  $('#nut-day-title').textContent = ['Today', 'Yesterday'].includes(rel) ? rel : fmtDate(nutDate, { weekday: 'long', month: 'short', day: 'numeric' });

  const prevDate = addDays(nutDate, -1);
  const prevMeals = state.meals.filter((m) => m.date === prevDate);
  const prevRel = relativeDay(prevDate);
  $('#copy-prev').hidden = !prevMeals.length;
  $('#copy-prev').textContent = `Copy ${['Today', 'Yesterday'].includes(prevRel) ? prevRel.toLowerCase() : fmtDate(prevDate, { weekday: 'long' })}’s foods (${prevMeals.length})`;

  const totals = I.dayTotals(nutDate);
  macroBar($('#macro-cal'), { label: 'Calories', value: totals.calories, target: p.calorieTarget, unit: ' kcal', tolerance: ON_TARGET_KCAL });
  macroBar($('#macro-pro'), { label: 'Protein', value: totals.protein, target: p.proteinTarget, unit: 'g', cls: 'protein' });

  const meals = state.meals.filter((m) => m.date === nutDate);
  $('#meal-empty').hidden = meals.length > 0;
  $('#meal-list').innerHTML = meals.map((m) => {
    const amount = m.serving ? `${m.servings && m.servings !== 1 ? `${fmtNum(m.servings, 2)} × ` : ''}${esc(m.serving)}` : '';
    const macros = [m.protein != null ? `${fmtNum(m.protein)}g P` : '', m.carbs != null ? `${fmtNum(m.carbs)}g C` : '', m.fat != null ? `${fmtNum(m.fat)}g F` : ''].filter(Boolean).join(' · ');
    return `<li data-meal="${esc(m.id)}" class="${pickedFood?.editingId === m.id ? 'editing' : ''}">
      <button type="button" class="meal-main" data-edit-meal="${esc(m.id)}" title="Edit">
        <span class="name">${esc(m.name)}${amount ? `<div class="muted small">${amount}</div>` : ''}</span>
        <span class="vals"><b>${kcal(m.calories)}</b> kcal${macros ? `<div class="small">${macros}</div>` : ''}</span>
      </button>
      <button class="icon-btn" data-edit-meal="${esc(m.id)}" title="Edit">${icon('pencil', 15)}</button>
      <button class="icon-btn del" data-del-meal="${esc(m.id)}" title="Delete">${icon('x', 15)}</button>
    </li>`;
  }).join('');

  const foods = I.recentFoods();
  $('#quick-foods').innerHTML = foods.length
    ? `<span class="muted small chips-label">Quick add:</span>` + foods.map((f) =>
      `<button type="button" class="chip" data-food="${esc(f.id)}">${esc(f.name)}<small>${kcal(f.calories)}</small></button>`).join('')
    : '';

  const avg = I.avgCalories(7);
  const ms = I.mealStreak();
  const mini = (label, value, sub = '') => `<div class="mini-stat"><div class="label">${label}</div><div class="value">${value}</div>${sub ? `<div class="muted small">${sub}</div>` : ''}</div>`;
  const bal = M.energyBalance(nutDate);
  $('#nut-averages').innerHTML = [
    bal.net != null ? mini(`Net calories (${['Today', 'Yesterday'].includes(rel) ? rel.toLowerCase() : 'this day'})`,
      `<span class="${bal.net < 0 ? 'good' : 'bad'}">${signed(Math.round(bal.net), 0)}</span> <small>kcal</small>`,
      `${kcal(bal.eaten)} eaten − ${kcal(bal.base)} daily burn − ${kcal(bal.exercise)} workouts`) : '',
    mini('Avg calories / day', avg ? `${kcal(avg.calories)} <small>kcal</small>` : '–',
      avg && p.calorieTarget ? {
        on: '<span class="good">On target</span>',
        under: `<span class="good">${kcal(p.calorieTarget - avg.calories)} under target</span>`,
        over: `<span class="bad">${kcal(avg.calories - p.calorieTarget)} over target</span>`,
      }[calStatus(avg.calories, p.calorieTarget)] : ''),
    mini('Avg protein / day', avg ? `${fmtNum(avg.protein)} <small>g</small>` : '–', p.proteinTarget ? `Target ${p.proteinTarget}g` : ''),
    mini('Logging streak', `${ms} <small>day${ms === 1 ? '' : 's'}</small>`, `${avg ? avg.days : 0} of the last 7 days logged`),
  ].join('');

  const hist = I.nutritionHistory(14);
  barChart($('#cal-chart'), {
    empty: 'Log meals to see your calorie history',
    bars: hist.map((d) => ({
      v: d.calories,
      label: fmtDate(d.date, { weekday: 'narrow' }) + ' ' + parseISO(d.date).getDate(),
      color: calStatus(d.calories, p.calorieTarget) === 'over' ? '--danger' : d.date === nutDate ? '--accent-2' : '--accent',
    })),
    hLines: p.calorieTarget ? [{ v: p.calorieTarget, color: '--goal', label: `Target ${kcal(p.calorieTarget)}` }] : [],
    tip: (i) => `<b>${fmtDate(hist[i].date, { weekday: 'short', month: 'short', day: 'numeric' })}</b>${kcal(hist[i].calories)} kcal · ${fmtNum(hist[i].protein)}g protein<br><span class="muted">Click to open this day</span>`,
  });
  $('#cal-chart')._days = hist.map((d) => d.date);
}

/* ================= Progress ================= */
function renderProgress() {
  const p = state.profile;
  const u = units().weight;
  const cur = I.currentWeight();
  const avg = I.avgWeightAround();
  const prevAvg = I.avgWeightAround(addDays(todayISO(), -7));
  const rate = I.weeklyRate();
  const proj = I.projection();
  const lost = p.startWeight != null && cur != null ? p.startWeight - cur : null;
  const monthStart = todayISO().slice(0, 8) + '01';
  const monthWorkouts = state.workouts.filter((w) => w.date >= monthStart);

  const card = (title, value, text, ico, tone = '') => `<div class="card stat insight">
    <div class="stat-top"><span>${title}</span><span class="stat-icon ${tone}">${icon(ico, 16)}</span></div>
    <div class="stat-value">${value}</div><p>${text}</p></div>`;

  let projText = 'Set a goal weight in Settings to get a projection.';
  let projVal = '–';
  if (proj.status === 'reached') { projVal = 'Reached!'; projText = 'You hit your goal. Set a new one to keep going.'; }
  else if (proj.status === 'need-data') projText = 'Log weigh-ins over at least a week to estimate when you’ll reach your goal.';
  else if (proj.status === 'off-track') { projVal = 'Not yet'; projText = 'Your recent trend is moving away from your goal. Check your calories and stay consistent.'; }
  else if (proj.status === 'on-track') {
    projVal = fmtDate(proj.date, { month: 'short', day: 'numeric', year: 'numeric' });
    projText = `About ${Math.max(1, Math.round(proj.weeks))} weeks away if you keep losing ${fmtNum(Math.abs(proj.rate), 1)} ${u} per week.`;
  }

  $('#insights').innerHTML = [
    card('7-day average', W(avg), avg != null && prevAvg != null
      ? `${signed(round1(avg - prevAvg))} ${u} vs the week before. Daily weight jumps around, so this is the number to watch.`
      : 'Averages out daily swings from water, salt, and food.', 'scale'),
    card('Weekly rate', rate == null ? '–' : `${signed(rate)} <small>${u}/wk</small>`,
      rate == null ? 'Needs at least a week of weigh-ins.' : I.rateAdvice(rate) || 'Based on your last 4 weeks of weigh-ins.', 'progress', 'info'),
    card('Projected goal date', projVal, projText, 'calendar', 'goal'),
    card(lost != null && lost < 0 ? 'Total gained' : 'Total lost', lost == null ? '–' : W(Math.abs(lost)),
      lost != null && p.startWeight ? `${fmtNum((Math.abs(lost) / p.startWeight) * 100, 1)}% of your starting weight.` : 'Set your starting weight in Settings.', 'trendDown', 'line'),
    card('Workouts', `${state.workouts.length} <small>total</small>`, `${monthWorkouts.length} this month · ${I.weekStreak()}-week streak hitting your goal of ${p.weeklyWorkoutGoal}/week.`, 'dumbbell'),
    card('Calories burned', `${kcal(M.totalBurned())} <small>kcal</small>`,
      `${kcal(sum(monthWorkouts.map(M.workoutCalories)))} kcal this month from workouts. That’s about ${fmtNum(M.totalBurned() / (u === 'kg' ? 7700 : 3500), 1)} ${u} of fat.`, 'flame', 'goal'),
  ].join('');

  renderBodyMetrics();
  renderEnergyBalance();
  renderMacroSplit();
  renderJourney();
}

function renderBodyMetrics() {
  const p = state.profile;
  const u = units().weight;
  const el = $('#body-metrics');
  const setupNote = (msg) => `<div class="setup-hint">${icon('target', 20)}<div>${msg} <button class="link-btn" data-goto="settings">Open Settings</button></div></div>`;
  if (!p.heightCm) {
    el.innerHTML = setupNote('Add your height in Settings to see your BMI and healthy weight range. Add age and sex too for metabolism and calorie targets.');
    return bindGoto(el);
  }
  const bmi = M.bmi();
  const cat = M.bmiCategory(bmi);
  const goalBmi = p.goalWeight != null ? M.bmi(M.toKg(p.goalWeight)) : null;
  const pos = (b) => `${Math.min(100, Math.max(0, ((b - 15) / 25) * 100))}%`;
  const range = M.healthyRangeKg();
  const bmr = M.bmr();
  const tdee = M.tdee();
  const sug = M.suggestedCalories();
  const bf = M.bodyFatEstimate();
  const metric = (label, value, text = '', extra = '') => `<div class="metric"><div class="label">${label}</div><div class="value">${value}</div>${text ? `<p>${text}</p>` : ''}${extra}</div>`;

  el.innerHTML = `
    <div class="bmi-wrap">
      <div>
        <div class="muted small">Body Mass Index</div>
        <div class="bmi-big">${bmi != null ? fmtNum(bmi, 1) : '–'}</div>
        ${cat ? `<span class="bmi-cat ${cat.tone}">${cat.label}</span>` : ''}
      </div>
      <div>
        <div class="bmi-track">
          <div class="bmi-scale"><span class="z1"></span><span class="z2"></span><span class="z3"></span><span class="z4"></span></div>
          ${goalBmi != null ? `<div class="bmi-marker goal" data-pos="${pos(goalBmi)}" title="Goal BMI ${fmtNum(goalBmi, 1)}"></div>` : ''}
          ${bmi != null ? `<div class="bmi-marker" data-pos="${pos(bmi)}" title="Your BMI ${fmtNum(bmi, 1)}"></div>` : ''}
        </div>
        <div class="bmi-ticks"><span data-pos="${pos(18.5)}">18.5</span><span data-pos="${pos(25)}">25</span><span data-pos="${pos(30)}">30</span></div>
        <p class="muted small">BMI is a quick screening number from height and weight. It doesn’t account for muscle, so lifters often read higher.${goalBmi != null ? ` At your goal weight your BMI would be <b>${fmtNum(goalBmi, 1)}</b> (${M.bmiCategory(goalBmi).label.toLowerCase()}).` : ''}</p>
      </div>
    </div>
    <div class="metric-grid">
      ${metric('Healthy weight range', range ? `${fmtNum(Math.round(M.fromKg(range[0])))}–${fmtNum(Math.round(M.fromKg(range[1])))} <small>${u}</small>` : '–', `BMI 18.5–24.9 at ${M.heightText()}`)}
      ${metric('Resting burn (BMR)', bmr ? `${kcal(bmr)} <small>kcal/day</small>` : '–', bmr ? 'Calories your body uses at complete rest.' : 'Needs age and sex in Settings.')}
      ${metric('Total daily burn (TDEE)', tdee ? `${kcal(tdee)} <small>kcal/day</small>` : '–', tdee ? `Daily activity plus your workouts (avg ${kcal(M.avgExerciseBurn())} kcal/day over 2 weeks).` : 'Needs age and sex in Settings.')}
      ${metric('Suggested calorie target', sug ? `${kcal(sug.target)} <small>kcal/day</small>` : '–',
        sug ? `${sug.mode === 'maintain' ? 'To stay at your current weight.' : `To ${GOALS[sug.mode].verb} about ${M.paceText(p.pace || 'moderate')} (${M.PACE[p.pace || 'moderate'].label.toLowerCase()} pace).`}${sug.floored ? ' Raised to a safe minimum.' : ''} <button class="link-btn" data-goto="plan">See my plan</button>` : 'Needs age and sex in Settings.',
        sug && sug.target !== p.calorieTarget ? `<button class="btn" data-use-cal="${sug.target}">Use as my target</button>` : sug ? '<p class="good">This is your current target.</p>' : '')}
      ${metric('Estimated body fat', bf != null ? `${fmtNum(bf, 1)}<small>%</small>` : '–', bf != null ? 'Rough estimate from BMI, age and sex (±5%).' : 'Needs age and sex in Settings.')}
      ${metric('Protein per body weight', I.dayTotals(todayISO()).protein && M.weightKgOn() ? `${fmtNum(I.dayTotals(todayISO()).protein / M.weightKgOn(), 2)} <small>g/kg today</small>` : '–', '1.6–2.2 g/kg helps keep muscle while losing fat.')}
    </div>`;
  // positions are set from JS because the CSP blocks inline style attributes
  $$('[data-pos]', el).forEach((n) => (n.style.left = n.dataset.pos));
  bindGoto(el);
}

function renderEnergyBalance() {
  const el = $('#energy-balance');
  const b = M.energyBalance();
  if (b.base == null) {
    el.innerHTML = '<div class="empty">Add your height, age and sex in Settings to see how many calories you burn each day.</div>';
    return;
  }
  const trend = M.balanceTrend(7);
  const u = units().weight;
  const rate = I.weeklyRate();
  el.innerHTML = `<div class="balance-rows">
      <div class="balance-row"><span>Eaten today</span><b>${kcal(b.eaten)} kcal</b></div>
      <div class="balance-row"><span>Daily burn (BMR + activity)</span><span>− ${kcal(b.base)} kcal</span></div>
      <div class="balance-row"><span>Workouts today</span><span>− ${kcal(b.exercise)} kcal</span></div>
      <div class="balance-row total"><span>Net</span><span class="${b.net < 0 ? 'good' : 'bad'}">${signed(Math.round(b.net), 0)} kcal ${b.net < 0 ? 'deficit' : 'surplus'}</span></div>
    </div>
    ${!b.logged ? '<p class="muted small">No food logged today yet, so this only counts what you’ve burned.</p>' : fatTodayHtml(b.net)}
    ${fatSinceHtml()}
    ${trend ? `<p class="balance-note">Over ${trend.days} logged day${trend.days === 1 ? '' : 's'} this week you averaged a <b>${kcal(Math.abs(trend.avgNet))} kcal ${trend.avgNet < 0 ? 'deficit' : 'surplus'}</b>, which predicts <b>${signed(trend.perWeek)} ${u}/week</b>.
      ${rate != null ? `Your scale trend is <b>${signed(rate)} ${u}/week</b>.` : ''} If these don't match, your logging or calorie estimates may be off.</p>` : ''}`;
}

// "≈ 0.21 lb of fat lost today"
function fatTodayHtml(net) {
  const fat = M.fatFromNet(net);
  if (fat == null) return '';
  const u = units().weight;
  return `<p class="fat-today">≈ <b class="${fat >= 0 ? 'good' : 'bad'}">${fmtNum(Math.abs(fat), 2)} ${u}</b> of fat ${fat >= 0 ? 'lost' : 'gained'} today <span class="muted small">(if that’s everything you eat today)</span></p>`;
}

// Running estimate since your latest weigh-in.
function fatSinceHtml() {
  const f = M.fatSinceWeighIn();
  if (!f || !f.logged) return '';
  const u = units().weight;
  const when = relativeDay(f.since).toLowerCase();
  const days = f.logged === f.total ? `${f.logged} logged day${f.logged === 1 ? '' : 's'}` : `${f.logged} of ${f.total} days (days without food logged are skipped)`;
  return `<div class="fat-since">
    <div>Since your weigh-in ${/today|yesterday|ago$/.test(when) ? when : `on ${when}`} (<b>${fmtNum(round1(f.weight), 1)} ${u}</b>): about <b class="${f.fat >= 0 ? 'good' : 'bad'}">${fmtNum(Math.abs(f.fat), 2)} ${u}</b> of fat ${f.fat >= 0 ? 'lost' : 'gained'} over ${days}.</div>
    <div class="fat-estimate">Estimated weight <b>≈ ${fmtNum(f.estimate, 1)} ${u}</b></div>
    <p class="muted small">The scale can read 1–3 ${u} above or below this from water, salt and food, so compare it with your weekly trend, not single days.</p>
  </div>`;
}

function renderMacroSplit() {
  const el = $('#macro-split');
  const split = M.macroSplit(7);
  if (!split) { el.innerHTML = '<div class="empty">Log foods from the search to see your protein / carbs / fat balance.</div>'; return; }
  const t = I.dayTotals(todayISO());
  el.innerHTML = `<div class="split-bar"><span class="split-p"></span><span class="split-c"></span><span class="split-f"></span></div>
    <div class="split-legend">
      <div><span>Protein</span><b>${Math.round(split.protein * 100)}%</b><span>${fmtNum(t.protein)}g today</span></div>
      <div><span>Carbs</span><b>${Math.round(split.carbs * 100)}%</b><span>${fmtNum(t.carbs)}g today</span></div>
      <div><span>Fat</span><b>${Math.round(split.fat * 100)}%</b><span>${fmtNum(t.fat)}g today</span></div>
    </div>
    <p class="muted small">Based on ${split.count} food${split.count === 1 ? '' : 's'} with full nutrition info (foods picked from search). For fat loss, many people aim for roughly 30–35% protein, 35–45% carbs and 25–30% fat.</p>`;
  $('.split-p', el).style.flex = split.protein;
  $('.split-c', el).style.flex = split.carbs;
  $('.split-f', el).style.flex = split.fat;
}

function bindGoto(root) {
  $$('[data-goto]', root).forEach((b) => b.addEventListener('click', () => showView(b.dataset.goto)));
}

/* ================= Settings ================= */
function renderHeightInputs(box = '#height-inputs', id = 'set-h') {
  const cm = state.profile.heightCm;
  if (M.isMetric()) {
    $(box).innerHTML = `<input type="number" id="${id}-cm" min="100" max="250" step="any" value="${cm ? Math.round(cm) : ''}" placeholder="175" /> cm`;
  } else {
    const inches = cm ? cm / 2.54 : null;
    const ft = inches ? Math.floor(Math.round(inches) / 12) : '';
    const inch = inches ? Math.round(inches) % 12 : '';
    $(box).innerHTML = `<input type="number" id="${id}-ft" min="3" max="8" step="1" value="${ft}" placeholder="5" aria-label="Feet" /> ft
      <input type="number" id="${id}-in" min="0" max="11" step="any" value="${inch}" placeholder="10" aria-label="Inches" /> in`;
  }
}

function readHeightCm(id = 'set-h') {
  if (M.isMetric()) return num($(`#${id}-cm`).value);
  const ft = num($(`#${id}-ft`).value), inch = num($(`#${id}-in`).value);
  if (ft == null && inch == null) return null;
  return ((ft || 0) * 12 + (inch || 0)) * 2.54;
}

function fillSettings() {
  const p = state.profile;
  const r = (v) => (v == null ? '' : round1(v));
  $('#set-name').value = p.name || '';
  $('#set-units').value = p.units;
  $('#set-start').value = r(p.startWeight);
  $('#set-goal').value = r(p.goalWeight);
  $('#set-weekly').value = p.weeklyWorkoutGoal ?? 3;
  $('#set-cal').value = p.calorieTarget ?? '';
  $('#set-pro').value = p.proteinTarget ?? '';
  $('#set-age').value = p.age ?? '';
  $('#set-sex').value = p.sex ?? '';
  $('#set-activity').innerHTML = Object.entries(M.ACTIVITY).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  $('#set-activity').value = p.activity || 'sedentary';
  $('#set-pace').innerHTML = paceOptions();
  $('#set-pace').value = p.pace || 'moderate';
  renderHeightInputs();
  updateSettingHints();
  fillReminders();
  fillBackups();
}

async function fillReminders() {
  const r = state.profile.reminders;
  $('#rem-weigh-on').checked = r.weighIn.on;
  $('#rem-weigh-time').value = r.weighIn.time;
  $('#rem-food-on').checked = r.food.on;
  $('#rem-food-time').value = r.food.time;
  $('#rem-weigh-time').disabled = !r.weighIn.on;
  $('#rem-food-time').disabled = !r.food.on;
  $('#rem-checkin-on').checked = r.checkIn.on;
  $('#rem-checkin-time').value = r.checkIn.time;
  $('#rem-checkin-time').disabled = !r.checkIn.on;
  const login = (await window.api.getLoginItem?.()) || { supported: false, on: false };
  $('#login-on').checked = login.on;
  $('#login-on').disabled = !login.supported;
  $('#login-hint').hidden = login.supported;
}

/* ---------- Backups ---------- */
let backupState = null;

async function fillBackups(status) {
  const st = status || (await window.api.backupStatus?.());
  backupState = st || null;
  $('#backup-unavailable').hidden = !!st;
  $('#backup-on').disabled = !st;
  if (!st) { $('#backup-auto').hidden = true; $('#backup-on').checked = false; $('#backup-last').textContent = ''; return; }
  $('#backup-on').checked = st.on;
  $('#backup-auto').hidden = !st.on;
  $('#backup-folder').textContent = st.label;
  $('#backup-reset').hidden = !st.custom;
  $('#backup-hint').textContent = st.iCloud
    ? `Saved to iCloud Drive, so your data is safe even if something happens to this Mac. The last ${st.keep} days are kept.`
    : `The last ${st.keep} days are kept. Pick a folder in iCloud Drive, Dropbox or OneDrive to keep a copy off this computer.`;
  $('#backup-error').hidden = !st.error;
  $('#backup-error').textContent = st.error ? `Last backup failed: ${st.error}` : '';
  const last = st.backups[0];
  $('#backup-last').textContent = last ? `Last backup: ${relativeDay(last.date).toLowerCase()}` : 'No backups yet';
  const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  $('#backup-list').innerHTML = st.backups.length
    ? st.backups.map((b) => `<option value="${esc(b.file)}">${esc(fmtDate(b.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))} (${fmtSize(b.size)})</option>`).join('')
    : '<option value="">No backups yet</option>';
  $('#backup-list').disabled = $('#backup-restore').disabled = !st.backups.length;
}

// Check that a file looks like Gym Buddy data, then replace everything with it.
async function restoreData(data, label) {
  if (!data || !Array.isArray(data.weights) || !Array.isArray(data.workouts)) {
    alert("That file doesn't look like a Gym Buddy backup.");
    return;
  }
  const n = (c, word) => `${c} ${word}${c === 1 ? '' : 's'}`;
  const counts = `${n(data.weights.length, 'weigh-in')}, ${n(data.workouts.length, 'workout')} and ${n((data.meals || []).length, 'food')}`;
  if (!confirm(`Replace all current data with ${label}?\n\nIt has ${counts}. A copy of your current data is saved to the backup folder first.`)) return;
  await window.api.saveBeforeRestore?.();
  replaceState(data);
  fillSettings();
  await commit('Data restored');
}

async function saveReminders() {
  const r = state.profile.reminders;
  r.weighIn = { on: $('#rem-weigh-on').checked, time: $('#rem-weigh-time').value || '08:00' };
  r.food = { on: $('#rem-food-on').checked, time: $('#rem-food-time').value || '20:00' };
  r.checkIn = { on: $('#rem-checkin-on').checked, time: $('#rem-checkin-time').value || '10:00' };
  $('#rem-weigh-time').disabled = !r.weighIn.on;
  $('#rem-food-time').disabled = !r.food.on;
  $('#rem-checkin-time').disabled = !r.checkIn.on;
  await save();
  const t = (v) => new Date(`2000-01-01T${v}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const on = [r.weighIn.on && `weigh-in at ${t(r.weighIn.time)}`, r.food.on && `food at ${t(r.food.time)}`, r.checkIn.on && `check-in at ${t(r.checkIn.time)}`].filter(Boolean);
  toast(on.length ? `Reminders: ${on.join(', ')}` : 'Reminders turned off', 'check');
}

function updateSettingHints() {
  const goal = num($('#set-goal').value) ?? I.currentWeight();
  if (goal) {
    const lb = M.isMetric() ? goal / 0.45359237 : goal;
    $('#protein-hint').textContent = `Common guideline: about ${Math.round(lb * 0.7)}–${Math.round(lb * 1)}g (0.7–1g per lb of goal weight).`;
  } else $('#protein-hint').textContent = '';
  const sug = M.suggestedCalories();
  $('#cal-hint').innerHTML = sug ? `Suggested: <b>${kcal(sug.target)}</b> kcal for your body info and pace.` : 'Fill in Body info below to get a suggestion.';
}


/* ================= My Plan ================= */
let planMode = null; // which goal's food picks are shown (null = follow your goal)

const paceOptions = () => {
  const mode = M.goalMode();
  return Object.entries(M.PACE).map(([k, v]) => `<option value="${k}">${v.label}: ${mode === 'maintain' ? `−${v.deficit} kcal/day to lose, +${v.surplus} to gain` : `about ${M.paceText(k, mode)} (${mode === 'bulk' ? '+' + v.surplus : '−' + v.deficit} kcal/day)`}</option>`).join('');
};

function fillPlanForm() {
  const p = state.profile;
  const r = (v) => (v == null ? '' : round1(v));
  $('#plan-current').value = r(I.currentWeight());
  $('#plan-goal').value = r(p.goalWeight);
  $('#plan-age').value = p.age ?? '';
  $('#plan-sex').value = p.sex ?? '';
  $('#plan-activity').innerHTML = Object.entries(M.ACTIVITY).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  $('#plan-activity').value = p.activity || 'sedentary';
  $('#plan-pace').innerHTML = paceOptions();
  $('#plan-pace').value = p.pace || 'moderate';
  renderHeightInputs('#plan-height', 'plan-h');
}

function renderPlan() {
  renderCheckIn();
  const p = state.profile;
  const u = units().weight;
  const el = $('#plan-result');
  const missing = [];
  if (I.currentWeight() == null) missing.push('current weight');
  if (p.goalWeight == null) missing.push('goal weight');
  if (!p.heightCm) missing.push('height');
  if (!p.age) missing.push('age');
  if (!p.sex) missing.push('sex');
  const sug = missing.length ? null : M.suggestedCalories();
  const mode = sug?.mode || M.goalMode();

  if (!sug) {
    el.innerHTML = `<h2>Your daily plan</h2>
      <div class="setup-hint">${icon('target', 20)}<div>Fill in your ${missing.join(', ').replace(/, ([^,]*)$/, ' and $1')} on the left, then click <b>Update my plan</b> to see how much to eat each day.</div></div>`;
  } else {
    const g = GOALS[mode];
    const macros = M.suggestedMacros(sug.target, mode);
    const cur = I.currentWeight();
    const diff = Math.abs(cur - p.goalWeight);
    const change = Math.round(Math.abs(sug.change) / 10) * 10;
    const doneDate = sug.weeks ? addDays(todayISO(), Math.round(sug.weeks * 7)) : null;
    const isCurrent = p.calorieTarget === sug.target && p.proteinTarget === macros.protein;
    const explain = mode === 'maintain'
      ? `You’re within ${M.isMetric() ? '1 kg' : '2 lb'} of your goal, so eat about what you burn (~${kcal(sug.tdee)} kcal/day).`
      : `That’s a <b>${kcal(change)} kcal daily ${mode === 'cut' ? 'deficit' : 'surplus'}</b> ${mode === 'cut' ? 'below' : 'above'} the ~${kcal(sug.tdee)} kcal you burn, to ${g.verb} about ${M.paceText(p.pace || 'moderate', mode)}.`;
    el.innerHTML = `<div class="plan-head"><h2>Your daily plan</h2><span class="mode-badge ${mode}">${g.label}</span></div>
      <div class="plan-big"><b>${kcal(sug.target)}</b> <span>kcal / day</span></div>
      <p>${explain}${sug.floored ? ' <span class="warn-text">Raised to a safe minimum, so progress will be slower.</span>' : ''}</p>
      ${doneDate ? `<p class="muted">${fmtNum(round1(diff), 1)} ${u} to go. At this pace you’d reach <b>${fmtNum(round1(p.goalWeight), 1)} ${u}</b> around <b>${fmtDate(doneDate, { month: 'short', day: 'numeric', year: 'numeric' })}</b> (${Math.round(sug.weeks)} weeks).</p>` : ''}
      <div class="plan-macros">
        <div><b>${macros.protein}g</b><span>Protein</span></div>
        <div><b>${macros.carbs}g</b><span>Carbs</span></div>
        <div><b>${macros.fat}g</b><span>Fat</span></div>
      </div>
      <p class="muted small">${mode === 'cut' ? 'High protein helps you keep muscle while losing fat.' : mode === 'bulk' ? 'Lift hard and eat enough protein so the extra calories build muscle.' : 'Keep protein steady and adjust if your weight starts to drift.'} Calories burned in workouts you log are already counted.${p.burnAdjust ? ` Your burn includes a ${signed(Math.round(p.burnAdjust), 0)} kcal correction from weekly check-ins.` : ''}</p>
      ${isCurrent ? `<p class="good">${icon('check', 15)} These are your daily targets.</p>`
        : `<button class="btn primary" data-use-plan="${sug.target}:${macros.protein}">Use as my daily targets</button>`}`;
  }

  // Food picks: your goal by default, or whichever tab you pick.
  const shown = planMode || mode;
  $('#plan-mode').innerHTML = ['cut', 'maintain', 'bulk'].map((m) => `<button type="button" data-plan-mode="${m}" class="${m === shown ? 'active' : ''}">${GOALS[m].label}</button>`).join('');
  const g = GOALS[shown];
  $('#plan-foods-title').textContent = `Good foods for ${g.label.toLowerCase()}`;
  $('#plan-fast-title').textContent = `Fast food picks for ${g.label.toLowerCase()}`;
  $('#plan-foods-intro').textContent = g.foodsIntro;
  $('#plan-fast-intro').textContent = g.fastIntro;
  const card = ([name, why]) => {
    const f = FOODS.find((x) => x.name === name);
    if (!f) return '';
    return `<div class="pick">
      <div class="pick-top"><div class="grow"><div class="pick-name">${esc(f.name)}</div><div class="muted small">${esc(f.serving)}</div></div>
        <button type="button" class="btn sm" data-log-food="${esc(f.name)}" title="Add 1 serving to today’s food log">${icon('plus', 14)}Log</button></div>
      <div class="pick-macros"><span><b>${kcal(f.kcal)}</b> kcal</span><span><b>${fmtNum(f.protein)}g</b> protein</span><span class="muted">${fmtNum(f.carbs)}g C · ${fmtNum(f.fat)}g F</span></div>
      <p class="pick-why">${esc(why)}</p>
    </div>`;
  };
  $('#plan-foods').innerHTML = g.foods.map(card).join('');
  $('#plan-fast').innerHTML = g.fastFood.map(card).join('');
}

async function logFoodByName(name) {
  const f = FOODS.find((x) => x.name === name);
  if (!f) return;
  const meal = { id: uid(), date: todayISO(), name: f.name, serving: f.serving, servings: 1, calories: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat };
  state.meals.push(meal);
  const eaten = I.dayTotals(todayISO()).calories;
  await save();
  const t = state.profile.calorieTarget;
  toast(`Logged ${f.name} for today${t ? ` (${kcal(eaten)} of ${kcal(t)} kcal)` : ''}`, 'check', {
    label: 'Undo',
    run: async () => { state.meals = state.meals.filter((m) => m.id !== meal.id); await save(); toast('Removed'); },
  });
}

async function savePlanForm() {
  const p = state.profile;
  const current = num($('#plan-current').value);
  p.goalWeight = num($('#plan-goal').value);
  p.heightCm = readHeightCm('plan-h');
  p.age = num($('#plan-age').value);
  p.sex = $('#plan-sex').value || null;
  p.activity = $('#plan-activity').value;
  p.pace = $('#plan-pace').value;
  // A changed current weight is saved as today's weigh-in.
  let logged = false;
  if (current && (I.currentWeight() == null || Math.abs(current - I.currentWeight()) >= 0.05)) {
    const today = todayISO();
    const existing = state.weights.find((w) => w.date === today);
    if (existing) existing.value = current;
    else state.weights.push({ id: uid(), date: today, value: current });
    logged = true;
  }
  if (p.startWeight == null && I.currentWeight() != null) p.startWeight = I.sortedWeights()[0].value;
  planMode = null;
  await commit(logged ? 'Plan updated and today’s weigh-in saved' : 'Plan updated');
  fillPlanForm();
}



/* ================= Weekly check-in ================= */
let checkinOpen = false; // "Check in early" pressed

function renderCheckIn() {
  const el = $('#checkin');
  const u = units().weight;
  const due = checkInDue();
  const next = nextCheckInDate();
  const last = lastCheckIn();
  const a = analyzeCheckIn();
  const p = state.profile;
  const show = due || checkinOpen;
  $('#checkin-when').textContent = due ? 'Due now' : next ? `Next one ${relativeDay(next).toLowerCase() === 'tomorrow' ? 'tomorrow' : `on ${fmtDate(next, { weekday: 'short', month: 'short', day: 'numeric' })}`}` : '';

  const history = state.checkins.slice(-6).reverse().map((c) => `<li>
      <span class="muted">${fmtDate(c.date, { month: 'short', day: 'numeric' })}</span>
      ${c.skipped ? '<span class="muted">Skipped (not enough data)</span>'
        : `<span>${signed(round1(c.rate), 1)} ${u}/wk</span><span>${c.newTarget !== c.oldTarget && c.applied ? `${kcal(c.oldTarget)} → <b>${kcal(c.newTarget)}</b> kcal` : `Kept <b>${kcal(c.oldTarget)}</b> kcal`}</span>`}
    </li>`).join('');
  const historyHtml = history ? `<h3 class="checkin-sub">Past check-ins</h3><ul class="checkin-history">${history}</ul>` : '';
  const adjustNote = p.burnAdjust ? `<p class="muted small">Your daily burn estimate includes a <b>${signed(Math.round(p.burnAdjust), 0)} kcal</b> correction from check-ins, so My Plan and your energy balance match what your body actually does. <button class="link-btn" data-checkin-reset>Reset it</button></p>` : '';

  if (!show) {
    el.innerHTML = `<p class="muted">${last
      ? `Last check-in ${relativeDay(last.date).toLowerCase()}. Keep weighing in and logging food, and next week’s check-in will fine-tune your calories again.`
      : 'Once a week, Gym Buddy compares what you ate with what the scale did, works out your real daily burn, and suggests a calorie target that keeps you on pace.'}</p>
      ${a.ready && last?.date !== todayISO() ? '<button class="btn" data-checkin-open>Check in now</button>' : ''}
      ${adjustNote}${historyHtml}`;
    return;
  }

  if (!a.ready) {
    const row = (ok, text) => `<li class="${ok ? 'ok' : ''}">${icon(ok ? 'check' : 'x', 14)} ${text}</li>`;
    el.innerHTML = `<p>Not enough data for a reliable check-in yet. Over the last ${a.windowDays === 14 ? '2' : '3'} weeks it needs:</p>
      <ul class="checkin-needs">
        ${row(a.have.weighIns >= a.need.weighIns, `At least ${a.need.weighIns} weigh-ins (you have ${a.have.weighIns})`)}
        ${row(a.have.span >= a.need.span, `Weigh-ins spread over ${a.need.span}+ days (yours span ${a.have.span})`)}
        ${row(a.have.foodDays >= a.need.foodDays, `${a.need.foodDays}+ days with your food fully logged (you have ${a.have.foodDays}). Days under ${kcal(a.minDay)} kcal count as not fully logged.`)}
      </ul>
      ${due ? '<button class="btn" data-checkin-skip>Skip this week</button>' : '<button class="btn" data-checkin-close>Close</button>'}
      ${adjustNote}${historyHtml}`;
    return;
  }

  const planned = a.plannedPerWeek, actual = a.actualPerWeek;
  const goalWord = a.mode === 'cut' ? 'losing' : a.mode === 'bulk' ? 'gaining' : 'changing';
  const verdict = a.onTrack
    ? `<b>You’re right on track.</b> Keep eating about <b>${kcal(a.current)}</b> kcal a day.`
    : `${a.newTarget < a.current ? 'Lower' : 'Raise'} your daily target from <b>${kcal(a.current)}</b> to <b>${kcal(a.newTarget)}</b> kcal. Your body is burning about <b>${kcal(a.burn)}</b> a day, ${a.formula != null ? `${a.burn < a.formula ? 'less' : 'more'} than the formula’s ${kcal(a.formula)}` : 'based on your data'}.`;
  el.innerHTML = `<div class="checkin-stats">
      <div><span>Average eaten</span><b>${kcal(a.avgIntake)} <small>kcal/day</small></b><em>${a.have.foodDays} of ${a.windowDays} days logged</em></div>
      <div><span>Scale trend</span><b>${signed(round1(actual), 1)} <small>${u}/week</small></b><em>Planned ${signed(round1(planned), 1)} ${u}/week</em></div>
      <div><span>Your real daily burn</span><b>≈ ${kcal(a.burn)} <small>kcal</small></b><em>${a.formula != null ? `Formula said ${kcal(a.formula)}` : 'From your data'}</em></div>
    </div>
    <div class="checkin-verdict ${a.onTrack ? 'good' : ''}"><div>${verdict}</div>
      ${a.capped ? `<div class="muted small">The full change would be to ${kcal(a.ideal)} kcal. It’s spread over the next few check-ins (at most ${MAX_STEP} kcal a week) so it stays easy to adjust to.</div>` : ''}
      ${a.floored ? `<div class="muted small">Kept at the safe minimum of ${kcal(M.calorieFloor())} kcal. To go faster, add activity instead of eating less.</div>` : ''}
    </div>
    ${a.mode !== 'maintain' && !a.onTrack ? (() => {
      const slower = Math.abs(actual) < Math.abs(planned);
      return `<p class="muted small">You’re ${goalWord} ${slower ? 'slower' : 'faster'} than your ${M.PACE[p.pace || 'moderate'].label.toLowerCase()} pace.${slower
        ? ' Small misses in logging (oils, sauces, drinks) are the most common reason, so the new target accounts for them.'
        : ' Early in a diet, water weight can make the scale move extra fast, which evens out after a couple of weeks.'}</p>`;
    })() : ''}
    <div class="form-actions">
      ${a.onTrack ? '<button class="btn primary" data-checkin-apply>Done</button>'
        : `<button class="btn primary" data-checkin-apply>Use ${kcal(a.newTarget)} kcal/day</button><button class="btn" data-checkin-keep>Keep ${kcal(a.current)}</button>`}
      ${!due ? '<button class="btn" data-checkin-close>Not now</button>' : ''}
    </div>
    ${adjustNote}${historyHtml}`;
}

function renderCheckInBanner() {
  const el = $('#checkin-banner');
  const a = checkInDue() ? analyzeCheckIn() : null;
  el.hidden = !a?.ready;
  if (!a?.ready) return;
  el.innerHTML = `${icon('calendar', 22)}<div class="grow"><strong>Your weekly check-in is ready.</strong> ${a.onTrack
    ? 'You’re on track with your calories.'
    : `It suggests <b>${kcal(a.newTarget)}</b> kcal/day (now ${kcal(a.current)}).`}</div>
    <button class="btn primary sm" data-goto="plan">Open check-in</button>`;
  bindGoto(el);
}

async function finishCheckIn(kind) {
  const a = analyzeCheckIn();
  const p = state.profile;
  const before = { target: p.calorieTarget, adjust: p.burnAdjust, count: state.checkins.length };
  const rec = { id: uid(), date: todayISO() };
  if (kind === 'skip' || !a.ready) Object.assign(rec, { skipped: true });
  else {
    Object.assign(rec, { avgIntake: Math.round(a.avgIntake), loggedDays: a.have.foodDays, rate: round1(a.actualPerWeek) , burn: Math.round(a.burn), oldTarget: a.current, newTarget: kind === 'apply' ? a.newTarget : a.current, applied: kind === 'apply' });
    if (kind === 'apply') { p.calorieTarget = a.newTarget; p.burnAdjust = a.burnAdjust; }
  }
  state.checkins.push(rec);
  checkinOpen = false;
  await save();
  const msg = rec.skipped ? 'Check-in skipped. See you next week.'
    : kind === 'apply' && a.newTarget !== a.current ? `New daily target: ${kcal(a.newTarget)} kcal` : `Check-in done. Keeping ${kcal(a.current)} kcal a day`;
  toast(msg, 'check', {
    label: 'Undo',
    run: async () => { state.checkins.length = before.count; p.calorieTarget = before.target; p.burnAdjust = before.adjust; await save(); },
  });
}

function wireCheckIn() {
  $('#checkin').addEventListener('click', async (e) => {
    if (e.target.closest('[data-checkin-apply]')) return finishCheckIn('apply');
    if (e.target.closest('[data-checkin-keep]')) return finishCheckIn('keep');
    if (e.target.closest('[data-checkin-skip]')) return finishCheckIn('skip');
    if (e.target.closest('[data-checkin-open]')) { checkinOpen = true; return renderCheckIn(); }
    if (e.target.closest('[data-checkin-close]')) { checkinOpen = false; return renderCheckIn(); }
    if (e.target.closest('[data-checkin-reset]')) {
      const old = state.profile.burnAdjust;
      state.profile.burnAdjust = 0;
      await save();
      toast('Burn correction reset to the formula', 'check', { label: 'Undo', run: async () => { state.profile.burnAdjust = old; await save(); } });
    }
  });
}

/* ================= Goal journey ================= */
// A hot air balloon rises up a winding path in the sky, one level at a time.
const SKY_W = 400, LEVEL_GAP = 120, SKY_TOP = 150, SKY_BOTTOM = 110;
let lastBalloon = null;   // where the balloon was drawn last, so it can float up from there
let selectedLevel = null; // level highlighted in the rewards list

// The balloon, centered on its envelope; `id` keeps clip-path ids unique per drawing.
function balloonSvg(id) {
  const env = 'M0,-50 C30,-50 42,-28 36,-8 C31,6 16,12 10,16 L-10,16 C-16,12 -31,6 -36,-8 C-42,-28 -30,-50 0,-50 Z';
  return `<g class="balloon-bob">
    <clipPath id="env-${id}"><path d="${env}"/></clipPath>
    <path d="${env}" fill="#ef4444"/>
    <g clip-path="url(#env-${id})">
      <ellipse cx="0" cy="-17" rx="25" ry="40" fill="#fde047"/>
      <ellipse cx="0" cy="-17" rx="15" ry="40" fill="#ef4444"/>
      <ellipse cx="0" cy="-17" rx="6" ry="40" fill="#fde047"/>
      <ellipse cx="-20" cy="-32" rx="6" ry="11" fill="#fff" opacity=".35"/>
    </g>
    <path d="${env}" fill="none" stroke="#b91c1c" stroke-width="1.5"/>
    <ellipse cx="-17" cy="-10" rx="4.5" ry="3" fill="#fb7185" opacity=".75"/>
    <ellipse cx="17" cy="-10" rx="4.5" ry="3" fill="#fb7185" opacity=".75"/>
    <circle cx="-9" cy="-19" r="3.6" fill="#1f2937"/><circle cx="-8" cy="-20.2" r="1.2" fill="#fff"/>
    <circle cx="9" cy="-19" r="3.6" fill="#1f2937"/><circle cx="10" cy="-20.2" r="1.2" fill="#fff"/>
    <path d="M-7,-9 Q0,-2 7,-9" fill="none" stroke="#1f2937" stroke-width="2.2" stroke-linecap="round"/>
    <rect x="-11" y="14" width="22" height="4.5" rx="2" fill="#b91c1c"/>
    <path d="M-9,18 L-7,29 M9,18 L7,29 M0,18 L0,29" stroke="#7c4a1e" stroke-width="1.4"/>
    <circle cx="0" cy="26" r="4.2" fill="#fcd9b6"/><path d="M-4,24.5 Q0,20 4,24.5 Z" fill="#7c2d12"/>
    <rect x="-10" y="28" width="20" height="13" rx="2.5" fill="#b7791f"/>
    <path d="M-10,32.5 H10 M-10,36.5 H10 M-4,28 V41 M4,28 V41" stroke="#8a5a14" stroke-width="1"/>
    <rect x="-11.5" y="27" width="23" height="3.6" rx="1.6" fill="#7c4a1e"/>
  </g>`;
}

function cloudSvg(x, y, s = 1, o = 0.92) {
  return `<g transform="translate(${x} ${y}) scale(${s})" opacity="${o}" fill="#fff">
    <ellipse cx="0" cy="0" rx="26" ry="15"/><ellipse cx="-22" cy="6" rx="18" ry="12"/>
    <ellipse cx="22" cy="5" rx="20" ry="13"/><ellipse cx="0" cy="9" rx="34" ry="9"/></g>`;
}

// Position of each stop: the launch pad (0) on the ground, then levels zig-zagging upward.
function journeyPoints(n) {
  const H = SKY_TOP + n * LEVEL_GAP + SKY_BOTTOM;
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push({ x: i === 0 ? SKY_W / 2 : i % 2 ? 300 : 100, y: H - SKY_BOTTOM + 30 - i * LEVEL_GAP });
  return { H, pts };
}

// Cubic curve between stops k and k+1 (leaves and arrives vertically, for a smooth winding path).
const segCtrl = (a, b) => [a, { x: a.x, y: a.y - LEVEL_GAP / 2 }, { x: b.x, y: b.y + LEVEL_GAP / 2 }, b];
function bezierAt([p0, p1, p2, p3], t) {
  const u = 1 - t;
  const f = (k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k];
  return { x: f('x'), y: f('y') };
}
// The first part (0..t) of a curve, as its own curve (de Casteljau split).
function bezierHead([p0, p1, p2, p3], t) {
  const L = (a, b) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const a = L(p0, p1), b = L(p1, p2), c = L(p2, p3), d = L(a, b), e = L(b, c), f = L(d, e);
  return [p0, a, d, f];
}
const curveD = ([, c1, c2, b]) => `C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`;

// Where the balloon is: which stretch of path your current weight is on, and how far along.
function balloonPlace(j, pts) {
  const W = [j.start, ...j.levels.map((l) => l.weight)];
  const n = j.levels.length;
  let k = 0;
  while (k < n && (j.current - W[k + 1]) * j.dir >= -1e-9) k++;
  if (k >= n) return { k: n, t: 0, pos: pts[n] };
  const t = Math.min(1, Math.max(0, (j.current - W[k]) / (W[k + 1] - W[k])));
  return { k, t, pos: bezierAt(segCtrl(pts[k], pts[k + 1]), t) };
}

function journeySvg(j) {
  const u = units().weight;
  const n = j.levels.length;
  const { H, pts } = journeyPoints(n);
  const place = balloonPlace(j, pts);

  const full = pts.slice(1).map((p, i) => curveD(segCtrl(pts[i], p))).join(' ');
  let done = '';
  for (let i = 0; i < place.k; i++) done += ' ' + curveD(segCtrl(pts[i], pts[i + 1]));
  if (place.k < n && place.t > 0) done += ' ' + curveD(bezierHead(segCtrl(pts[place.k], pts[place.k + 1]), place.t));

  let clouds = '';
  for (let i = 0; i <= n; i++) {
    const side = i % 2 ? 70 + ((i * 37) % 30) : 330 - ((i * 23) % 30);
    clouds += cloudSvg(side, pts[i].y - LEVEL_GAP / 2 + ((i * 17) % 20) - 10, 0.75 + ((i * 13) % 5) / 10, 0.85);
  }

  const nodes = j.levels.map((l, i) => {
    const p = pts[i + 1];
    const next = j.next && j.next.level === l.level;
    const state = l.claimedOn ? 'claimed' : l.reachedOn ? 'reached' : next ? 'next' : 'locked';
    const r = l.final ? 25 : 20;
    const inner = l.claimedOn
      ? '<path d="M-7,0 L-2,5 L8,-6" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>'
      : l.reachedOn
        ? '<g fill="#fff"><rect x="-8" y="-3" width="16" height="11" rx="1.5"/><rect x="-9.5" y="-7" width="19" height="5" rx="1.5"/></g><path d="M0,-7 V8" stroke="#f59e0b" stroke-width="2.4"/><path d="M0,-7 C-6,-14 -10,-8 0,-7 C10,-8 6,-14 0,-7" fill="none" stroke="#fff" stroke-width="2"/>'
        : `<text y="5" text-anchor="middle" class="node-num">${l.final ? '★' : l.level}</text>`;
    const left = p.x > SKY_W / 2; // label goes toward the middle of the sky
    const reward = l.reward.length > 26 ? l.reward.slice(0, 25) + '…' : l.reward;
    const line1 = `${l.final ? 'GOAL · ' : ''}${fmtNum(l.weight, 1)} ${u}`;
    const w = Math.max(line1.length * 7, reward.length * 5.7) + 16;
    const lx = left ? p.x - r - 10 - w : p.x + r + 10;
    const flag = l.final ? `<path d="M${p.x},${p.y - r} V${p.y - r - 34}" stroke="#78350f" stroke-width="2.5"/><path d="M${p.x},${p.y - r - 34} L${p.x + 26},${p.y - r - 27} L${p.x},${p.y - r - 20} Z" fill="#f59e0b"/>` : '';
    return `<g class="node ${state}${selectedLevel === l.level ? ' selected' : ''}" data-level="${l.level}">
      ${flag}
      ${state === 'reached' ? `<circle class="pulse" cx="${p.x}" cy="${p.y}" r="${r + 6}"/>` : ''}
      <circle class="node-dot" cx="${p.x}" cy="${p.y}" r="${r}"/>
      <g transform="translate(${p.x} ${p.y})">${inner}</g>
      <g class="node-label"><rect x="${lx}" y="${p.y - 20}" width="${w}" height="40" rx="10"/>
        <text x="${lx + 9}" y="${p.y - 4}" class="label-w">${esc(line1)}</text>
        <text x="${lx + 9}" y="${p.y + 12}" class="label-r">${esc(reward)}</text></g>
    </g>`;
  }).join('');

  const g = pts[0];
  return { place, H, svg: `<svg viewBox="0 0 ${SKY_W} ${H}" class="journey-svg" role="img" aria-label="Goal journey: level ${j.reachedCount} of ${n}">
    <defs>
      <linearGradient id="jsky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#3b6fd8"/><stop offset=".45" stop-color="#7fb6f5"/><stop offset="1" stop-color="#d9eeff"/>
      </linearGradient>
      <radialGradient id="jsun"><stop offset=".55" stop-color="#fde68a"/><stop offset="1" stop-color="#fde68a" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${SKY_W}" height="${H}" fill="url(#jsky)"/>
    <circle cx="336" cy="62" r="48" fill="url(#jsun)"/><circle cx="336" cy="62" r="24" fill="#fcd34d"/>
    ${clouds}
    <path d="M0,${H - 58} Q100,${H - 92} 200,${H - 70} T400,${H - 66} V${H} H0 Z" fill="#4ade80"/>
    <path d="M0,${H - 30} Q120,${H - 58} 240,${H - 36} T400,${H - 40} V${H} H0 Z" fill="#22c55e"/>
    <path d="M${g.x},${g.y} ${full}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="14" stroke-linecap="round"/>
    <path d="M${g.x},${g.y} ${full}" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round"/>
    ${done ? `<path d="M${g.x},${g.y}${done}" fill="none" stroke="#fbbf24" stroke-width="7" stroke-linecap="round"/>` : ''}
    <rect x="${g.x - 34}" y="${g.y + 4}" width="68" height="9" rx="4" fill="#92400e"/>
    <text x="${g.x}" y="${g.y + 32}" text-anchor="middle" class="start-label">Start · ${fmtNum(j.start, 1)} ${u}</text>
    ${nodes}
    <g class="balloon-pos"><g transform="translate(0 -50) scale(1.05)">${balloonSvg('main')}</g></g>
  </svg>` };
}

function renderJourney() {
  const el = $('#journey');
  const j = journey();
  const u = units().weight;
  if (!j.ready) {
    $('#journey-summary').textContent = '';
    el.innerHTML = `<div class="setup-hint">${icon('target', 20)}<div>${j.same
      ? 'Your starting weight and goal weight are the same. Set a new goal in My Plan to start a journey.'
      : `Set your ${j.missing.join(' and ')} in My Plan, and a hot air balloon will float up a path toward your goal, with a reward at every level.`}
      <button class="link-btn" data-goto="plan">Open My Plan</button></div></div>`;
    return bindGoto(el);
  }
  const n = j.levels.length;
  $('#journey-summary').textContent = `Level ${j.reachedCount} of ${n}`;
  const { svg, place } = journeySvg(j);
  const stepVal = Math.round(j.step * 100) / 100;
  const quick = (u === 'kg' ? [0.5, 1, 2] : [1, 2.5, 5]);
  const status = (l) => l.claimedOn
    ? `<span class="claimed-chip" title="Claimed ${fmtShort(l.claimedOn)}">${icon('check', 13)} Claimed</span>`
    : l.reachedOn ? `<button type="button" class="btn primary sm" data-claim="${l.level}">Claim</button>`
      : `<span class="locked-chip">${icon('lock', 13)}</span>`;
  el.innerHTML = `<div class="journey-layout">
    <div class="journey-sky" id="journey-sky">${svg}</div>
    <div class="journey-side">
      <div class="journey-top">
        <div class="journey-level">Level <b>${j.reachedCount}</b><span> of ${n}</span></div>
        <span class="mode-badge ${j.dir < 0 ? 'cut' : 'bulk'}">${j.dir < 0 ? 'Cutting' : 'Bulking'} ${fmtNum(j.start, 1)} → ${fmtNum(j.goal, 1)} ${u}</span>
      </div>
      <div class="journey-bar"><span data-w="${(j.progress * 100).toFixed(1)}%"></span></div>
      <p class="journey-next">${j.done
        ? `<b>You reached your goal!</b> Every reward on the path is yours. Enjoy the big one. 🎉`
        : `Next stop: <b>${fmtNum(j.next.weight, 1)} ${u}</b>, ${fmtNum(round1(j.toNext), 1)} ${u} to go.<br>Reward waiting: <b>${esc(j.next.reward)}</b>`}</p>
      ${j.toClaim.length ? `<div class="claim-callout">🎁 You have <b>${j.toClaim.length}</b> reward${j.toClaim.length > 1 ? 's' : ''} ready to claim. You earned ${j.toClaim.length > 1 ? 'them' : 'it'}!</div>` : ''}
      <div class="journey-step">
        <span class="field-label">Level up every</span>
        <div class="segmented">${quick.map((q) => `<button type="button" data-step-quick="${q}" class="${Math.abs(q - stepVal) < 1e-9 ? 'active' : ''}">${q} ${u}</button>`).join('')}</div>
        <label class="inline-num"><input type="number" id="journey-step" min="0.1" step="any" value="${stepVal}" aria-label="Weight per level"/> ${u}</label>
      </div>
      ${j.capped ? `<p class="muted small">That would be more than ${MAX_LEVELS} levels, so each level is ${fmtNum(stepVal, 2)} ${u} for now.</p>` : ''}
      <h3 class="reward-head">Your rewards <span class="muted small">Click a reward to change it</span></h3>
      <div class="reward-list">
        ${j.levels.map((l) => `<div class="reward-row ${l.claimedOn ? 'claimed' : l.reachedOn ? 'reached' : 'locked'}${selectedLevel === l.level ? ' selected' : ''}" data-row="${l.level}">
          <span class="reward-num">${l.final ? '★' : l.level}</span>
          <div class="grow">
            <div class="reward-weight">${fmtNum(l.weight, 1)} ${u}${l.final ? ' · goal' : ''}${l.reachedOn ? ` <span class="muted">· reached ${fmtShort(l.reachedOn)}</span>` : ''}</div>
            <input type="text" class="reward-input" data-reward="${l.level}" value="${esc(l.reward)}" maxlength="60" aria-label="Reward for level ${l.level}"/>
          </div>
          ${status(l)}
        </div>`).join('')}
      </div>
      <button type="button" class="link-btn small" data-restart>Start a new journey from my current weight</button>
    </div>
  </div>`;
  $$('[data-w]', el).forEach((b) => (b.style.width = b.dataset.w));

  // Float the balloon from where it was last drawn (the launch pad on first view) up to where you are now.
  const sky = $('#journey-sky');
  const balloon = $('.balloon-pos', el);
  const { pts } = journeyPoints(n);
  // Hover a little toward the outside of the sky so the balloon doesn't cover the reward labels.
  const drift = (p) => ({ x: Math.min(SKY_W - 42, Math.max(42, p.x + (p.x - SKY_W / 2) * 0.7)), y: p.y });
  const to = drift(place.pos);
  const from = lastBalloon && lastBalloon.n === n ? lastBalloon : drift(pts[0]);
  const moved = !lastBalloon || lastBalloon.n !== n || Math.abs(lastBalloon.x - to.x) + Math.abs(lastBalloon.y - to.y) > 0.5;
  balloon.style.transform = `translate(${from.x}px, ${from.y}px)`;
  requestAnimationFrame(() => requestAnimationFrame(() => { balloon.style.transform = `translate(${to.x}px, ${to.y}px)`; }));
  if (moved) {
    const scale = sky.clientWidth / SKY_W;
    sky.scrollTop = Math.max(0, from.y * scale - sky.clientHeight * 0.55);
    setTimeout(() => sky.scrollTo({ top: Math.max(0, to.y * scale - sky.clientHeight * 0.55), behavior: 'smooth' }), 250);
  } else if (renderJourney.scroll != null) sky.scrollTop = renderJourney.scroll;
  sky.addEventListener('scroll', () => (renderJourney.scroll = sky.scrollTop));
  lastBalloon = { x: to.x, y: to.y, n };
}

function renderDashJourney() {
  const el = $('#dash-journey');
  const j = journey();
  const u = units().weight;
  if (!j.ready) {
    el.innerHTML = `<p class="muted">Set a goal weight in <button class="link-btn" data-goto="plan">My Plan</button> to start your balloon journey, with a reward at every level.</p>`;
    return bindGoto(el);
  }
  const n = j.levels.length;
  el.innerHTML = `<div class="dash-journey">
      <svg viewBox="-46 -58 92 104" class="mini-balloon" aria-hidden="true">${balloonSvg('dash')}</svg>
      <div class="grow">
        <div class="dj-level">Level <b>${j.reachedCount}</b> of ${n}</div>
        <div class="journey-bar"><span data-w="${(j.progress * 100).toFixed(1)}%"></span></div>
        <div class="muted small">${j.done ? 'Goal reached! 🎉' : `Next: ${fmtNum(j.next.weight, 1)} ${u} (${fmtNum(round1(j.toNext), 1)} ${u} to go) · ${esc(j.next.reward)}`}</div>
      </div>
    </div>
    ${j.toClaim.length ? `<button class="btn primary sm claim-dash" data-goto="progress">🎁 Claim ${j.toClaim.length} reward${j.toClaim.length > 1 ? 's' : ''}</button>` : ''}`;
  $$('[data-w]', el).forEach((b) => (b.style.width = b.dataset.w));
  bindGoto(el);
}

// A little burst of confetti from an element.
function confetti(fromEl) {
  const r = fromEl.getBoundingClientRect();
  const colors = ['#fbbf24', '#34d399', '#60a5fa', '#f472b6', '#a78bfa', '#ef4444'];
  for (let i = 0; i < 36; i++) {
    const c = document.createElement('span');
    c.className = 'confetti';
    c.style.left = `${r.left + r.width / 2}px`;
    c.style.top = `${r.top + r.height / 2}px`;
    c.style.background = colors[i % colors.length];
    const a = (Math.PI * 2 * i) / 36, d = 60 + Math.random() * 90;
    c.style.setProperty('--dx', `${Math.cos(a) * d}px`);
    c.style.setProperty('--dy', `${Math.sin(a) * d - 40}px`);
    c.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 1300);
  }
}

function selectJourneyLevel(level) {
  selectedLevel = level;
  $$('#journey .reward-row').forEach((r) => r.classList.toggle('selected', +r.dataset.row === level));
  $$('#journey .node').forEach((n) => n.classList.toggle('selected', +n.dataset.level === level));
  const row = $(`#journey .reward-row[data-row="${level}"]`);
  row?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  $('.reward-input', row)?.focus();
}

function wireJourney() {
  const root = $('#journey');
  root.addEventListener('click', async (e) => {
    const node = e.target.closest('.node');
    if (node) return selectJourneyLevel(+node.dataset.level);
    const q = e.target.closest('[data-step-quick]')?.dataset.stepQuick;
    if (q) { state.profile.journey.step = +q; await save(); return; }
    const claim = e.target.closest('[data-claim]');
    if (claim) {
      const level = +claim.dataset.claim;
      const l = journey().levels.find((x) => x.level === level);
      confetti(claim);
      state.profile.journey.claimed[level] = todayISO();
      await save();
      toast(`Enjoy it: ${l.reward}. You earned it! 🎉`, 'trophy', {
        label: 'Undo', run: async () => { delete state.profile.journey.claimed[level]; await save(); },
      });
      return;
    }
    if (e.target.closest('[data-restart]')) {
      const cur = I.currentWeight();
      if (cur == null) return toast('Log a weigh-in first', 'x');
      const before = { start: state.profile.startWeight, claimed: { ...state.profile.journey.claimed } };
      state.profile.startWeight = cur;
      state.profile.journey.claimed = {};
      lastBalloon = null;
      await save();
      toast(`New journey started from ${fmtNum(cur, 1)} ${units().weight}`, 'check', {
        label: 'Undo', run: async () => { state.profile.startWeight = before.start; state.profile.journey.claimed = before.claimed; lastBalloon = null; await save(); },
      });
    }
  });
  root.addEventListener('change', async (e) => {
    if (e.target.id === 'journey-step') {
      const v = num(e.target.value);
      state.profile.journey.step = v && v > 0 ? v : null;
      lastBalloon = null;
      await save();
      return;
    }
    const level = e.target.dataset.reward;
    if (level) {
      const n = journey().levels.length;
      const v = e.target.value.trim();
      if (!v || v === defaultReward(+level, n)) delete state.profile.journey.rewards[level];
      else state.profile.journey.rewards[level] = v;
      await save();
      toast('Reward saved');
    }
  });
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.reward-input, #journey-step')) e.target.blur(); });
}

/* ================= Events ================= */
function wireEvents() {
  $$('.nav-btn').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  bindGoto(document);
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(renderCurrent, 60); });

  $('#theme-toggle').addEventListener('click', async () => {
    state.profile.theme = state.profile.theme === 'light' ? 'dark' : 'light';
    await save();
  });

  wireJourney();
  wireCheckIn();

  // ----- My Plan
  $('#plan-form').addEventListener('submit', async (e) => { e.preventDefault(); await savePlanForm(); });
  $('#view-plan').addEventListener('click', async (e) => {
    const m = e.target.closest('[data-plan-mode]')?.dataset.planMode;
    if (m) { planMode = m === M.goalMode() ? null : m; return renderPlan(); }
    const name = e.target.closest('[data-log-food]')?.dataset.logFood;
    if (name) return logFoodByName(name);
    const use = e.target.closest('[data-use-plan]')?.dataset.usePlan;
    if (use) {
      const [cal, pro] = use.split(':').map(Number);
      state.profile.calorieTarget = cal;
      state.profile.proteinTarget = pro;
      await commit(`Daily targets set: ${kcal(cal)} kcal, ${pro}g protein`);
    }
  });

  // ----- Weight
  $('#weight-date').addEventListener('change', updateWeightHint);
  $('#weight-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const date = $('#weight-date').value;
    const value = num($('#weight-value').value);
    if (!date || !value) return;
    const existing = state.weights.find((w) => w.date === date);
    if (existing) existing.value = value;
    else state.weights.push({ id: uid(), date, value });
    if (state.profile.startWeight == null) state.profile.startWeight = I.sortedWeights()[0].value;
    $('#weight-value').value = '';
    await commit(existing ? 'Weigh-in updated' : 'Weigh-in logged');
  });
  $('#weight-range').addEventListener('click', (e) => {
    if (e.target.dataset.range == null) return;
    weightRange = +e.target.dataset.range;
    renderWeight();
  });
  $('#weight-rows').addEventListener('click', async (e) => {
    const id = e.target.closest('[data-del-weight]')?.dataset.delWeight;
    if (id) await removeWithUndo('weights', id, 'Weigh-in');
  });

  // ----- Workouts
  setupExerciseSearch();
  $('#activity-rows').addEventListener('input', (e) => {
    const field = e.target.dataset.field;
    const row = e.target.closest('[data-act]');
    if (!field || !row) return;
    const a = activities.find((x) => x.key === row.dataset.act);
    a[field] = num(e.target.value);
    updateBurns();
  });
  $('#activity-rows').addEventListener('click', (e) => {
    const key = e.target.closest('[data-remove]')?.dataset.remove;
    if (!key) return;
    activities = activities.filter((a) => a.key !== key);
    renderActivityRows();
  });
  $('#wo-date').addEventListener('change', updateBurns);
  $('#workout-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activities.length) { toast('Add at least one exercise', 'x'); $('#ex-search').focus(); return; }
    const exercises = currentExercises();
    const kinds = new Set(exercises.map((x) => (x.kind === 'strength' ? 'strength' : 'cardio')));
    const type = kinds.size > 1 ? 'mixed' : [...kinds][0];
    const prsBefore = I.personalRecords();
    const title = $('#wo-title').value.trim()
      || (exercises.length === 1 ? exercises[0].name : type === 'strength' ? 'Strength workout' : type === 'cardio' ? 'Cardio' : 'Workout');
    const calories = sum(exercises.map((x) => x.calories));
    const entry = {
      date: $('#wo-date').value || todayISO(), type, title,
      duration: num($('#wo-duration').value), exercises, calories, notes: $('#wo-notes').value.trim(),
    };
    if (editingWorkoutId) {
      const w = state.workouts.find((x) => x.id === editingWorkoutId);
      if (!w) { resetWorkoutForm(); return; }
      const before = structuredClone(w);
      // Replace the whole entry (old-style distance/calories fields included) with the edited one.
      for (const k of Object.keys(w)) if (k !== 'id') delete w[k];
      Object.assign(w, entry);
      resetWorkoutForm();
      await save();
      const moved = entry.date !== before.date ? ` and moved it to ${relativeDay(entry.date).toLowerCase()}` : '';
      toast(`Updated ${entry.title}${moved}`, 'check', {
        label: 'Undo',
        run: async () => {
          const cur = state.workouts.find((x) => x.id === before.id);
          if (cur) { for (const k of Object.keys(cur)) delete cur[k]; Object.assign(cur, before); }
          await save();
          toast('Change undone');
        },
      });
      return;
    }
    state.workouts.push({ id: uid(), ...entry });
    const newPRs = exercises.filter((ex) => ex.weight != null
      && prsBefore.some((r) => r.name.toLowerCase() === ex.name.toLowerCase())
      && !prsBefore.some((r) => r.name.toLowerCase() === ex.name.toLowerCase() && r.weight >= ex.weight));
    resetWorkoutForm();
    await commit(newPRs.length ? `New PR: ${newPRs.map((x) => x.name).join(', ')}! (${kcal(calories)} kcal burned)` : `Workout saved: about ${kcal(calories)} kcal burned`);
  });
  $('#workout-list').addEventListener('click', async (e) => {
    const t = e.target.closest('[data-del-workout],[data-repeat-workout],[data-edit-workout]');
    if (!t) return;
    if (t.dataset.repeatWorkout) return repeatWorkout(t.dataset.repeatWorkout);
    if (t.dataset.editWorkout) return repeatWorkout(t.dataset.editWorkout, true);
    if (t.dataset.delWorkout === editingWorkoutId) resetWorkoutForm();
    await removeWithUndo('workouts', t.dataset.delWorkout, 'Workout');
  });

  // ----- Routines
  $('#routine-list').addEventListener('click', async (e) => {
    const start = e.target.closest('[data-start-routine]')?.dataset.startRoutine;
    if (start) return startRoutine(start);
    const del = e.target.closest('[data-del-routine]')?.dataset.delRoutine;
    if (del) {
      if (del === activeRoutineId) activeRoutineId = null;
      await removeWithUndo('routines', del, 'Routine');
    }
  });
  $('#form-context').addEventListener('click', async (e) => {
    if (e.target.closest('[data-clear-form]')) return resetWorkoutForm();
    if (e.target.closest('[data-update-routine]') && activeRoutineId) await saveRoutine(null, activeRoutineId);
  });
  $('#save-routine-btn').addEventListener('click', () => {
    if (!activities.length) { toast('Add at least one exercise first', 'x'); $('#ex-search').focus(); return; }
    $('#save-routine-btn').hidden = true;
    $('#routine-name-row').hidden = false;
    const r = state.routines.find((x) => x.id === activeRoutineId);
    $('#routine-name').value = r?.name || $('#wo-title').value.trim();
    $('#routine-name').focus();
    $('#routine-name').select();
  });
  const closeRoutineName = () => { $('#routine-name-row').hidden = true; $('#save-routine-btn').hidden = false; };
  const submitRoutineName = async () => {
    const name = $('#routine-name').value.trim();
    if (!name) { toast('Give the routine a name', 'x'); return; }
    if (await saveRoutine(name)) closeRoutineName();
  };
  $('#routine-name-save').addEventListener('click', submitRoutineName);
  $('#routine-name-cancel').addEventListener('click', closeRoutineName);
  $('#routine-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitRoutineName(); }
    if (e.key === 'Escape') closeRoutineName();
  });

  // ----- Nutrition
  setupFoodSearch();
  $('#food-picked').addEventListener('input', (e) => { if (e.target.id === 'fp-servings') updatePickedMacros(); });
  $('#food-picked').addEventListener('click', (e) => {
    if (e.target.closest('[data-fp-cancel]')) { pickedFood = null; renderPickedFood(); return; }
    if (e.target.closest('[data-fp-manual]')) { switchToManualEdit(); return; }
    if (e.target.closest('[data-fp-add]')) { addPickedFood(); return; }
    const step = e.target.closest('[data-step]')?.dataset.step;
    if (step) {
      const inp = $('#fp-servings');
      inp.value = Math.max(0.25, (num(inp.value) || 0) + +step);
      updatePickedMacros();
    }
  });
  $('#food-picked').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addPickedFood(); } });
  $('#day-prev').addEventListener('click', () => { nutDate = addDays(nutDate, -1); renderNutrition(); });
  $('#day-next').addEventListener('click', () => { if (nutDate < todayISO()) { nutDate = addDays(nutDate, 1); renderNutrition(); } });
  $('#nut-date').addEventListener('change', (e) => { if (e.target.value) { nutDate = e.target.value; renderNutrition(); } });
  $('#quick-foods').addEventListener('click', async (e) => {
    const id = e.target.closest('[data-food]')?.dataset.food;
    const f = state.meals.find((m) => m.id === id);
    if (!f) return;
    const { id: _old, date: _d, ...rest } = f;
    state.meals.push({ ...rest, id: uid(), date: nutDate });
    await commit(`Added ${f.name}`);
  });
  $('#meal-list').addEventListener('click', async (e) => {
    const editId = e.target.closest('[data-edit-meal]')?.dataset.editMeal;
    if (editId) return startEditMeal(editId);
    const id = e.target.closest('[data-del-meal]')?.dataset.delMeal;
    if (!id) return;
    if (pickedFood?.editingId === id) { pickedFood = null; renderPickedFood(); }
    await removeWithUndo('meals', id, 'Food');
  });
  $('#copy-prev').addEventListener('click', async () => {
    const prev = state.meals.filter((m) => m.date === addDays(nutDate, -1));
    if (!prev.length) return;
    const added = prev.map(({ id, date, ...rest }) => ({ ...rest, id: uid(), date: nutDate }));
    state.meals.push(...added);
    await save();
    toast(`Copied ${added.length} food${added.length === 1 ? '' : 's'} (${kcal(sum(added.map((m) => m.calories)))} kcal)`, 'check', {
      label: 'Undo',
      run: async () => { const ids = new Set(added.map((m) => m.id)); state.meals = state.meals.filter((m) => !ids.has(m.id)); await save(); },
    });
  });
  $('#cal-chart').addEventListener('click', () => {
    const c = $('#cal-chart');
    if (c._chart && c._chart.hover >= 0) { nutDate = c._days[c._chart.hover]; renderNutrition(); }
  });

  // ----- Progress
  $('#body-metrics').addEventListener('click', async (e) => {
    const v = e.target.closest('[data-use-cal]')?.dataset.useCal;
    if (!v) return;
    state.profile.calorieTarget = +v;
    await commit(`Calorie target set to ${kcal(+v)} kcal`);
  });

  // ----- Settings
  $('#set-goal').addEventListener('input', updateSettingHints);
  $('#set-units').addEventListener('change', async (e) => {
    // keep a height you typed before switching, but don't overwrite the stored value with a rounded one
    const h = readHeightCm();
    if (h && Math.abs(h - (state.profile.heightCm || 0)) > 1.3) state.profile.heightCm = h;
    convertUnits(e.target.value);
    fillSettings();
    await commit(`Switched to ${e.target.value === 'kg' ? 'metric' : 'imperial'} units`);
  });
  $('#settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const p = state.profile;
    p.name = $('#set-name').value.trim();
    p.startWeight = num($('#set-start').value);
    p.goalWeight = num($('#set-goal').value);
    p.weeklyWorkoutGoal = Math.max(1, num($('#set-weekly').value) || 3);
    p.calorieTarget = num($('#set-cal').value);
    p.proteinTarget = num($('#set-pro').value);
    p.heightCm = readHeightCm();
    p.age = num($('#set-age').value);
    p.sex = $('#set-sex').value || null;
    p.activity = $('#set-activity').value;
    p.pace = $('#set-pace').value;
    await commit('Settings saved');
    updateSettingHints();
  });
  ['#rem-weigh-on', '#rem-weigh-time', '#rem-food-on', '#rem-food-time', '#rem-checkin-on', '#rem-checkin-time'].forEach((id) => $(id).addEventListener('change', saveReminders));
  $('#login-on').addEventListener('change', async (e) => {
    const res = await window.api.setLoginItem(e.target.checked);
    e.target.checked = res.on;
    toast(res.on ? 'Gym Buddy will open when you log in' : 'Gym Buddy won’t open at login', 'check');
  });
  $('#rem-test').addEventListener('click', async () => {
    const ok = await window.api.testReminder();
    toast(ok ? 'Test notification sent. If you don’t see it, allow notifications for Gym Buddy in System Settings → Notifications.' : 'Notifications aren’t supported on this system', ok ? 'check' : 'x');
  });
  window.api.onGoto?.((view) => showView(view));
  $('#export-btn').addEventListener('click', async () => {
    if (await window.api.exportData(state)) toast('Data exported', 'download');
  });
  $('#import-btn').addEventListener('click', async () => {
    const data = await window.api.importData();
    if (data) await restoreData(data, 'this file');
  });
  $('#backup-on').addEventListener('change', async (e) => {
    await fillBackups(await window.api.setBackup(e.target.checked));
    toast(e.target.checked ? 'Daily backups turned on' : 'Daily backups turned off', 'check');
  });
  $('#backup-now').addEventListener('click', async () => {
    const res = await window.api.backupNow();
    await fillBackups(res);
    toast(res.ok ? 'Backed up' : 'Backup failed. See the message in Settings.', res.ok ? 'check' : 'x');
  });
  $('#backup-choose').addEventListener('click', async () => {
    const st = await window.api.chooseBackupFolder();
    if (st) { await fillBackups(st); toast('Backup folder changed', 'check'); }
  });
  $('#backup-reset').addEventListener('click', async () => { await fillBackups(await window.api.resetBackupFolder()); toast('Using the default backup folder', 'check'); });
  $('#backup-show').addEventListener('click', () => window.api.showBackups());
  $('#backup-restore').addEventListener('click', async () => {
    const file = $('#backup-list').value;
    if (!file) return;
    const data = await window.api.readBackup(file);
    await restoreData(data, `the backup from ${$('#backup-list').selectedOptions[0].textContent.replace(/ \(.*\)$/, '')}`);
  });
}

/* ================= New day ================= */
// The app keeps running overnight (in the Dock), so "today" must move forward on
// its own. Anything that was showing the old today switches to the new one; a
// past day you picked on purpose stays as it is.
let appToday = todayISO();

function checkNewDay() {
  const today = todayISO();
  if (today === appToday) return;
  const was = appToday;
  appToday = today;
  if (nutDate === was) nutDate = today;
  if ($('#weight-date').value === was) $('#weight-date').value = today;
  if (!editingWorkoutId && $('#wo-date').value === was) $('#wo-date').value = today;
  renderAll();
}

function watchForNewDay() {
  setInterval(checkNewDay, 30 * 1000);
  window.addEventListener('focus', checkNewDay);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNewDay(); });
}

/* ================= Start ================= */
async function init() {
  await load();
  renderIcons();
  $('#weight-date').value = todayISO();
  wireEvents();
  resetWorkoutForm();
  knownLevels = new Set(reachedLevels());
  onChange(syncKnownLevels);
  onChange(renderAll);
  renderAll();
  watchForNewDay();
}

init();
