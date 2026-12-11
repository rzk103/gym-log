/**
 * Forgiving workout-notes parser.
 *
 * Turns free text pasted from a phone's Notes app into "rows":
 *   one row = one exercise at one load with a list of reps.
 * A line with several loads (pyramid: "70x10, 75x8") gives several rows.
 *
 * Supported notations (French/English mixed, typos tolerated):
 *   Lat machine : 70 → 10, 10, 8        load then reps per set
 *   Smith squat: 2×30 → 8, 8, 7          2×30 = 30 kg plates per side
 *   Hex bar 2x20 6 6 6                   same, space separated
 *   Incline bench press 26kg 3x10        3 sets of 10
 *   Brachi 22,5 : 12 10 9                decimal comma
 *   Triceps extension cable 15 x 12 / 11 / 10   load × reps list
 *   Lat machine 70x10, 75x8, 80x6        pyramid (one load per set)
 *   Leg curl 3 séries de 12 à 40kg       words: sets/séries/reps/kg/par côté
 *   Smith squat 30/side 8 8 7            explicit per side
 *   10 10 8 @ 70                         reps then load
 *
 * Bodyweight × reps exercises (pull-up, dips…, see library.js kind):
 *   Pull-ups: 8, 7, 6                    bodyweight only
 *   Pull ups +5kg: 6 5 5                 5 kg added (belt)
 *   Chin-ups assisted 20: 8, 8           20 kg of assistance (stored as -20)
 * Timed exercises (plank…): a bare number is seconds
 *   Plank: 45s, 40s, 0:35                one time per set (45s / 45 / 0:45 / 1:00 / 1 min)
 *   Plank 1:00 x3                        3 sets of 1:00 ("3 x 45s" too)
 *   Side plank 30s each                  per side
 *
 * Also understood: bullet points, a date line ("Lundi 09/12", "2026-12-09"),
 * an exercise name alone on one line followed by numbers on the next line(s),
 * and heading lines without numbers (ignored).
 *
 * Pure module: no DOM access, so it runs in Node for tests.
 */

import { normalizeText } from './util.js';
import { kindOf } from './library.js';

/* ------------------------------------------------------------------ */
/* Small number helpers                                                */
/* ------------------------------------------------------------------ */

/** Parse "22,5" / "22.5" / " 70 " -> number, or null. */
export function parseNumber(s) {
  if (s == null) return null;
  const m = String(s).trim().replace(',', '.').match(/^-?\d+(\.\d+)?$/);
  return m ? parseFloat(m[0]) : null;
}

/**
 * Parse a reps field typed in the preview/editor:
 *   "10, 10, 8" | "10 10 8" | "10/10/8" | "3x10" | "3 x 10"  -> [10,10,8] / [10,10,10]
 * Returns [] if nothing readable.
 */
export function parseRepsText(s) {
  const t = String(s ?? '').trim();
  const sx = t.match(/^(\d+)\s*[x×*]\s*(\d+)$/i);
  if (sx) {
    const sets = +sx[1];
    return sets > 0 && sets <= 20 ? Array(sets).fill(+sx[2]) : [];
  }
  return (t.match(/\d+/g) || []).map(Number).filter((n) => n > 0);
}

/* ------------------------------------------------------------------ */
/* Fuzzy exercise matching                                             */
/* ------------------------------------------------------------------ */

const STOPWORDS = new Set(['the', 'a', 'de', 'du', 'des', 'la', 'le', 'les', 'au', 'aux', 'a', 'with', 'avec', 'en', 'on', 'kg']);

/** Split a name into normalized word tokens (accents/punctuation removed). */
function words(s) {
  return normalizeText(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !STOPWORDS.has(w));
}

/** Damerau–Levenshtein (optimal string alignment) distance, for typo tolerance. */
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // transposition
      }
    }
  }
  return d[a.length][b.length];
}

/** Similarity of two words: 1 exact, 0.9 prefix ("ext" ~ "extension"), 0.8 typo, else 0. */
function wordSim(q, c) {
  if (q === c) return 1;
  const [short, long] = q.length <= c.length ? [q, c] : [c, q];
  if (short.length >= 3 && long.startsWith(short)) return 0.9;
  const maxLen = Math.max(q.length, c.length);
  const dist = editDistance(q, c);
  if ((maxLen >= 4 && dist <= 1) || (maxLen >= 7 && dist <= 2)) return 0.8;
  return 0;
}

/**
 * Score how well a typed name matches one candidate name (0..1).
 * Words in parentheses in the candidate, e.g. "(fly)" or "(per side)", are optional:
 * they help when typed but are not required for coverage.
 */
function nameScore(queryWords, candidate) {
  const core = words(candidate.replace(/\([^)]*\)/g, ' '));
  const all = words(candidate);
  if (!queryWords.length || !all.length) return 0;

  let simSum = 0;
  const coreHit = new Set();
  for (const q of queryWords) {
    let best = 0;
    for (const c of all) best = Math.max(best, wordSim(q, c));
    simSum += best;
    core.forEach((c, i) => { if (wordSim(q, c) >= 0.8) coreHit.add(i); });
  }
  const recall = simSum / queryWords.length;              // how much of what I typed matched
  const coverage = core.length ? coreHit.size / core.length : 1; // how much of the name I covered
  let score = 0.6 * recall + 0.4 * coverage;
  if (normalizeText(candidate) === queryWords.join(' ')) score += 0.01; // exact tie-breaker
  return score;
}

/**
 * Rank library exercises against a typed name.
 * @returns [{ exercise, score }] best first
 */
export function rankExercises(name, exercises) {
  const q = words(name);
  return exercises
    .map((ex) => ({
      exercise: ex,
      score: Math.max(nameScore(q, ex.name), ...(ex.aliases || []).map((a) => nameScore(q, a))),
    }))
    .sort((a, b) => b.score - a.score);
}

export const MATCH_THRESHOLD = 0.6;   // below: treated as a new exercise
export const CONFIDENT_MATCH = 0.75;  // below: matched but flagged "check"

/** Best match or null. */
export function matchExercise(name, exercises) {
  const [best] = rankExercises(name, exercises);
  return best && best.score >= MATCH_THRESHOLD ? best : null;
}

/* ------------------------------------------------------------------ */
/* Date lines                                                          */
/* ------------------------------------------------------------------ */

const MONTHS = {
  jan: 1, janv: 1, janvier: 1, january: 1, feb: 2, fev: 2, fevr: 2, fevrier: 2, february: 2,
  mar: 3, mars: 3, march: 3, apr: 4, avr: 4, avril: 4, april: 4, may: 5, mai: 5,
  jun: 6, juin: 6, june: 6, jul: 7, juil: 7, juillet: 7, july: 7, aug: 8, aou: 8, aout: 8, august: 8,
  sep: 9, sept: 9, septembre: 9, september: 9, oct: 10, octobre: 10, october: 10,
  nov: 11, novembre: 11, november: 11, dec: 12, decembre: 12, december: 12,
};

/**
 * Detect a date in a line. Day/month order is European (09/12 = 9 December).
 * @param {string} line
 * @param {string} refDate 'YYYY-MM-DD' used for the year when missing
 * @param {boolean} allowNoYear accept "09/12" without a year
 * @returns 'YYYY-MM-DD' or null
 */
export function detectDate(line, refDate, allowNoYear = true) {
  const t = normalizeText(line);
  const refYear = +refDate.slice(0, 4);
  let y, m, d;

  let mm = t.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (mm) [y, m, d] = [+mm[1], +mm[2], +mm[3]];

  if (!mm && (mm = t.match(/(?:^|[^\d/.\-])(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?(?![\d/.-])/))) {
    if (!mm[3] && !allowNoYear) return null;
    [d, m] = [+mm[1], +mm[2]];
    y = mm[3] ? (mm[3].length === 2 ? 2000 + +mm[3] : +mm[3]) : null;
  }
  if (!mm && (mm = t.match(/\b(\d{1,2})(?:er)?\s+([a-z]+)\.?(?:\s+(\d{4}))?/)) && MONTHS[mm[2]]) {
    [d, m, y] = [+mm[1], MONTHS[mm[2]], mm[3] ? +mm[3] : null];
  } else if (!d) return null;

  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  if (/\d/.test(t.replace(mm[0], ''))) return null; // other numbers on the line: not a date heading
  if (y == null) {
    y = refYear;
    // "28/12" pasted on 3 January means last year
    const candidate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (candidate > refDate && (Date.parse(candidate) - Date.parse(refDate)) > 2 * 86400000) y -= 1;
  }
  if (Math.abs(y - refYear) > 2) return null; // "12/11/10" is reps, not 12 Nov 2010
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const check = new Date(y, m - 1, d);
  return check.getMonth() === m - 1 ? iso : null; // rejects 31/02
}

/* ------------------------------------------------------------------ */
/* Tokenizer for the numeric part of a line                            */
/* ------------------------------------------------------------------ */

// Words meaning "per side" (accents already stripped): "/side", "per side", "par côté", "de chaque côté", "pc"
const PER_SIDE_SRC = String.raw`\s*(?:kg)?\s*(?:\/\s*(?:side|cote|c)\b|\b(?:per\s+side|each\s+side|a\s+side|par\s+cote|de\s+chaque\s+cote|chaque\s+cote|pc|ps)\b)`;
const PER_SIDE_RE = new RegExp(PER_SIDE_SRC, 'g');
const PER_SIDE_TEST = new RegExp(PER_SIDE_SRC.replace(String.raw`\s*(?:kg)?\s*`, ''));

/**
 * Normalize the numeric part of a line into a simpler string:
 *   × * ✕ -> x, arrows/colons -> '>', "3 séries de 10" -> "3x10", "30 par côté" -> "30§"
 */
function normalizeNumericPart(s) {
  let t = normalizeText(s)
    .replace(/\([^)]*\)/g, ' ')                       // drop comments in parentheses
    .replace(/[×✕✖*]/g, 'x')
    .replace(/\s[-–—]+\s/g, ' > ')                    // "70 - 10 10 8": spaced dash separates load/reps
    .replace(/(→|->|=>|⇒|➡️?|—>|–>|>|:|=)/g, ' > ')
    .replace(/(\d)\s*(?:sets?|series?|serie|tours?)\s*(?:of|de|x)?\s*(\d)/g, '$1x$2')
    .replace(/\b(?:a|at)\s+(\d)/g, '@$1');            // "à 40kg" / "at 40" -> @40
  // "30 par côté" -> "30§" (§ marks a per-side load), then remove the words
  t = t.replace(new RegExp(String.raw`(\d+(?:[.,]\d+)?)(?=${PER_SIDE_SRC})`, 'g'), '$1§')
    .replace(PER_SIDE_RE, ' ');
  return t;
}

/**
 * Split "10,10,8" / "22,5" / "12.5" / "10.10.8" into numbers.
 * A comma is a decimal separator only for "N,5" / "N,25" / "N,75" / "N,0" (typical plate maths)
 * or when followed by "kg"; otherwise it separates reps.
 * @returns array of numbers (length 1 = single number, >1 = a rep list)
 */
function splitNumberChain(raw, followedByKg) {
  const parts = raw.split(',');
  if (parts.length === 2 && !parts[0].includes('.') &&
      (/^(5|25|75|0+)$/.test(parts[1]) || followedByKg)) {
    return [parseFloat(parts[0] + '.' + parts[1])];
  }
  const out = [];
  for (const p of parts) {
    const dots = p.split('.');
    if (dots.length > 2) out.push(...dots.map(Number)); // "10.10.8"
    else out.push(parseFloat(p));
  }
  return out;
}

/**
 * Tokenize the numeric part into items:
 *   {t:'num', v, kg, side, at}   a number (kg/side/at = explicit load markers)
 *   {t:'x', nums:[numItem,...]}  "a x b" or "a x b x c"
 *   {t:'list'}                   rep separator: , / ; - +
 *   {t:'brk'}                    section break: → : =
 */
function tokenize(numericPart) {
  const s = normalizeNumericPart(numericPart);
  const raw = [];
  const re = /(\d+(?:[.,]\d+)*)(§)?|(kgs?|kilos?|kg)\b|(rpe|rir)\s*\d+(?:[.,]\d+)?|([a-z]+)|(@)|(>)|([,/;+\-])|\s+|./g;
  let m;
  let atPending = false;
  while ((m = re.exec(s))) {
    if (m[1]) {
      const rest = s.slice(re.lastIndex);
      const followedByKg = /^\s*(kgs?|kilos?)\b/.test(rest);
      const nums = splitNumberChain(m[1], followedByKg);
      nums.forEach((v, i) => {
        if (i > 0) raw.push({ t: 'list' });
        raw.push({ t: 'num', v, kg: false, side: !!m[2] && i === nums.length - 1, at: atPending && i === 0 });
      });
      atPending = false;
    } else if (m[3]) {
      const last = raw[raw.length - 1];
      if (last && last.t === 'num') last.kg = true;
    } else if (m[4]) {
      // "RPE 8" / "RIR 2": effort note, ignore the number
    } else if (m[5]) {
      if (m[5] === 'x') raw.push({ t: 'x' });
      // other words ("reps", "easy", ...) are ignored
    } else if (m[6]) {
      atPending = true;
    } else if (m[7]) {
      raw.push({ t: 'brk' });
    } else if (m[8]) {
      raw.push({ t: 'list' });
    }
  }

  // Fold "num x num [x num]" into a single 'x' item.
  const items = [];
  for (let i = 0; i < raw.length; i++) {
    const it = raw[i];
    if (it.t === 'num' && raw[i + 1]?.t === 'x' && raw[i + 2]?.t === 'num') {
      const nums = [it, raw[i + 2]];
      i += 2;
      if (raw[i + 1]?.t === 'x' && raw[i + 2]?.t === 'num') { nums.push(raw[i + 2]); i += 2; }
      items.push({ t: 'x', nums });
    } else if (it.t !== 'x') {
      items.push(it);
    }
  }
  return items;
}

/* ------------------------------------------------------------------ */
/* Interpretation: items -> load groups                                */
/* ------------------------------------------------------------------ */

/**
 * Turn token items into groups { load, side, reps[] }.
 * load = null when no weight was found; side = true when load is plates per side.
 * The rules are documented inline; see tests/parser.test.js for examples.
 */
function interpret(items, exercisePerSide) {
  const groups = [];
  let cur = null;
  const start = (load, side) => { cur = { load, side, reps: [] }; groups.push(cur); };
  const isInt = (n) => Number.isInteger(n);
  const numbersAfter = (i) => items.slice(i + 1).some((n) => n.t === 'num' || n.t === 'x');
  const repChainNext = (i) => items[i + 1]?.t === 'list' && items[i + 2]?.t === 'num';
  // An explicit load comes later on the line ("10 10 8 @ 45", "3x12 à 40kg")
  const explicitLoadLater = (i) => items.slice(i + 1).some((n) => n.t === 'num' && (n.kg || n.at || n.side));

  for (let i = 0; i < items.length; i++) {
    const it = items[i];

    if (it.t === 'num') {
      // Explicit load: "26kg", "30/side", "@ 70"
      if (it.kg || it.side || it.at) {
        if (cur && cur.load == null) { cur.load = it.v; cur.side = it.side; } // "10 10 8 @ 70"
        else start(it.v, it.side);
        continue;
      }
      if (!cur) {
        // First number: it's the load unless it starts a rep list ("10, 10, 8")
        // or the load is given later ("10 10 8 @ 70"). A lone number is a load without reps.
        if (repChainNext(i) || explicitLoadLater(i)) { start(null, false); cur.reps.push(it.v); }
        else start(it.v, false);
        continue;
      }
      // "70 → 10 10 / 65 → 8 8": a number followed by a break starts a new load
      if (items[i + 1]?.t === 'brk' && numbersAfter(i + 1) && cur.reps.length) {
        start(it.v, false);
        continue;
      }
      cur.reps.push(it.v);
      continue;
    }

    if (it.t === 'x') {
      const [A, B, C] = it.nums;
      const a = A.v, b = B.v;

      // Three numbers: "3x10x70" (sets × reps × load) or "70x3x10" (load × sets × reps)
      if (C) {
        if (isInt(a) && a <= 10 && b <= 30) { start(C.v, C.side); cur.reps.push(...Array(a).fill(b)); }
        else { start(a, A.side); cur.reps.push(...Array(Math.min(b, 20)).fill(C.v)); }
        continue;
      }

      const hasLoad = cur && cur.load != null;
      if (!hasLoad) {
        if (A.kg || A.side) { start(a, A.side); cur.reps.push(b); }         // "70kg x 10"
        else if (B.kg) { start(b, false); cur.reps.push(...Array(a).fill(NaN)); } // "3 x 70kg": sets, reps unknown
        else if (explicitLoadLater(i) && isInt(a) && a <= 10) {              // "3x12 à 40kg": sets × reps, load later
          if (!cur) start(null, false);
          cur.reps.push(...Array(a).fill(b));
        } else if (repChainNext(i)) { start(a, false); cur.reps.push(b); }   // "15 x 12 / 11 / 10"
        else if (numbersAfter(i)) {
          if (a === 2) start(b, true);                                        // "2×30 → 8, 8, 7": plates per side
          else { start(a, false); cur.reps.push(b); }                         // "70x10 10 8"
        } else if (a === 2 && exercisePerSide) start(b, true);                // "Hex bar 2x20" (reps missing)
        else if (isInt(a) && a <= 6 && b <= 30) {                             // "3x10" alone: sets × reps, no load
          if (!cur) start(null, false);
          cur.reps.push(...Array(a).fill(b));
        } else { start(a, false); cur.reps.push(b); }                        // "70x10": load × reps
        continue;
      }

      // A load is already known.
      const afterList = items[i - 1]?.t === 'list' && cur.reps.length > 0;
      if (isInt(a) && a <= 10 && !repChainNext(i) && !afterList && !A.kg) {
        cur.reps.push(...Array(a).fill(b));                                   // "26kg 3x10": sets × reps
      } else {
        start(a, A.side); cur.reps.push(b);                                   // "70x10, 75x8": new load × reps
      }
    }
    // 'list' and 'brk' only matter as context (handled above).
  }
  return groups;
}

/* ------------------------------------------------------------------ */
/* Bodyweight and timed exercises                                      */
/* ------------------------------------------------------------------ */

const NUM = String.raw`\d+(?:[.,]\d+)?`;
const num = (x) => parseFloat(String(x).replace(',', '.'));
/** Words meaning "assisted" (machine or band): the number is assistance, stored negative. */
const ASSIST_RE = /\b(?:assisted|assistee?|assistance|assist|band|bande|elastique|elastic)\b/;

/** Does the numeric part look like times ("45s", "0:45", "1 min")? Used for exercises not in the library. */
export function looksTimed(numeric) {
  const t = normalizeText(numeric);
  return /\d\s*(?:s|sec|secs|second|seconds|secondes?|")(?![a-z])/.test(t) || /(?:^|[^\d])\d:[0-5]\d(?!\d)/.test(t) || /\d\s*(?:min|mn)\b/.test(t);
}

/**
 * Times of a timed line, in seconds. "45s, 40s, 0:35" -> [45, 40, 35]; "1:00 x3" / "3 x 1:00" -> [60, 60, 60];
 * a bare number is seconds. Added weight: "+10kg", "10 kg", "@10".
 * @returns { times: [s], added: kg|null }
 */
export function parseTimes(numeric) {
  let t = normalizeText(numeric).replace(/\([^)]*\)/g, ' ').replace(/[×✕✖*]/g, 'x').replace(/−/g, '-');
  let added = null;
  const kg = t.match(new RegExp(String.raw`(?:[+@]\s*)?(${NUM})\s*(?:kgs?|kilos?)\b|[+@]\s*(${NUM})`));
  if (kg) { added = num(kg[1] ?? kg[2]); t = t.replace(kg[0], ' '); }
  const times = [];
  let pendingSets = 0;
  const push = (sec) => {
    const n = pendingSets > 0 ? pendingSets : 1;
    pendingSets = 0;
    for (let i = 0; i < n; i++) times.push(sec);
  };
  const re = /(\d+):([0-5]\d)|(\d+(?:[.,]\d+)?)\s*(?:min|mn|')(?![a-z])|(\d+)\s*(?:s|sec|secs|second|seconds|secondes?|")(?![a-z])|x\s*(\d+)(?![\d:]|\s*(?:s|sec|min|mn)\b)|(\d+)\s*x(?![a-z])|(\d+)/g;
  let m;
  while ((m = re.exec(t))) {
    if (m[1] != null) push(+m[1] * 60 + +m[2]);
    else if (m[3] != null) push(Math.round(num(m[3]) * 60));
    else if (m[4] != null) push(+m[4]);
    else if (m[5] != null) { const last = times[times.length - 1]; if (last != null) for (let i = 1; i < Math.min(+m[5], 20); i++) times.push(last); }
    else if (m[6] != null) pendingSets = Math.min(+m[6], 20);
    else if (m[7] != null) push(+m[7]);
  }
  return { times: times.filter((x) => x > 0), added };
}

/**
 * Reps and added weight of a bodyweight line.
 *   "8, 7, 6" -> BW; "5kg: 6 5 5" with a "+" before it -> +5; "20: 8, 8" after "assisted" -> -20; "3x10" -> 10, 10, 10
 * flags: { plus, minus, assisted } read from the end of the exercise name ("Pull ups +", "Chin-ups assisted").
 * @returns { reps: [n], added: kg|null }
 */
export function parseBodyweight(numeric, flags = {}) {
  let t = normalizeText(numeric).replace(/\([^)]*\)/g, ' ').replace(/[×✕✖*]/g, 'x').replace(/−/g, '-');
  let assisted = !!flags.assisted || ASSIST_RE.test(t);
  t = t.replace(ASSIST_RE, ' ');
  let added = null;
  const take = (re, sign = 1) => {
    const m = t.match(re);
    if (!m) return false;
    added = sign * num(m[m.length - 1]);
    t = t.replace(m[0], ' ');
    return true;
  };
  const signed = t.match(new RegExp(String.raw`(?:^|\s)([+-])\s*(${NUM})`));
  if (signed) { added = (signed[1] === '-' ? -1 : 1) * num(signed[2]); t = t.replace(signed[0], ' '); if (signed[1] === '-') assisted = false; }
  else if (take(new RegExp(String.raw`(${NUM})\s*(?:kgs?|kilos?)\b`))) { /* "5kg" */ }
  else if (take(new RegExp(String.raw`@\s*(${NUM})`))) { /* "@ 5" */ }
  else {
    // A first number before ":" / "→" (or right after "+", "-", "assisted" in the name) is the load.
    const first = t.match(new RegExp(String.raw`^\s*(${NUM})\s*(?:>|→|->|:|=|-\s)`));
    const firstAny = t.match(new RegExp(String.raw`^\s*(${NUM})\b`));
    if ((flags.plus || flags.minus || assisted) && firstAny && /\d[^\d]+\d/.test(t)) { added = num(firstAny[1]); t = t.replace(firstAny[0], ' '); }
    else if (first && /\d/.test(t.slice(first[0].length))) { added = num(first[1]); t = t.replace(first[0], ' '); }
  }
  if (added != null && (assisted || flags.minus) && added > 0) added = -added;
  const reps = [];
  const re = /(\d+)\s*x\s*(\d+)|(\d+)/g;
  let m;
  while ((m = re.exec(t))) {
    if (m[3] != null) { reps.push(+m[3]); continue; }
    let a = +m[1], b = +m[2];
    if (a > 6 && b <= 6) [a, b] = [b, a]; // "10x3" = 3 sets of 10
    for (let i = 0; i < Math.min(a, 20); i++) reps.push(b);
  }
  return { reps: reps.filter((r) => r > 0), added };
}

/* ------------------------------------------------------------------ */
/* Main entry point                                                    */
/* ------------------------------------------------------------------ */

const BULLET_RE = /^\s*(?:[-*•·▪►✓✔✅☑️]+|\d{1,2}[.)](?=\s*[a-zA-ZÀ-ÿ]))\s*/u;

/**
 * Split a line into name text (before the first digit) and numeric part.
 */
function splitLine(line) {
  const clean = line.replace(BULLET_RE, '');
  const idx = clean.search(/\d/);
  if (idx === -1) return { name: cleanName(clean), numeric: '', rawName: clean };
  return { name: cleanName(clean.slice(0, idx)), rawName: clean.slice(0, idx), numeric: clean.slice(idx), namePerSide: PER_SIDE_TEST.test(normalizeText(clean.slice(0, idx))) };
}

/** Trim separators and per-side words from a name: "Smith squat :" -> "Smith squat". */
function cleanName(s) {
  return s
    .replace(/\b(?:par c[oô]t[eé]|per side|each side|de chaque c[oô]t[eé])\b/gi, ' ')
    .replace(/[\s:=→>\-–—@|,;/+]+$/u, '')
    .replace(/^[\s:=→>\-–—@|,;/]+/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse pasted workout notes.
 * @param {string} text
 * @param {Array} exercises the exercise library
 * @param {object} [opts] { refDate: 'YYYY-MM-DD' } today's date, used for year inference
 * @returns {{ date: string|null, rows: Row[], skipped: {line, reason}[] }}
 *
 * Row = { raw, lineNo, nameText, exerciseId, score, perSide, load, reps[], issues[], level }
 *   load: kg per side when perSide, otherwise total kg (null = not found)
 *   level: 'ok' | 'warn' | 'error'
 */
export function parseWorkoutText(text, exercises, opts = {}) {
  const refDate = opts.refDate || new Date().toISOString().slice(0, 10);
  const lines = String(text).split(/\r?\n/);
  const rows = [];
  const skipped = [];
  let date = null;
  let pending = null; // exercise named on its own line, waiting for numbers

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    if (!line.trim()) return;
    const { name: fullName, numeric, namePerSide, rawName } = splitLine(line);
    const hasLetters = /[a-zA-ZÀ-ÿ]/.test(fullName);
    // "Chin-ups assisted 20": match the exercise without the "assisted" word, remember it for the load.
    const assisted = ASSIST_RE.test(normalizeText(fullName));
    const name = assisted ? cleanName(normalizeText(fullName).replace(ASSIST_RE, ' ')) || fullName : fullName;
    const bwFlags = { assisted, plus: /\+\s*$/.test(rawName || ''), minus: /(?:^|\s)[-−]\s*$/.test(rawName || '') };
    const match = hasLetters ? matchExercise(name, exercises) : null;

    // 1) Date line: has a date and isn't an exercise ("Lundi 09/12", "2026-12-09")
    if (!match && (hasLetters || !pending)) {
      const d = detectDate(line, refDate, hasLetters || rows.length === 0);
      if (d && (hasLetters || !/[x×]/.test(line))) {
        date = date || d;
        skipped.push({ lineNo, line, reason: `date → ${d}` });
        return;
      }
    }

    // 2) Name only, no numbers: either "exercise, numbers on next line" or a heading
    if (!numeric) {
      if (pending) flagPending();
      if (match && match.score >= CONFIDENT_MATCH) pending = { name, match, lineNo, raw: line };
      else skipped.push({ lineNo, line, reason: 'no numbers (heading or note?)' });
      return;
    }

    // 3) Numbers only: continuation of the previous exercise
    let nameText = name, m = match, raw = line;
    if (!hasLetters) {
      const prev = pending || rows[rows.length - 1];
      if (!prev) { skipped.push({ lineNo, line, reason: 'numbers without an exercise name' }); return; }
      nameText = prev.nameText ?? prev.name;
      m = pending ? pending.match : (prev.exerciseId ? { exercise: exercises.find((e) => e.id === prev.exerciseId), score: prev.score } : null);
      raw = pending ? `${pending.raw} / ${line.trim()}` : line;
    }
    pending = null;

    const ex = m?.exercise || null;
    const kind = ex ? kindOf(ex) : looksTimed(numeric) ? 'timed' : 'weight_reps';
    if (kind === 'timed') {
      const g = parseTimes(numeric);
      rows.push(makeRow({ raw, lineNo, nameText, m, perSide: false, load: g.added, reps: [], kind, times: g.times }));
      return;
    }
    if (kind === 'bodyweight_reps') {
      const g = parseBodyweight(numeric, hasLetters ? bwFlags : {});
      rows.push(makeRow({ raw, lineNo, nameText, m, perSide: false, load: g.added, reps: g.reps, kind }));
      return;
    }
    const perSideEx = !!ex?.perSide;
    const groups = interpret(tokenize(numeric), perSideEx || namePerSide);

    if (!groups.length) {
      rows.push(makeRow({ raw, lineNo, nameText, m, perSide: perSideEx, load: null, reps: [] }));
      return;
    }
    for (const g of groups) {
      let load = g.load, perSide = perSideEx || g.side || !!namePerSide;
      const issues = [];
      if (g.side && ex && !ex.perSide) {
        // "2×20" on an exercise not set up as per-side: convert to total without bar
        issues.push(`"2×${g.load}" read as plates per side → ${2 * g.load} kg total (no bar added)`);
        load = 2 * g.load;
        perSide = false;
      }
      const infos = perSideEx && !g.side && load != null ? ['read as kg per side'] : [];
      rows.push(makeRow({ raw, lineNo, nameText, m, perSide, load, reps: g.reps, issues, infos }));
    }
  });
  if (pending) flagPending();

  function flagPending() {
    rows.push(makeRow({ raw: pending.raw, lineNo: pending.lineNo, nameText: pending.name, m: pending.match, perSide: !!pending.match.exercise.perSide, load: null, reps: [] }));
    pending = null;
  }

  return { date, rows, skipped };
}

/** Build a row and compute its issues/level. kind: 'weight_reps' | 'bodyweight_reps' | 'timed' (times in seconds). */
function makeRow({ raw, lineNo, nameText, m, perSide, load, reps, issues = [], infos = [], kind = 'weight_reps', times = [] }) {
  const notes = [...issues];
  const cleanReps = reps.filter((r) => Number.isFinite(r) && r > 0);
  let level = 'ok';
  const bump = (l) => { if (l === 'error' || level === 'ok') level = l; };

  if (!m) { notes.unshift(`"${nameText || '?'}" not in library → new exercise?`); bump('warn'); }
  else if (m.score < CONFIDENT_MATCH) { notes.unshift(`matched to "${m.exercise.name}" — check`); bump('warn'); }
  if (kind !== 'weight_reps') {
    if (kind === 'timed' && !times.length) { notes.push('no time found'); bump('error'); }
    if (kind === 'timed' && times.some((t) => t > 600)) { notes.push('a hold over 10 min — check'); bump('warn'); }
    if (kind === 'bodyweight_reps' && !cleanReps.length) { notes.push('no reps found'); bump('error'); }
    if (load != null && Math.abs(load) > 100) { notes.push('added weight looks wrong'); bump('warn'); }
    return { raw: raw.trim(), lineNo, nameText, exerciseId: m?.exercise?.id ?? null, score: m?.score ?? 0, perSide: false, kind, load, reps: cleanReps, times, issues: notes, level };
  }
  if (!cleanReps.length) { notes.push('no reps found'); bump('error'); }
  if (cleanReps.length !== reps.length) { notes.push('some reps missing'); bump('warn'); }
  if (load == null) { notes.push('no weight (bodyweight?)'); bump('warn'); }
  if (load != null && (load > 400 || load < 0)) { notes.push('weight looks wrong'); bump('warn'); }
  if (cleanReps.some((r) => r > 50)) { notes.push('reps > 50 — a weight read as reps?'); bump('warn'); }
  if (issues.length) bump('warn');
  notes.push(...infos);

  return {
    raw: raw.trim(),
    lineNo,
    nameText,
    exerciseId: m?.exercise?.id ?? null,
    score: m?.score ?? 0,
    perSide,
    kind,
    load,
    reps: cleanReps,
    times: [],
    issues: notes,
    level,
  };
}
