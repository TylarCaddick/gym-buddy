// Gym Buddy – views and event handling.
import { $, $$, uid, round1, num, esc, todayISO, addDays, parseISO, fmtDate, fmtShort, relativeDay, fmtNum } from './utils.js';
import { state, load, save, onChange, replaceState, convertUnits, units, MEASUREMENT_FIELDS } from './store.js';
import * as I from './insights.js';
import { lineChart, barChart, ring } from './charts.js';
import { icon, renderIcons } from './icons.js';

let currentView = 'dashboard';
let workoutType = 'strength';
let nutDate = todayISO();
let weightRange = 90;

/* ================= Helpers ================= */
function toast(msg, ico = 'check') {
  const t = $('#toast');
  t.innerHTML = `${icon(ico, 16)}<span>${esc(msg)}</span>`;
  t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 2200);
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

const W = (v, digits = 1) => (v == null ? '–' : `${fmtNum(round1(v), digits)} <small>${units().weight}</small>`);
const signed = (v, digits = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtNum(Math.abs(v), digits)}`;
const typeIcon = (type) => `<span class="type-icon ${esc(type)}">${icon(type === 'cardio' ? 'flame' : type === 'other' ? 'target' : 'dumbbell', 17)}</span>`;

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
    nutrition: renderNutrition, progress: renderProgress, settings: () => {} })[currentView]();
}

/* ================= Dashboard ================= */
function renderDashboard() {
  const p = state.profile;
  const u = units().weight;
  const cur = I.currentWeight();
  const avg = I.avgWeightAround();
  const rate = I.weeklyRate();
  const proj = I.projection();

  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  $('#greeting').textContent = p.name ? `${hello}, ${p.name}` : hello;
  $('#today-label').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  $('#welcome').hidden = p.startWeight != null && p.goalWeight != null;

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

  $('#dash-stats').innerHTML = [
    stat({ label: 'Current weight', ico: 'scale', value: W(cur), sub: avg != null ? `7-day avg ${fmtNum(round1(avg), 1)} ${u}` : '' }),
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

  // Today rings
  const today = I.dayTotals(todayISO());
  const wk = I.workoutsThisWeek();
  $('#today-rings').innerHTML = [
    ring(p.calorieTarget ? today.calories / p.calorieTarget : 0, {
      color: p.calorieTarget && today.calories > p.calorieTarget ? 'var(--danger)' : 'var(--accent)',
      center: fmtNum(today.calories), sub: p.calorieTarget ? `/ ${fmtNum(p.calorieTarget)}` : 'kcal', label: 'Calories' }),
    ring(p.proteinTarget ? today.protein / p.proteinTarget : 0, {
      color: 'var(--line)', center: `${fmtNum(today.protein)}g`, sub: p.proteinTarget ? `/ ${p.proteinTarget}g` : 'protein', label: 'Protein' }),
    ring(wk / (p.weeklyWorkoutGoal || 3), {
      color: 'var(--info)', center: wk, sub: `/ ${p.weeklyWorkoutGoal}`, label: 'Workouts this week' }),
  ].join('');
  const streak = I.weekStreak();
  const mStreak = I.mealStreak();
  $('#today-foot').innerHTML = `
    <span>${icon('flame', 15)} <b>${streak}</b> week${streak === 1 ? '' : 's'} workout streak</span>
    <span>${icon('food', 15)} <b>${mStreak}</b> day${mStreak === 1 ? '' : 's'} food logged</span>`;

  // Recent workouts
  const recent = I.sortedWorkouts().slice(0, 5);
  $('#recent-workouts').innerHTML = recent.length
    ? recent.map((w) => `<li>${typeIcon(w.type)}
        <div class="grow"><div class="title">${esc(w.title)}</div>
        <div class="muted small">${[w.duration ? `${w.duration} min` : '', (w.exercises || []).length ? `${w.exercises.length} exercises` : '', w.distance ? `${round1(w.distance)} ${units().dist}` : ''].filter(Boolean).join(' · ') || '&nbsp;'}</div></div>
        <span class="muted small">${relativeDay(w.date)}</span></li>`).join('')
    : '<li class="muted">No workouts yet. Hit “+ Workout” to log one.</li>';

  // Achievements preview: earned first, then the next locked ones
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
    tip: (i) => `<b>${fmtDate(pts[i].date, { weekday: 'short', month: 'short', day: 'numeric' })}</b>
      ${fmtNum(round1(pts[i].value), 1)} ${u}<br><span class="muted">7-day avg ${fmtNum(round1(avg[i].value), 1)} ${u}</span>`,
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
function renderWorkouts() {
  const p = state.profile;
  $('#workout-sub').textContent = `${I.workoutsThisWeek()} of ${p.weeklyWorkoutGoal} this week · ${state.workouts.length} total`;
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
      ? `<ul>${w.exercises.map((ex) => `<li>${describeExercise(ex)}${isPR(w, ex) ? '<span class="pr-tag">PR</span>' : ''}</li>`).join('')}</ul>` : '';
    return `<div class="workout">
      <div class="workout-top">${typeIcon(w.type)}
        <div class="grow"><div class="workout-title">${esc(w.title)}</div><div class="workout-meta">${meta.join(' · ')}</div></div>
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

  const names = [...new Set(state.workouts.flatMap((w) => (w.exercises || []).map((e) => e.name.trim())).filter(Boolean))].sort();
  $('#exercise-names').innerHTML = names.map((n) => `<option value="${esc(n)}"></option>`).join('');
}

function describeExercise(ex) {
  const parts = [];
  if (ex.sets && ex.reps) parts.push(`${ex.sets}×${ex.reps}`);
  else if (ex.sets) parts.push(`${ex.sets} sets`);
  else if (ex.reps) parts.push(`${ex.reps} reps`);
  if (ex.weight != null) parts.push(`@ ${fmtNum(round1(ex.weight), 1)} ${units().weight}`);
  return `${esc(ex.name)}${parts.length ? ' — ' + parts.join(' ') : ''}`;
}

function addExerciseRow() {
  const block = document.createElement('div');
  block.className = 'exercise-block';
  block.innerHTML = `<div class="exercise-row">
      <input type="text" class="ex-name" list="exercise-names" placeholder="e.g. Bench Press" />
      <input type="number" class="ex-sets" min="0" step="1" placeholder="3" />
      <input type="number" class="ex-reps" min="0" step="1" placeholder="10" />
      <input type="number" class="ex-weight" min="0" step="0.5" placeholder="135" />
      <button type="button" class="icon-btn del" title="Remove">${icon('x', 15)}</button>
    </div><div class="last-time"></div>`;
  const nameInput = $('.ex-name', block);
  const showLast = () => {
    const last = I.lastTimeFor(nameInput.value);
    $('.last-time', block).textContent = last ? `Last time (${relativeDay(last.date)}): ${describeExercise(last).replace(/^.*? — /, '')}` : '';
    // Pre-fill sets/reps/weight from last time if they're empty
    if (last) {
      for (const [cls, key] of [['.ex-sets', 'sets'], ['.ex-reps', 'reps'], ['.ex-weight', 'weight']]) {
        const inp = $(cls, block);
        if (!inp.value && last[key] != null) inp.placeholder = round1(last[key]);
      }
    }
  };
  nameInput.addEventListener('change', showLast);
  nameInput.addEventListener('blur', showLast);
  $('.del', block).addEventListener('click', () => block.remove());
  $('#exercise-rows').appendChild(block);
  return block;
}

function setWorkoutType(type) {
  workoutType = type;
  $$('#wo-type button').forEach((b) => b.classList.toggle('active', b.dataset.type === type));
  $('#strength-fields').hidden = type !== 'strength';
  $('#cardio-fields').hidden = type !== 'cardio';
}

function resetWorkoutForm() {
  $('#workout-form').reset();
  $('#wo-date').value = todayISO();
  $('#exercise-rows').innerHTML = '';
  addExerciseRow();
  setWorkoutType(workoutType);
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

function renderNutrition() {
  const p = state.profile;
  $('#nut-date').value = nutDate;
  $('#day-next').disabled = nutDate >= todayISO();
  const rel = relativeDay(nutDate);
  $('#nut-day-title').textContent = ['Today', 'Yesterday'].includes(rel) ? rel : fmtDate(nutDate, { weekday: 'long', month: 'short', day: 'numeric' });

  const totals = I.dayTotals(nutDate);
  macroBar($('#macro-cal'), { label: 'Calories', value: totals.calories, target: p.calorieTarget, unit: ' kcal' });
  macroBar($('#macro-pro'), { label: 'Protein', value: totals.protein, target: p.proteinTarget, unit: 'g', cls: 'protein' });

  const meals = state.meals.filter((m) => m.date === nutDate);
  $('#meal-empty').hidden = meals.length > 0;
  $('#meal-list').innerHTML = meals.map((m) => `<li>
    <span class="name">${esc(m.name)}</span>
    <span class="vals">${fmtNum(m.calories)} kcal${m.protein != null ? ` · ${fmtNum(m.protein)}g protein` : ''}</span>
    <button class="icon-btn del" data-del-meal="${esc(m.id)}" title="Delete">${icon('x', 15)}</button>
  </li>`).join('');

  const foods = I.recentFoods();
  $('#quick-foods').innerHTML = foods.length
    ? `<span class="muted small chips-label">Quick add:</span>` + foods.map((f) =>
      `<button type="button" class="chip" data-food="${esc(f.id)}">${esc(f.name)}<small>${fmtNum(f.calories)}</small></button>`).join('')
    : '';
  $('#food-names').innerHTML = foods.map((f) => `<option value="${esc(f.name)}"></option>`).join('');

  const avg = I.avgCalories(7);
  const ms = I.mealStreak();
  const mini = (label, value, sub = '') => `<div class="mini-stat"><div class="label">${label}</div><div class="value">${value}</div>${sub ? `<div class="muted small">${sub}</div>` : ''}</div>`;
  $('#nut-averages').innerHTML = [
    mini('Avg calories / day', avg ? `${fmtNum(avg.calories)} <small>kcal</small>` : '–',
      avg && p.calorieTarget ? (avg.calories <= p.calorieTarget ? `<span class="good">${fmtNum(p.calorieTarget - avg.calories)} under target</span>` : `<span class="bad">${fmtNum(avg.calories - p.calorieTarget)} over target</span>`) : ''),
    mini('Avg protein / day', avg ? `${fmtNum(avg.protein)} <small>g</small>` : '–', p.proteinTarget ? `Target ${p.proteinTarget}g` : ''),
    mini('Days logged', `${avg ? avg.days : 0} <small>/ 7</small>`),
    mini('Logging streak', `${ms} <small>day${ms === 1 ? '' : 's'}</small>`),
  ].join('');

  const hist = I.nutritionHistory(14);
  barChart($('#cal-chart'), {
    empty: 'Log meals to see your calorie history',
    bars: hist.map((d) => ({
      v: d.calories,
      label: fmtDate(d.date, { weekday: 'narrow' }) + ' ' + parseISO(d.date).getDate(),
      color: p.calorieTarget && d.calories > p.calorieTarget ? '--danger' : d.date === nutDate ? '--accent-2' : '--accent',
    })),
    hLines: p.calorieTarget ? [{ v: p.calorieTarget, color: '--goal', label: `Target ${fmtNum(p.calorieTarget)}` }] : [],
    tip: (i) => `<b>${fmtDate(hist[i].date, { weekday: 'short', month: 'short', day: 'numeric' })}</b>${fmtNum(hist[i].calories)} kcal · ${fmtNum(hist[i].protein)}g protein<br><span class="muted">Click to open this day</span>`,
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
  const monthWorkouts = state.workouts.filter((w) => w.date >= monthStart).length;
  const cal = I.avgCalories(7);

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
    card('Workouts', `${state.workouts.length} <small>total</small>`, `${monthWorkouts} this month · ${I.weekStreak()}-week streak hitting your goal of ${p.weeklyWorkoutGoal}/week.`, 'dumbbell'),
    card('Avg calories (7 days)', cal ? `${fmtNum(cal.calories)} <small>kcal</small>` : '–',
      cal ? (p.calorieTarget ? `Target is ${fmtNum(p.calorieTarget)}. Logged ${cal.days} of the last 7 days.` : `Logged ${cal.days} of the last 7 days.`) : 'Log meals on the Nutrition page.', 'food', 'goal'),
  ].join('');

  renderMeasurements();

  const ach = I.achievements();
  const earned = ach.filter((a) => a.earned).length;
  $('#ach-summary').textContent = `${earned} of ${ach.length} unlocked`;
  $('#ach-grid').innerHTML = [...ach.filter((a) => a.earned), ...ach.filter((a) => !a.earned)].map(achCard).join('');
}

function renderMeasurements() {
  const len = units().len;
  if (!$('#measure-inputs').children.length || $('#measure-inputs').dataset.unit !== len) {
    $('#measure-inputs').dataset.unit = len;
    $('#measure-inputs').innerHTML = MEASUREMENT_FIELDS.map(([k, label]) =>
      `<label>${label} (${len}) <input type="number" step="0.1" min="0" data-m="${k}" /></label>`).join('');
  }
  if (!$('#m-date').value) $('#m-date').value = todayISO();

  const list = [...state.measurements].sort((a, b) => b.date.localeCompare(a.date));
  $('#measure-empty').hidden = list.length > 0;
  if (!list.length) { $('#measure-table').innerHTML = ''; return; }
  const used = MEASUREMENT_FIELDS.filter(([k]) => list.some((m) => m[k] != null));
  const head = `<thead><tr><th>Date</th>${used.map(([, l]) => `<th>${l}</th>`).join('')}<th></th></tr></thead>`;
  let change = '';
  if (list.length > 1) {
    const first = list[list.length - 1], last = list[0];
    change = `<tr><td><b>Change</b></td>${used.map(([k, , goodDir]) => {
      if (first[k] == null || last[k] == null) return '<td>–</td>';
      const d = round1(last[k] - first[k]);
      const tone = !d || !goodDir ? 'muted' : Math.sign(d) === goodDir ? 'down' : 'up'; // green = progress
      return `<td class="${tone}"><b>${signed(d)}</b></td>`;
    }).join('')}<td></td></tr>`;
  }
  const rows = list.map((m) => `<tr><td>${fmtShort(m.date)}</td>${used.map(([k]) => `<td>${m[k] == null ? '–' : fmtNum(round1(m[k]), 1)}</td>`).join('')}
    <td><button class="icon-btn del" data-del-measure="${esc(m.id)}" title="Delete">${icon('x', 15)}</button></td></tr>`).join('');
  $('#measure-table').innerHTML = `${head}<tbody>${change}${rows}</tbody>`;
}

/* ================= Settings ================= */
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
  updateProteinHint();
}

function updateProteinHint() {
  const goal = num($('#set-goal').value) ?? I.currentWeight();
  if (!goal) { $('#protein-hint').textContent = ''; return; }
  const lb = units().weight === 'kg' ? goal / 0.45359237 : goal;
  $('#protein-hint').textContent = `Common guideline: about ${Math.round(lb * 0.7)}–${Math.round(lb * 1)}g (0.7–1g per lb of goal weight).`;
}

/* ================= Events ================= */
function wireEvents() {
  $$('.nav-btn').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  $$('[data-goto]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.goto)));
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(renderCurrent, 60); });

  $('#theme-toggle').addEventListener('click', async () => {
    state.profile.theme = state.profile.theme === 'light' ? 'dark' : 'light';
    await save();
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
    if (!id || !confirm('Delete this weigh-in?')) return;
    state.weights = state.weights.filter((w) => w.id !== id);
    await commit('Deleted');
  });

  // ----- Workouts
  $('#wo-type').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (b) setWorkoutType(b.dataset.type);
  });
  $('#add-exercise').addEventListener('click', () => $('.ex-name', addExerciseRow()).focus());
  $('#workout-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const exercises = workoutType !== 'strength' ? [] : $$('.exercise-block').map((b) => ({
      name: $('.ex-name', b).value.trim(),
      sets: num($('.ex-sets', b).value),
      reps: num($('.ex-reps', b).value),
      weight: num($('.ex-weight', b).value),
    })).filter((ex) => ex.name);
    const prsBefore = I.personalRecords();
    const fallback = { strength: 'Strength workout', cardio: 'Cardio', other: 'Workout' }[workoutType];
    state.workouts.push({
      id: uid(),
      date: $('#wo-date').value || todayISO(),
      type: workoutType,
      title: $('#wo-title').value.trim() || fallback,
      duration: num($('#wo-duration').value),
      distance: workoutType === 'cardio' ? num($('#wo-distance').value) : null,
      exercises,
      notes: $('#wo-notes').value.trim(),
    });
    const newPRs = exercises.filter((ex) => ex.weight != null && !prsBefore.some((r) =>
      r.name.toLowerCase() === ex.name.toLowerCase() && r.weight >= ex.weight)
      && prsBefore.some((r) => r.name.toLowerCase() === ex.name.toLowerCase()));
    resetWorkoutForm();
    await commit(newPRs.length ? `New PR: ${newPRs.map((x) => x.name).join(', ')}!` : 'Workout saved');
  });
  $('#workout-list').addEventListener('click', async (e) => {
    const id = e.target.closest('[data-del-workout]')?.dataset.delWorkout;
    if (!id || !confirm('Delete this workout?')) return;
    state.workouts = state.workouts.filter((w) => w.id !== id);
    await commit('Deleted');
  });

  // ----- Nutrition
  $('#day-prev').addEventListener('click', () => { nutDate = addDays(nutDate, -1); renderNutrition(); });
  $('#day-next').addEventListener('click', () => { if (nutDate < todayISO()) { nutDate = addDays(nutDate, 1); renderNutrition(); } });
  $('#nut-date').addEventListener('change', (e) => { if (e.target.value) { nutDate = e.target.value; renderNutrition(); } });
  $('#meal-name').addEventListener('change', () => {
    const match = I.recentFoods(50).find((f) => f.name.toLowerCase() === $('#meal-name').value.trim().toLowerCase());
    if (match && !$('#meal-cal').value) {
      $('#meal-cal').value = match.calories ?? '';
      $('#meal-pro').value = match.protein ?? '';
    }
  });
  $('#meal-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#meal-name').value.trim();
    const calories = num($('#meal-cal').value);
    if (!name || calories == null) return;
    state.meals.push({ id: uid(), date: nutDate, name, calories, protein: num($('#meal-pro').value) });
    $('#meal-form').reset();
    $('#meal-name').focus();
    await commit('Added');
  });
  $('#quick-foods').addEventListener('click', async (e) => {
    const id = e.target.closest('[data-food]')?.dataset.food;
    const f = state.meals.find((m) => m.id === id);
    if (!f) return;
    state.meals.push({ id: uid(), date: nutDate, name: f.name, calories: f.calories, protein: f.protein });
    await commit(`Added ${f.name}`);
  });
  $('#meal-list').addEventListener('click', async (e) => {
    const id = e.target.closest('[data-del-meal]')?.dataset.delMeal;
    if (!id) return;
    state.meals = state.meals.filter((m) => m.id !== id);
    await commit('Removed');
  });
  $('#cal-chart').addEventListener('click', () => {
    const c = $('#cal-chart');
    if (c._chart && c._chart.hover >= 0) { nutDate = c._days[c._chart.hover]; renderNutrition(); }
  });

  // ----- Measurements
  $('#measure-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const entry = { id: uid(), date: $('#m-date').value || todayISO() };
    let any = false;
    $$('[data-m]').forEach((inp) => { entry[inp.dataset.m] = num(inp.value); if (entry[inp.dataset.m] != null) any = true; });
    if (!any) return toast('Enter at least one measurement', 'x');
    state.measurements = state.measurements.filter((m) => m.date !== entry.date);
    state.measurements.push(entry);
    $$('[data-m]').forEach((inp) => (inp.value = ''));
    await commit('Measurements saved');
  });
  $('#measure-table').addEventListener('click', async (e) => {
    const id = e.target.closest('[data-del-measure]')?.dataset.delMeasure;
    if (!id || !confirm('Delete these measurements?')) return;
    state.measurements = state.measurements.filter((m) => m.id !== id);
    await commit('Deleted');
  });

  // ----- Settings
  $('#set-goal').addEventListener('input', updateProteinHint);
  $('#set-units').addEventListener('change', async (e) => {
    convertUnits(e.target.value);
    fillSettings();
    $('#measure-inputs').innerHTML = '';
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
    await commit('Settings saved');
  });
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
