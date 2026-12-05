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

const earnedIds = () => new Set(I.achievements().filter((a) => a.earned).map((a) => a.id));

// Save, re-render, and celebrate any newly unlocked achievements.
async function commit(msg) {
  const before = earnedIds();
  await save();
  const fresh = I.achievements().filter((a) => a.earned && !before.has(a.id));
  if (fresh.length) toast(`Achievement unlocked: ${fresh.map((a) => a.title).join(', ')}`, 'trophy');
  else if (msg) toast(msg);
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
      color: p.calorieTarget && today.calories > p.calorieTarget ? 'var(--danger)' : 'var(--accent)',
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
    ${bal.net != null && bal.logged ? `<span>Net today: <b class="${bal.net < 0 ? 'good' : 'bad'}">${signed(Math.round(bal.net), 0)}</b> kcal</span>` : ''}`;

  // Recent workouts
  const recent = I.sortedWorkouts().slice(0, 5);
  $('#recent-workouts').innerHTML = recent.length
    ? recent.map((w) => `<li>${typeIcon(w.type)}
        <div class="grow"><div class="title">${esc(w.title)}</div>
        <div class="muted small">${relativeDay(w.date)}${w.duration ? ` · ${w.duration} min` : ''}</div></div>
        <span class="burn-badge">${icon('flame', 13)} ${kcal(M.workoutCalories(w))} kcal</span></li>`).join('')
    : '<li class="muted">No workouts yet. Hit “+ Workout” to log one.</li>';

  const ach = I.achievements();
  const earned = ach.filter((a) => a.earned);
  $('#ach-count').textContent = `${earned.length}/${ach.length} unlocked`;
  $('#dash-achievements').innerHTML = [...earned.slice(-4), ...ach.filter((a) => !a.earned)].slice(0, 6).map(achCard).join('');
}

function achCard(a) {
  return `<div class="ach ${a.earned ? 'earned' : ''}" title="${esc(a.desc)}">
    <span class="ach-badge">${icon(a.earned ? 'trophy' : 'lock', 17)}</span>
    <div><div class="ach-title">${esc(a.title)}</div><div class="ach-desc">${esc(a.desc)}</div></div>
  </div>`;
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
function macroBar(el, { label, value, target, unit, cls = '' }) {
  const over = target && value > target;
  const pct = target ? Math.min(1, value / target) : 0;
  let right = `${fmtNum(value)}${unit}`;
  if (target) right += ` / ${fmtNum(target)}${unit} · ${over ? `${fmtNum(value - target)}${unit} over` : `${fmtNum(target - value)}${unit} left`}`;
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
  macroBar($('#macro-cal'), { label: 'Calories', value: totals.calories, target: p.calorieTarget, unit: ' kcal' });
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
      avg && p.calorieTarget ? (avg.calories <= p.calorieTarget ? `<span class="good">${kcal(p.calorieTarget - avg.calories)} under target</span>` : `<span class="bad">${kcal(avg.calories - p.calorieTarget)} over target</span>`) : ''),
    mini('Avg protein / day', avg ? `${fmtNum(avg.protein)} <small>g</small>` : '–', p.proteinTarget ? `Target ${p.proteinTarget}g` : ''),
    mini('Logging streak', `${ms} <small>day${ms === 1 ? '' : 's'}</small>`, `${avg ? avg.days : 0} of the last 7 days logged`),
  ].join('');

  const hist = I.nutritionHistory(14);
  barChart($('#cal-chart'), {
    empty: 'Log meals to see your calorie history',
    bars: hist.map((d) => ({
      v: d.calories,
      label: fmtDate(d.date, { weekday: 'narrow' }) + ' ' + parseISO(d.date).getDate(),
      color: p.calorieTarget && d.calories > p.calorieTarget ? '--danger' : d.date === nutDate ? '--accent-2' : '--accent',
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

  const ach = I.achievements();
  const earned = ach.filter((a) => a.earned).length;
  $('#ach-summary').textContent = `${earned} of ${ach.length} unlocked`;
  $('#ach-grid').innerHTML = [...ach.filter((a) => a.earned), ...ach.filter((a) => !a.earned)].map(achCard).join('');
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
    ${!b.logged ? '<p class="muted small">No food logged today yet, so this only counts what you’ve burned.</p>' : ''}
    ${trend ? `<p class="balance-note">Over ${trend.days} logged day${trend.days === 1 ? '' : 's'} this week you averaged a <b>${kcal(Math.abs(trend.avgNet))} kcal ${trend.avgNet < 0 ? 'deficit' : 'surplus'}</b>, which predicts <b>${signed(trend.perWeek)} ${u}/week</b>.
      ${rate != null ? `Your scale trend is <b>${signed(rate)} ${u}/week</b>.` : ''} If these don't match, your logging or calorie estimates may be off.</p>` : ''}`;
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
}

async function fillReminders() {
  const r = state.profile.reminders;
  $('#rem-weigh-on').checked = r.weighIn.on;
  $('#rem-weigh-time').value = r.weighIn.time;
  $('#rem-food-on').checked = r.food.on;
  $('#rem-food-time').value = r.food.time;
  $('#rem-weigh-time').disabled = !r.weighIn.on;
  $('#rem-food-time').disabled = !r.food.on;
  const login = (await window.api.getLoginItem?.()) || { supported: false, on: false };
  $('#login-on').checked = login.on;
  $('#login-on').disabled = !login.supported;
  $('#login-hint').hidden = login.supported;
}

async function saveReminders() {
  const r = state.profile.reminders;
  r.weighIn = { on: $('#rem-weigh-on').checked, time: $('#rem-weigh-time').value || '08:00' };
  r.food = { on: $('#rem-food-on').checked, time: $('#rem-food-time').value || '20:00' };
  $('#rem-weigh-time').disabled = !r.weighIn.on;
  $('#rem-food-time').disabled = !r.food.on;
  await save();
  const t = (v) => new Date(`2000-01-01T${v}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const on = [r.weighIn.on && `weigh-in at ${t(r.weighIn.time)}`, r.food.on && `food at ${t(r.food.time)}`].filter(Boolean);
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
      <p class="muted small">${mode === 'cut' ? 'High protein helps you keep muscle while losing fat.' : mode === 'bulk' ? 'Lift hard and eat enough protein so the extra calories build muscle.' : 'Keep protein steady and adjust if your weight starts to drift.'} Calories burned in workouts you log are already counted.</p>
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
  ['#rem-weigh-on', '#rem-weigh-time', '#rem-food-on', '#rem-food-time'].forEach((id) => $(id).addEventListener('change', saveReminders));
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
    if (!data) return;
    if (!Array.isArray(data.weights) || !Array.isArray(data.workouts)) {
      alert("That file doesn't look like a Gym Buddy backup.");
      return;
    }
    if (!confirm('Replace all current data with this backup?')) return;
    replaceState(data);
    fillSettings();
    await commit('Data imported');
  });
}

/* ================= Start ================= */
async function init() {
  await load();
  renderIcons();
  $('#weight-date').value = todayISO();
  wireEvents();
  resetWorkoutForm();
  onChange(renderAll);
  renderAll();
}

init();
