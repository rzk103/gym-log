/**
 * Default exercise library, pre-loaded on first launch.
 *
 * Each exercise:
 *   id        stable slug (used in saved sessions, never shown)
 *   name      display name
 *   group     muscle group (one of GROUPS)
 *   equip     'machine' | 'cable' | 'barbell' | 'dumbbell' | 'smith' | 'hexbar'
 *             -> decides the weight increment suggested by the progression advice
 *   perSide   true when you log plates per side ("2×30"); total = 2 × plates + bar
 *   bar       bar weight in kg (only used when perSide is true) – editable in the Library tab
 *   repMin / repMax   target rep range for double progression
 *   aliases   extra names (French, abbreviations…) to help the paste parser match
 *
 * Optional (absent on exercises saved before exercise types existed = the defaults):
 *   kind      'weight_reps' (default) | 'bodyweight_reps' | 'timed'  -> see KINDS
 *   eachSide  timed only: the time is per side (side plank)
 *   holdMin / holdMax   timed only: target hold in seconds (default 30–60)
 *   compound  true = heavy compound (longer default rest), false = isolation.
 *             Absent: decided by COMPOUND_IDS / the equipment (see restGroupOf)
 *   rest      seconds, overrides the default rest for this exercise (0 = no timer)
 *   catalogId catalog key in data/programs.json when the exercise was created from a program, else null
 */

export const GROUPS = ['Back', 'Biceps', 'Chest', 'Triceps', 'Delts', 'Legs', 'Abs/core', 'Mobility'];

/** Stretches and mobility drills: the 'Mobility' group. Left out of volume, 1RM, PRs, strength
 *  charts and hard sets, and never a "leg day" for the hard-run flag. */
export const isMobility = (ex) => ex?.group === 'Mobility';

/** Groups that get the weekly 8–12 hard-sets target. */
export const MAJOR_GROUPS = ['Back', 'Chest', 'Delts', 'Legs', 'Biceps', 'Triceps'];

export const EQUIPMENT = {
  machine: 'Machine',
  cable: 'Cable',
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  smith: 'Smith machine (plates per side)',
  hexbar: 'Hex bar (plates per side)',
  bodyweight: 'Bodyweight',
};

/** Exercise types. Saved sets per type:
 *   weight_reps      { w: kg, r } or { side: kg per side, r }
 *   bodyweight_reps  { w: added kg (0 = none, negative = assisted), r }
 *   timed            { t: seconds, w: added kg (0 = none) }
 */
export const KINDS = {
  weight_reps: 'Weight × reps',
  bodyweight_reps: 'Bodyweight × reps',
  timed: 'Timed hold',
};
export const kindOf = (ex) => (ex && KINDS[ex.kind] ? ex.kind : 'weight_reps');
export const isTimed = (ex) => kindOf(ex) === 'timed';
export const isBodyweight = (ex) => kindOf(ex) === 'bodyweight_reps';
export const holdRange = (ex) => [ex?.holdMin ?? 30, ex?.holdMax ?? 60];

/** Groups for the default rest time (Settings → Rest timer). */
export const REST_GROUPS = { compound: 'Heavy compounds', isolation: 'Isolation', timed: 'Timed holds' };
const COMPOUND_IDS = new Set(['lat-machine', 'single-arm-lat-row', 'lat-pulldown-cable', 'low-row-machine', 'incline-bench-press',
  'chest-press-machine', 'triceps-bench-press', 'smith-squat', 'hex-bar-deadlift', 'pull-up', 'chin-up', 'dips', 'push-up']);
export function restGroupOf(ex) {
  if (isTimed(ex)) return 'timed';
  if (typeof ex?.compound === 'boolean') return ex.compound ? 'compound' : 'isolation';
  if (COMPOUND_IDS.has(ex?.id)) return 'compound';
  return ['barbell', 'smith', 'hexbar'].includes(ex?.equip) ? 'compound' : 'isolation';
}

// Compact definition: [id, name, group, equip, repMin, repMax, aliases]
const DEFS = [
  // Back
  ['lat-machine', 'Lat machine', 'Back', 'machine', 8, 12, ['lat pulldown machine', 'tirage vertical machine', 'lat pull machine', 'lat']],
  ['single-arm-lat-row', 'Single-arm lat row', 'Back', 'machine', 8, 12, ['one arm lat row', 'unilateral row', 'rowing unilateral', 'tirage unilateral']],
  ['reverse-pec-deck', 'Reverse pec deck', 'Back', 'machine', 12, 20, ['rear delt fly', 'reverse fly', 'oiseau machine', 'pec deck inverse', 'reverse peck deck']],
  ['lat-pulldown-cable', 'Lat pulldown cable', 'Back', 'cable', 8, 12, ['lat pulldown', 'tirage vertical', 'tirage poulie haute', 'pulldown']],
  ['lower-back-machine', 'Lower back machine', 'Back', 'machine', 8, 12, ['lombaires', 'back extension', 'lower back', 'extension lombaire']],
  ['low-row-machine', 'Low row machine', 'Back', 'machine', 8, 12, ['seated row', 'low row', 'rowing assis', 'tirage horizontal', 'rowing machine']],
  // Biceps
  ['brachi-hammer', 'Brachi (hammer)', 'Biceps', 'dumbbell', 8, 12, ['hammer curl', 'curl marteau', 'brachial', 'brachialis', 'marteau']],
  ['ez-bar-curl', 'EZ bar curl', 'Biceps', 'barbell', 8, 12, ['ez curl', 'curl barre ez', 'curl ez', 'barre ez']],
  ['cable-curl', 'Cable curl (elbows back)', 'Biceps', 'cable', 8, 12, ['curl poulie', 'bayesian curl', 'curl cable']],
  ['dumbbell-curl', 'Dumbbell curl (elbows back)', 'Biceps', 'dumbbell', 8, 12, ['db curl', 'curl haltere', 'curl halteres', 'incline curl', 'bicep curl']],
  // Chest
  ['incline-bench-press', 'Incline bench press', 'Chest', 'barbell', 8, 12, ['incline bench', 'developpe incline', 'dev incline', 'incline press']],
  ['chest-press-machine', 'Chest press machine', 'Chest', 'machine', 8, 12, ['chest press', 'developpe machine', 'presse pectoraux', 'developpe couche machine']],
  ['pec-deck-fly', 'Pec deck (fly)', 'Chest', 'machine', 8, 12, ['pec deck', 'peck deck', 'butterfly', 'ecarte machine', 'fly machine', 'pec fly']],
  // Triceps
  ['triceps-pushdown', 'Triceps pushdown', 'Triceps', 'cable', 8, 12, ['pushdown', 'extension triceps poulie haute', 'tricep pushdown', 'rope pushdown']],
  ['triceps-extension-cable', 'Triceps extension cable', 'Triceps', 'cable', 8, 12, ['overhead triceps extension', 'extension triceps poulie', 'triceps extension', 'cable extension']],
  ['triceps-bench-press', 'Triceps bench press', 'Triceps', 'barbell', 8, 12, ['close grip bench', 'developpe serre', 'close grip bench press', 'cgbp']],
  ['triceps-seated-extension', 'Triceps seated extension', 'Triceps', 'machine', 8, 12, ['seated triceps extension', 'triceps machine', 'dips machine', 'extension triceps assis']],
  // Delts
  ['cable-lateral-raise', 'Cable lateral raise', 'Delts', 'cable', 12, 20, ['lateral raise', 'elevation laterale', 'elevations laterales', 'lat raise', 'side raise']],
  // Legs
  ['prone-leg-curl', 'Prone leg curl', 'Legs', 'machine', 8, 12, ['leg curl', 'leg curl allonge', 'ischios', 'ischio', 'hamstring curl', 'lying leg curl']],
  ['leg-extension', 'Leg extension', 'Legs', 'machine', 8, 12, ['leg ext', 'quadriceps', 'quads', 'extension jambes']],
  ['adductor', 'Adductor', 'Legs', 'machine', 8, 12, ['adducteurs', 'adducteur', 'adductors', 'adduction']],
  ['smith-squat', 'Smith squat (per side)', 'Legs', 'smith', 5, 8, ['smith squat', 'squat smith', 'squat guide', 'smith']],
  ['hex-bar-deadlift', 'Hex bar deadlift (per side)', 'Legs', 'hexbar', 5, 8, ['hex bar', 'trap bar', 'trap bar deadlift', 'souleve de terre hex', 'hexbar', 'hex deadlift']],
  // Abs/core
  ['total-abs-machine', 'Total abs machine', 'Abs/core', 'machine', 8, 12, ['abs machine', 'abdos', 'abdos machine', 'crunch machine', 'total abs']],
  ['rotary-torso', 'Rotary torso', 'Abs/core', 'machine', 8, 12, ['rotation buste', 'torso rotation', 'rotary', 'obliques']],
];

/** Bodyweight and timed exercises: [id, name, group, kind, extra, aliases]. Added to existing libraries by the v4 upgrade. */
const BW_DEFS = [
  ['pull-up', 'Pull-up', 'Back', 'bodyweight_reps', {}, ['pull ups', 'pullups', 'pull up', 'traction', 'tractions', 'traction pronation']],
  ['chin-up', 'Chin-up', 'Back', 'bodyweight_reps', {}, ['chin ups', 'chinups', 'chin up', 'traction supination', 'tractions supination']],
  ['dips', 'Dips', 'Triceps', 'bodyweight_reps', {}, ['dip', 'parallel bar dips', 'dips barres', 'dips aux barres']],
  ['push-up', 'Push-up', 'Chest', 'bodyweight_reps', {}, ['push ups', 'pushups', 'push up', 'pompes', 'pompe']],
  ['hanging-knee-raise', 'Hanging knee raise', 'Abs/core', 'bodyweight_reps', {}, ['knee raise', 'knee raises', 'hanging knee raises', 'releve de genoux', 'releves de genoux']],
  ['plank', 'Plank', 'Abs/core', 'timed', {}, ['planche', 'gainage', 'front plank', 'planks']],
  ['side-plank', 'Side plank', 'Abs/core', 'timed', { eachSide: true }, ['side planks', 'gainage lateral', 'planche laterale']],
  ['dead-hang', 'Dead hang', 'Back', 'timed', {}, ['hang', 'bar hang', 'suspension', 'suspension barre']],
  ['hollow-hold', 'Hollow hold', 'Abs/core', 'timed', {}, ['hollow', 'hollow body', 'hollow body hold', 'hollow hold']],
];

/** Fresh copies of the bodyweight / timed defaults. */
export function bodyweightDefaults() {
  return BW_DEFS.map(([id, name, group, kind, extra, aliases]) => ({
    id, name, group, kind, equip: 'bodyweight', perSide: false, bar: 0,
    repMin: 5, repMax: 12,
    ...(kind === 'timed' ? { holdMin: 30, holdMax: 60, eachSide: !!extra.eachSide } : {}),
    aliases: [...aliases],
  }));
}

/** Default bar weight for per-side lifts. Adjust in the Library tab to match your gym. */
const DEFAULT_BAR = { smith: 15, hexbar: 20 };

/** Fresh copy of the default library. */
export function defaultExercises() {
  return DEFS.map(([id, name, group, equip, repMin, repMax, aliases]) => ({
    id, name, group, equip,
    perSide: equip === 'smith' || equip === 'hexbar',
    bar: DEFAULT_BAR[equip] ?? 0,
    repMin, repMax,
    aliases: [...aliases],
  })).concat(bodyweightDefaults());
}
