// Exercise & activity database used for search and calorie-burn estimates.
//
// Calories are estimated with METs (metabolic equivalents) from the
// Compendium of Physical Activities:  kcal = MET × body weight (kg) × hours.
//
// kind:
//   'strength' – sets × reps. Time under work = reps × secPerRep, plus `rest` seconds
//                after each set at a light MET of 2.5 (you're still moving around).
//   'distance' – running/walking/cycling, estimated from distance (optional time).
//   'time'     – classes, sports, machines: estimated from minutes.
//
// These are estimates. Real burn depends on effort, fitness, and body composition.

const S = (name, met, opts = {}) => ({ name, kind: 'strength', met, secPerRep: 3, rest: 60, ...opts });
const T = (name, met, opts = {}) => ({ name, kind: 'time', met, ...opts });

export const EXERCISES = [
  // ---- Chest
  S('Bench Press', 5.0, { aliases: 'barbell bench flat chest', group: 'Chest' }),
  S('Incline Bench Press', 5.0, { aliases: 'incline barbell chest', group: 'Chest' }),
  S('Dumbbell Bench Press', 5.0, { aliases: 'db press chest', group: 'Chest' }),
  S('Incline Dumbbell Press', 5.0, { aliases: 'db incline chest', group: 'Chest' }),
  S('Dumbbell Fly', 3.5, { aliases: 'chest fly flye pec', group: 'Chest' }),
  S('Cable Crossover', 3.5, { aliases: 'cable fly chest', group: 'Chest' }),
  S('Chest Press Machine', 4.0, { aliases: 'machine chest', group: 'Chest' }),
  S('Push-ups', 5.0, { aliases: 'pushup press up bodyweight chest', group: 'Chest', bodyweight: true }),
  // ---- Back
  S('Pull-ups', 6.0, { aliases: 'pullup chin-ups chinup bodyweight back', group: 'Back', secPerRep: 3.5, bodyweight: true }),
  S('Lat Pulldown', 4.5, { aliases: 'pulldown lats back', group: 'Back' }),
  S('Barbell Row', 5.0, { aliases: 'bent over row back', group: 'Back' }),
  S('Dumbbell Row', 4.5, { aliases: 'one arm row db back', group: 'Back' }),
  S('Seated Cable Row', 4.5, { aliases: 'cable row back', group: 'Back' }),
  S('Deadlift', 6.0, { aliases: 'conventional sumo back legs', group: 'Back', secPerRep: 4 }),
  S('Face Pull', 3.5, { aliases: 'rear delt cable', group: 'Back' }),
  S('Shrugs', 3.5, { aliases: 'traps shrug', group: 'Back' }),
  // ---- Shoulders
  S('Overhead Press', 5.0, { aliases: 'ohp military press shoulder barbell', group: 'Shoulders' }),
  S('Dumbbell Shoulder Press', 4.5, { aliases: 'db overhead press shoulder', group: 'Shoulders' }),
  S('Lateral Raise', 3.5, { aliases: 'side raise delts shoulder', group: 'Shoulders', secPerRep: 2.5 }),
  S('Front Raise', 3.5, { aliases: 'shoulder delts', group: 'Shoulders', secPerRep: 2.5 }),
  S('Arnold Press', 4.5, { aliases: 'shoulder dumbbell', group: 'Shoulders' }),
  // ---- Arms
  S('Bicep Curl', 3.5, { aliases: 'biceps curls dumbbell barbell arms', group: 'Arms', secPerRep: 2.5 }),
  S('Hammer Curl', 3.5, { aliases: 'biceps arms', group: 'Arms', secPerRep: 2.5 }),
  S('Preacher Curl', 3.5, { aliases: 'biceps arms', group: 'Arms', secPerRep: 2.5 }),
  S('Tricep Pushdown', 3.5, { aliases: 'triceps cable rope arms', group: 'Arms', secPerRep: 2.5 }),
  S('Skull Crushers', 3.5, { aliases: 'triceps lying extension arms', group: 'Arms' }),
  S('Overhead Tricep Extension', 3.5, { aliases: 'triceps arms', group: 'Arms' }),
  S('Dips', 5.0, { aliases: 'triceps chest bodyweight parallel bar', group: 'Arms', bodyweight: true }),
  // ---- Legs
  S('Squat', 6.0, { aliases: 'back squat barbell legs quads', group: 'Legs', secPerRep: 3.5, rest: 90 }),
  S('Front Squat', 6.0, { aliases: 'barbell legs quads', group: 'Legs', secPerRep: 3.5, rest: 90 }),
  S('Goblet Squat', 5.5, { aliases: 'dumbbell kettlebell legs', group: 'Legs' }),
  S('Bodyweight Squat', 5.0, { aliases: 'air squat legs', group: 'Legs', secPerRep: 2, rest: 45, bodyweight: true }),
  S('Leg Press', 5.0, { aliases: 'machine legs quads', group: 'Legs' }),
  S('Lunges', 5.0, { aliases: 'walking lunge legs', group: 'Legs' }),
  S('Bulgarian Split Squat', 5.5, { aliases: 'split squat legs', group: 'Legs' }),
  S('Romanian Deadlift', 5.5, { aliases: 'rdl hamstrings stiff leg', group: 'Legs' }),
  S('Hip Thrust', 5.0, { aliases: 'glute bridge glutes', group: 'Legs' }),
  S('Leg Extension', 3.5, { aliases: 'quads machine', group: 'Legs', secPerRep: 2.5 }),
  S('Leg Curl', 3.5, { aliases: 'hamstring curl machine', group: 'Legs', secPerRep: 2.5 }),
  S('Calf Raise', 3.0, { aliases: 'calves', group: 'Legs', secPerRep: 2 }),
  S('Step-ups', 5.0, { aliases: 'box step legs', group: 'Legs' }),
  // ---- Full body / conditioning
  S('Kettlebell Swing', 9.8, { aliases: 'kb swings full body', group: 'Full body', secPerRep: 2, rest: 45 }),
  S('Clean and Press', 6.5, { aliases: 'power clean olympic full body', group: 'Full body', secPerRep: 4, rest: 90 }),
  S('Burpees', 8.0, { aliases: 'burpee full body', group: 'Full body', secPerRep: 4, rest: 45, bodyweight: true }),
  S('Jumping Jacks', 7.7, { aliases: 'jumping jack warm up', group: 'Full body', secPerRep: 1, rest: 30, bodyweight: true }),
  S('Mountain Climbers', 8.0, { aliases: 'mountain climber core', group: 'Core', secPerRep: 1, rest: 30, bodyweight: true }),
  S('Box Jumps', 8.0, { aliases: 'plyometric jump', group: 'Full body', secPerRep: 3, rest: 60, bodyweight: true }),
  S('Thrusters', 8.0, { aliases: 'squat press full body', group: 'Full body', secPerRep: 3, rest: 60 }),
  // ---- Core
  S('Sit-ups', 3.8, { aliases: 'situps abs core', group: 'Core', secPerRep: 2, rest: 45, bodyweight: true }),
  S('Crunches', 3.0, { aliases: 'crunch abs core', group: 'Core', secPerRep: 2, rest: 45, bodyweight: true }),
  S('Russian Twists', 3.8, { aliases: 'twist abs core obliques', group: 'Core', secPerRep: 1.5, rest: 45, bodyweight: true }),
  S('Hanging Leg Raises', 4.0, { aliases: 'leg raise abs core', group: 'Core', bodyweight: true }),
  S('Ab Wheel Rollout', 4.0, { aliases: 'ab roller abs core', group: 'Core', secPerRep: 3, bodyweight: true }),
  T('Plank', 3.8, { aliases: 'planks core abs hold', group: 'Core' }),

  // ---- Distance cardio
  { name: 'Running', kind: 'distance', kcalPerKgKm: 1.0, aliases: 'run jog jogging treadmill', group: 'Cardio' },
  { name: 'Walking', kind: 'distance', kcalPerKgKm: 0.55, aliases: 'walk treadmill steps', group: 'Cardio' },
  { name: 'Hiking', kind: 'distance', kcalPerKgKm: 0.8, aliases: 'hike trail', group: 'Cardio' },
  { name: 'Cycling', kind: 'distance', cycling: true, aliases: 'bike biking bicycle ride outdoor', group: 'Cardio' },

  // ---- Time-based cardio, classes and sports
  T('Stationary Bike', 6.8, { aliases: 'exercise bike indoor cycling cardio', group: 'Cardio' }),
  T('Spin Class', 8.5, { aliases: 'spinning peloton indoor cycling', group: 'Cardio' }),
  T('Elliptical', 5.0, { aliases: 'cross trainer cardio', group: 'Cardio' }),
  T('Rowing Machine', 7.0, { aliases: 'rower erg row cardio', group: 'Cardio' }),
  T('Stair Climber', 9.0, { aliases: 'stairmaster stairs step mill cardio', group: 'Cardio' }),
  T('Swimming', 7.0, { aliases: 'swim laps pool', group: 'Cardio' }),
  T('Jump Rope', 11.0, { aliases: 'skipping rope cardio', group: 'Cardio' }),
  T('HIIT', 8.0, { aliases: 'high intensity interval training tabata', group: 'Cardio' }),
  T('Circuit Training', 8.0, { aliases: 'circuit crossfit wod', group: 'Cardio' }),
  T('Weight Training (general)', 5.0, { aliases: 'lifting gym session weights', group: 'Full body' }),
  T('Yoga', 2.5, { aliases: 'vinyasa hatha stretch', group: 'Flexibility' }),
  T('Pilates', 3.0, { aliases: 'core class', group: 'Flexibility' }),
  T('Stretching', 2.3, { aliases: 'mobility flexibility cool down', group: 'Flexibility' }),
  T('Basketball', 6.5, { aliases: 'hoops pickup game sport', group: 'Sports' }),
  T('Soccer', 7.0, { aliases: 'football futbol sport', group: 'Sports' }),
  T('Tennis', 7.3, { aliases: 'singles sport racket', group: 'Sports' }),
  T('Pickleball', 4.1, { aliases: 'paddle sport', group: 'Sports' }),
  T('Volleyball', 4.0, { aliases: 'sport beach', group: 'Sports' }),
  T('Boxing (bag work)', 5.5, { aliases: 'punching bag kickboxing', group: 'Sports' }),
  T('Martial Arts', 7.7, { aliases: 'karate taekwondo bjj jiu jitsu judo mma', group: 'Sports' }),
  T('Rock Climbing', 8.0, { aliases: 'bouldering climbing', group: 'Sports' }),
  T('Dancing', 5.0, { aliases: 'zumba dance class', group: 'Sports' }),
  T('Golf (walking)', 4.8, { aliases: 'golf', group: 'Sports' }),
  T('Skiing', 7.0, { aliases: 'snowboarding downhill ski', group: 'Sports' }),
];

export const findExercise = (name) =>
  EXERCISES.find((e) => e.name.toLowerCase() === String(name || '').trim().toLowerCase());

// Used for exercises you type in that aren't in the database.
export const customStrength = (name) => S(name, 5.0, { custom: true });

/**
 * Estimate calories burned for one activity.
 * @param ex       activity row: { kind, sets, reps, distance, minutes, name }
 * @param kg       body weight in kg
 * @param metric   true if distance is in km, false if miles
 */
export function estimateBurn(ex, kg, metric = false) {
  const def = findExercise(ex.name) || (ex.kind === 'strength' || !ex.kind ? customStrength(ex.name) : null);
  const kind = ex.kind || def?.kind || 'strength';
  if (!kg) return 0;

  if (kind === 'strength') {
    const d = def || customStrength(ex.name);
    const sets = ex.sets || (ex.reps ? 1 : 0);
    const reps = ex.reps || 0;
    if (!sets || !reps) return 0;
    const workSec = sets * reps * d.secPerRep;
    const restSec = sets * d.rest;
    return (kg * (d.met * workSec + 2.5 * restSec)) / 3600;
  }

  if (kind === 'distance') {
    const km = (ex.distance || 0) * (metric ? 1 : 1.609344);
    if (!km) return 0;
    if (def?.cycling) {
      const hours = ex.minutes ? ex.minutes / 60 : km / 19.3; // assume ~12 mph if no time given
      const kmh = km / hours;
      const met = kmh < 16 ? 4.0 : kmh < 19.3 ? 6.8 : kmh < 22.5 ? 8.0 : kmh < 25.7 ? 10.0 : 12.0;
      return met * kg * hours;
    }
    return (def?.kcalPerKgKm ?? 1.0) * kg * km;
  }

  // time-based
  const met = def?.met ?? 5.0;
  return met * kg * ((ex.minutes || 0) / 60);
}
