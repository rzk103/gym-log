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
 */

export const GROUPS = ['Back', 'Biceps', 'Chest', 'Triceps', 'Delts', 'Legs', 'Abs/core'];

/** Groups that get the weekly 8–12 hard-sets target. */
export const MAJOR_GROUPS = ['Back', 'Chest', 'Delts', 'Legs', 'Biceps', 'Triceps'];

export const EQUIPMENT = {
  machine: 'Machine',
  cable: 'Cable',
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  smith: 'Smith machine (plates per side)',
  hexbar: 'Hex bar (plates per side)',
};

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
  }));
}
