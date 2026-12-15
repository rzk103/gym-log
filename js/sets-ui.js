/**
 * Exercise blocks with their set table: one component for the live workout ("live") and for
 * the paste preview / saved-session editor ("edit"), so sets behave the same everywhere:
 *   - tap kg / reps -> number pad
 *   - every set row has a delete button (and swipe left); Undo puts it back in place
 *   - an exercise keeps one empty row when its last set is deleted
 *   - ⋯ menu: Remove exercise, Move up / down, Rest timer length
 *
 * The block's document is found from the closest [data-doc] element:
 *   data-doc="draft"  -> app.state.draft (saved on every change)
 *   data-doc="editor" -> app.ui.editor   (saved when the user taps Save)
 */

import { GROUPS, EQUIPMENT, KINDS, kindOf, holdRange } from './library.js';
import { app, actions, changes, inputs, commit, rerender, go, exById, toast, haptic, openSheet, closeSheet, updateSheet } from './core.js';
import { icon } from './icons.js';
import { openNumpad } from './numpad.js';
import { startRest, stopRest, onTick } from './rest.js';
import { fmtRest, fmtLoadValue, totalOf, exerciseOptions, exerciseSummary } from './ui.js';
import {
  addSet, previousSets, effective, toggleSet, restFor, loadOf, removeSet, restoreSet, removeBlock, restoreBlock, moveBlock,
  startStopwatch, stopStopwatch, stopwatchSeconds, rxRange, suggestedIncrement, applyIncrement, replaceExercise,
  startCountdown, countdownLeft, advanceCountdown,
} from './workout.js';
import { rxLine, libraryNow, loadLibrary, catalogOf, findCatalogMatch, resolveCatalog, nameKey } from './programs.js';
import { playSound } from './sound.js';
import { fmtHold, fmtAdded } from './stats.js';
import { validateBlock } from './editor.js';
import { fmtNum, esc, uid } from './util.js';

const PLACEHOLDER_EX = { name: 'Choose exercise', repMin: 8, repMax: 12, perSide: false, bar: 0 };

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

/** All blocks of a document. which: 'draft' | 'editor'. */
export function blocksHTML(doc, which) {
  return doc.exercises.map((b) => blockHTML(doc, b, which)).join('');
}

function blockName(b, ex) {
  if (b.exId === '__new') return `New: ${b.newName || '?'}`;
  return ex?.name || PLACEHOLDER_EX.name;
}

/** Kind of a block: its exercise's, or (new / unknown exercise in an editor) the block's own. */
const blockKind = (b, ex) => (ex ? kindOf(ex) : b.kind || 'weight_reps');

/** "+10" / "−20" / "BW" for added kg in a cell or the Previous column. */
const addedShort = (w) => (w > 0 ? `+${fmtNum(w, 2)}` : w < 0 ? `−${fmtNum(-w, 2)}` : 'BW');

function blockHTML(doc, b, which) {
  const live = which === 'draft';
  const ex = exById(b.exId);
  const exv = ex || { ...PLACEHOLDER_EX, perSide: !!b.perSide };
  const kind = blockKind(b, ex);
  const [hMin, hMax] = holdRange(exv);
  const name = blockName(b, ex);
  const v = live ? null : validateBlock(b);
  const flag = v && v.level !== 'ok';
  const done = b.sets.filter((s) => s.done).length;

  const sub = live && b.rx
    ? [exv.perSide && kind === 'weight_reps' ? 'Per side' : '', rxLine(b.rx), b.collapsed ? `${done}/${b.sets.length} sets` : ''].filter(Boolean).join(' · ')
    : live
    ? [
      exv.perSide && kind === 'weight_reps' ? 'Per side' : '',
      exv.group || '',
      kind === 'timed' ? `Hold ${fmtHold(hMin)}–${fmtHold(hMax)}${exv.eachSide ? ' each side' : ''}`
        : `${exv.repMin}–${exv.repMax} reps${kind === 'bodyweight_reps' ? ' · bodyweight' : ''}`,
      `Rest ${fmtRest(restFor(app.state, b.exId, b))}`,
      b.collapsed ? `${done}/${b.sets.length} sets` : '',
    ].filter(Boolean).join(' · ')
    : '';
  // Per-side lifts: the total of the heaviest set, under the table.
  const sideKgs = live && exv.perSide && kind === 'weight_reps'
    ? b.sets.map((x, i) => effective(app.state, b, i).kg).filter((x) => x != null) : [];
  const sideNote = sideKgs.length
    ? `<div class="side-note">Heaviest: 2 × ${fmtNum(Math.max(...sideKgs), 2)} kg (≈ ${fmtNum(totalOf(Math.max(...sideKgs), exv))} kg with the ${fmtNum(exv.bar)} kg bar)</div>` : '';
  const kgHead = kind !== 'weight_reps' ? '+kg' : exv.perSide ? 'kg/side' : 'kg';
  const amountHead = kind === 'timed' ? (live || !exv.eachSide ? 'Time' : 'Time/side') : 'Reps'; // live: "each side" is in the line above
  const gridCls = `${live ? 'live' : 'edit'}${live && kind === 'timed' ? ' timed' : ''}`;
  const prev = live ? previousSets(app.state, b.exId) : [];
  // From a program or template: the note under the target, and the "↑ 2.5 kg suggested" chip.
  const bump = live && b.rx && !b.bumped && !b.collapsed ? suggestedIncrement(app.state, b) : null;
  const extras = live && b.rx ? `${b.rx.note ? `<div class="rx-target-note">${esc(b.rx.note)}</div>` : ''}
    ${bump && b.sets.some((x) => !x.done) ? `<button class="chip-suggest" data-act="bump" data-b="${b.key}" data-inc="${bump.inc}">↑ ${fmtNum(bump.inc, 2)} kg${bump.perSide ? ' per side' : ''} suggested</button>` : ''}` : '';

  const headBtn = live
    ? `<button class="ex-name" data-act="ex-collapse" data-b="${b.key}" aria-expanded="${!b.collapsed}">
        <span class="t">${esc(name)}</span><span class="s">${esc(sub)}</span></button>`
    : `<button class="ex-name" data-act="ex-fix" data-b="${b.key}" aria-label="Exercise: ${esc(name)}. Tap to change">
        <span class="t">${esc(name)}</span>${b.raw ? `<span class="raw">${esc(b.raw)}</span>` : ''}</button>`;

  return `<section class="ex-block${flag ? ' flag' : ''}" data-doc="${which}" data-b="${b.key}">
    <div class="ex-head swipe" data-swipe="ex-del" data-b="${b.key}">
      <div class="swipe-bg">Remove</div>
      <div class="swipe-fg">
        ${headBtn}
        <button class="icon-btn" data-act="ex-menu" data-b="${b.key}" aria-label="Options for ${esc(name)}">${icon('more', 24)}</button>
      </div>
    </div>
    ${flag ? `<div class="fix">${v.level === 'error' ? 'Fix: ' : 'Check: '}${esc(v.issues.join(' · '))}</div>` : ''}
    ${extras}
    ${b.collapsed ? '' : `<div class="sets">
      <div class="set-grid ${gridCls} sets-head"><span>Set</span>${live ? '<span>Previous</span>' : ''}<span>${kgHead}</span><span>${amountHead}</span>
        ${live && kind === 'timed' ? `<span class="c" aria-label="${b.rx?.seconds ? 'Countdown' : 'Stopwatch'}">${icon('timer', 16)}</span>` : ''}
        ${live ? `<span class="c" aria-label="Done">${icon('check', 16)}</span>` : ''}<span></span></div>
      ${b.sets.map((s, i) => setRowHTML(b, s, i, exv, prev[i], live, kind, doc)).join('')}
    </div>${sideNote}
    <button class="btn-text add-set" data-act="add-set" data-b="${b.key}">${icon('plus', 20)}Add set</button>`}
  </section>`;
}

function setRowHTML(b, s, i, ex, prev, live, kind, doc) {
  const eff = live ? effective(app.state, b, i)
    : { kg: s.kg, reps: s.reps, sec: s.sec, typedKg: true, typedReps: true, typedSec: true };
  const weighted = kind === 'weight_reps';
  const kgShown = weighted ? (eff.kg == null ? '—' : fmtNum(eff.kg, 2)) : addedShort(eff.kg ?? 0);
  const kgSub = weighted ? '' : eff.kg < 0 ? 'assisted' : '';
  const prevTxt = !prev ? '–'
    : kind === 'timed' ? fmtHold(prev.t)
      : kind === 'bodyweight_reps' ? `${addedShort(prev.w || 0)} × ${prev.r}`
        : prev.side != null ? `2×${fmtNum(prev.side, 2)} × ${prev.r}` : `${loadOf(prev) ? fmtNum(loadOf(prev), 2) : 'BW'} × ${prev.r}`;
  const noKg = weighted ? s.kg != null : s.kg != null && s.kg !== 0;
  const missing = !live && noKg && (kind === 'timed' ? s.sec == null : s.reps == null);
  const counting = live && doc?.countdown?.setKey === s.key;
  const running = live && (doc?.stopwatch?.setKey === s.key || counting);
  const amrap = live && b.rx?.amrapLast && i === b.sets.length - 1 && kind !== 'timed';
  const range = rxRange(b.rx);
  const cdTxt = counting ? `${fmtHold(countdownLeft(doc))}${doc.countdown.sides > 1 ? ` ${doc.countdown.side === 1 ? 'L' : 'R'}` : ''}` : '';
  const kgLabel = weighted ? 'Weight' : 'Added weight';
  const amountCell = kind === 'timed'
    ? `<button class="cell${missing ? ' missing' : ''}${running ? ' running' : ''}" data-act="edit-time" data-b="${b.key}" data-s="${s.key}" aria-label="Time, set ${i + 1}">
        <span class="v${eff.typedSec || s.done || running ? '' : ' sug'}"${counting ? ' data-cd-live' : running ? ' data-sw-live' : ''}>${counting ? cdTxt : running ? fmtHold(stopwatchSeconds(doc)) : eff.sec ? fmtHold(eff.sec) : '—'}</span></button>`
    : `<button class="cell${missing ? ' missing' : ''}" data-act="edit-reps" data-b="${b.key}" data-s="${s.key}" aria-label="Reps, set ${i + 1}">
        <span class="v${eff.typedReps || s.done ? '' : ' sug'}">${amrap && !s.done && !eff.typedReps ? `${range ? range[0] : eff.reps}+` : eff.reps ?? '—'}</span></button>`;
  return `<div class="swipe" data-swipe="set-del" data-b="${b.key}" data-s="${s.key}">
    <div class="swipe-bg">Delete</div>
    <div class="swipe-fg set-grid ${live ? 'live' : 'edit'}${live && kind === 'timed' ? ' timed' : ''} set-row${live && s.done ? ' done' : ''}">
      <span class="set-num">${i + 1}${amrap ? `<small class="amrap-tag" aria-label="as many reps as possible">${range ? range[0] : ''}+</small>` : ''}</span>
      ${live ? `<button class="set-prev" data-act="copy-prev" data-b="${b.key}" data-s="${s.key}" ${prev ? '' : 'disabled'} aria-label="Copy previous: ${esc(prevTxt)}">${esc(prevTxt)}</button>` : ''}
      <button class="cell" data-act="edit-kg" data-b="${b.key}" data-s="${s.key}" aria-label="${kgLabel}, set ${i + 1}">
        <span class="v${eff.typedKg || s.done ? '' : ' sug'}">${esc(kgShown)}</span>${kgSub ? `<span class="t">${kgSub}</span>` : ''}</button>
      ${amountCell}
      ${live && kind === 'timed' ? `<button class="sw${running ? ' on' : ''}" data-act="${b.rx?.seconds ? 'cd' : 'sw'}" data-b="${b.key}" data-s="${s.key}" ${s.done && !running ? 'disabled' : ''}
        aria-pressed="${running}" aria-label="${running ? 'Stop' : 'Start'} ${b.rx?.seconds ? 'countdown' : 'stopwatch'}, set ${i + 1}">${icon(running ? 'stop' : 'play', 20)}</button>` : ''}
      ${live ? `<button class="tick" data-act="tick" data-b="${b.key}" data-s="${s.key}" aria-pressed="${s.done}" aria-label="Complete set ${i + 1}">${icon('check', 22)}</button>` : ''}
      <button class="set-del" data-act="set-del" data-b="${b.key}" data-s="${s.key}" aria-label="Delete set ${i + 1}">${icon('trash', 18)}</button>
    </div></div>`;
}

/* ------------------------------------------------------------------ */
/* Lookups                                                             */
/* ------------------------------------------------------------------ */

const whichOf = (el) => (el.closest?.('[data-doc]')?.dataset.doc || el.dataset?.doc) === 'editor' ? 'editor' : 'draft';
const docFor = (which) => (which === 'editor' ? app.ui.editor : app.state.draft);

function find(el) {
  const which = whichOf(el);
  const doc = docFor(which);
  const b = doc?.exercises.find((x) => x.key === el.dataset.b);
  const i = b ? b.sets.findIndex((x) => x.key === el.dataset.s) : -1;
  const ex = b ? exById(b.exId) || { ...PLACEHOLDER_EX, perSide: !!b.perSide, kind: b.kind, name: blockName(b, null) } : null;
  return { which, live: which === 'draft', doc, b, i, s: b?.sets[i], ex, kind: b ? blockKind(b, exById(b.exId)) : 'weight_reps' };
}

/** Persist the live workout (the editors are saved with their Save button). */
function save(which) { if (which === 'draft') commit(); }

/* ------------------------------------------------------------------ */
/* Sets                                                                */
/* ------------------------------------------------------------------ */

actions['ex-collapse'] = (el) => {
  const { b, which } = find(el);
  b.collapsed = !b.collapsed;
  save(which);
  rerender();
};

actions['add-set'] = (el) => {
  const { doc, b, which, live } = find(el);
  if (live) addSet(doc, b.key);
  else {
    // Editors: the new set starts at the previous set's weight, reps still to fill in.
    const last = b.sets[b.sets.length - 1];
    b.sets.push({ key: uid(), kg: last?.kg ?? null, reps: null, sec: null, done: true });
  }
  save(which);
  haptic(5);
  rerender();
};

actions['copy-prev'] = (el) => {
  const { b, s, i, which } = find(el);
  const prev = previousSets(app.state, b.exId)[i];
  if (!prev) return;
  s.kg = loadOf(prev);
  s.reps = prev.r ?? null;
  s.sec = prev.t ?? null;
  save(which);
  haptic(5);
  rerender();
};

actions.tick = (el) => {
  const { doc, b, s, ex, which } = find(el);
  if (doc.stopwatch?.setKey === s.key) stopStopwatch(doc); // ✓ while holding: stop and complete
  const res = toggleSet(app.state, doc, b.key, s.key);
  if (res.error) return toast(res.error);
  save(which);
  if (res.done) {
    haptic(10);
    startRest(restFor(app.state, b.exId, b), b.exId);
  } else if (doc.rest?.exId === b.exId) stopRest();
  rerender();
  if (res.done && ex && b.sets.every((x) => x.done)) toast(`${ex.name} done`);
};

function kgStep(ex) {
  const st = app.state.settings;
  return (ex.perSide ? st.sideStep : ex.equip === 'dumbbell' ? st.dumbbellStep : st.weightStep) || 2.5;
}

function openKgPad(el) {
  const { b, s, i, ex, which, live, kind } = find(el);
  const placeholder = live ? effective(app.state, b, i).kg ?? 0 : b.sets[i - 1]?.kg ?? 0;
  if (kind !== 'weight_reps') return openAddedPad(el, placeholder);
  openNumpad({
    title: `${ex.name} · Set ${i + 1}`,
    label: ex.perSide ? `kg per side (bar ${fmtNum(ex.bar)} kg)` : ex.equip === 'dumbbell' ? 'kg per dumbbell' : 'kg',
    unit: ex.perSide ? 'kg/side' : 'kg',
    value: s.kg, placeholder,
    steps: [-kgStep(ex), kgStep(ex)],
    decimals: true,
    hint: ex.perSide ? (n) => `2 × ${fmtNum(n, 2)} kg ≈ ${fmtNum(totalOf(n, ex))} kg total` : null,
    onCommit: (v) => { if (v !== s.kg) { s.kg = v; if (b.parseIssues) b.parseIssues = []; save(which); rerender(); } },
    next: { label: 'Reps', run: () => actions['edit-reps'](el) },
  });
}

function openRepsPad(el) {
  const { b, s, i, ex, which, live } = find(el);
  const placeholder = live ? effective(app.state, b, i).reps ?? ex.repMin : b.sets[i - 1]?.reps ?? ex.repMin ?? 8;
  const nextSet = b.sets[i + 1];
  const r = rxRange(b.rx);
  openNumpad({
    title: `${ex.name} · Set ${i + 1}`,
    label: r ? `Target ${r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`} reps${b.rx.amrapLast && i === b.sets.length - 1 ? ', as many as you can' : ''}` : `Target ${ex.repMin}–${ex.repMax} reps`,
    unit: 'reps',
    value: s.reps, placeholder,
    steps: [-1, 1],
    decimals: false,
    onCommit: (v) => { if (v !== s.reps) { s.reps = v == null ? null : Math.round(v); if (b.parseIssues) b.parseIssues = []; save(which); rerender(); } },
    next: live
      ? (s.done ? null : { label: 'Complete set', primary: 'Complete set', run: () => { closeSheet(); actions.tick(document.querySelector(`.tick[data-s="${s.key}"]`)); } })
      : (nextSet ? { label: 'Next set', primary: 'Next set', run: () => actions['edit-kg'](document.querySelector(`.cell[data-act="edit-kg"][data-s="${nextSet.key}"]`)) } : null),
  });
}

/** Bodyweight / timed: added kg (bodyweight: ± for assisted). */
function openAddedPad(el, placeholder) {
  const { b, s, i, ex, which, kind } = find(el);
  const bw = kind === 'bodyweight_reps';
  openNumpad({
    title: `${ex.name} · Set ${i + 1}`,
    label: bw ? 'Added kg (belt) · ± for assisted' : 'Added kg (vest, plate)',
    unit: 'kg',
    value: s.kg, placeholder,
    steps: [-2.5, 2.5],
    decimals: true,
    allowNegative: bw,
    hint: (n) => (n ? fmtAdded(n) : 'Bodyweight only'),
    onCommit: (v) => { if (v !== s.kg) { s.kg = v; if (b.parseIssues) b.parseIssues = []; save(which); rerender(); } },
    next: kind === 'timed' ? { label: 'Time', run: () => actions['edit-time'](el) } : { label: 'Reps', run: () => actions['edit-reps'](el) },
  });
}

/** Timed sets: time held, typed as m:ss from the right (4 5 -> 0:45, 1 0 0 -> 1:00). */
function openTimePad(el) {
  const { b, s, i, ex, which, live } = find(el);
  const [lo, hi] = holdRange(ex);
  const placeholder = live ? effective(app.state, b, i).sec ?? lo : b.sets[i - 1]?.sec ?? lo;
  const nextSet = b.sets[i + 1];
  openNumpad({
    title: `${ex.name} · Set ${i + 1}`,
    label: `Time${ex.eachSide ? ' per side' : ''}, m:ss · target ${fmtHold(lo)}–${fmtHold(hi)}`,
    mode: 'duration',
    value: s.sec, placeholder,
    steps: [-10, -5, 5, 10],
    onCommit: (v) => { if (v !== s.sec) { s.sec = v; if (b.parseIssues) b.parseIssues = []; save(which); rerender(); } },
    next: live
      ? (s.done ? null : { label: 'Complete set', primary: 'Complete set', run: () => { closeSheet(); actions.tick(document.querySelector(`.tick[data-s="${s.key}"]`)); } })
      : (nextSet ? { label: 'Next set', primary: 'Next set', run: () => actions['edit-kg'](document.querySelector(`.cell[data-act="edit-kg"][data-s="${nextSet.key}"]`)) } : null),
  });
}

/** Focus ring on the cell the pad is editing; scroll it above the pad. */
function markEditing(act, setKey) {
  requestAnimationFrame(() => {
    const cell = document.querySelector(`.cell[data-act="${act}"][data-s="${setKey}"]`);
    if (!cell) return;
    document.querySelectorAll('.cell.is-editing').forEach((c) => c.classList.remove('is-editing'));
    cell.classList.add('is-editing');
    const panel = document.querySelector('#sheet .sheet-panel');
    const top = panel ? panel.getBoundingClientRect().top : innerHeight;
    const r = cell.getBoundingClientRect();
    const barBottom = document.getElementById('wbar')?.getBoundingClientRect().bottom ?? 0;
    if (r.bottom > top - 16) scrollBy({ top: r.bottom - top + 24, behavior: 'smooth' });
    else if (r.top < barBottom + 8) scrollBy({ top: r.top - barBottom - 16, behavior: 'smooth' });
  });
}
const withMark = (act, open) => (el, ...rest) => { open(el, ...rest); const { s } = find(el); if (s) markEditing(act, s.key); };

actions['edit-kg'] = withMark('edit-kg', openKgPad);
actions['edit-reps'] = withMark('edit-reps', openRepsPad);
actions['edit-time'] = (el) => {
  const { doc, s } = find(el);
  if (doc?.stopwatch?.setKey === s.key) return actions.sw(el); // tapping the running time stops it
  if (doc?.countdown?.setKey === s.key) return actions.cd(el);
  openTimePad(el);
  markEditing('edit-time', s.key);
};

/** Start / stop the stopwatch of a timed set. Stopping fills the time; ✓ completes the set. */
actions.sw = (el) => {
  const { doc, b, s, which } = find(el);
  if (!s || which !== 'draft') return;
  if (doc.stopwatch?.setKey === s.key) {
    const res = stopStopwatch(doc);
    haptic([10, 40, 10]);
    save(which);
    rerender();
    if (res) toast(`Held ${fmtHold(res.sec)}. Tap ✓ to complete the set`);
    return;
  }
  if (doc.rest) stopRest();
  startStopwatch(doc, b.key, s.key);
  haptic(10);
  save(which);
  rerender();
};

// Live time on the running stopwatch (the start time is saved, so it survives a reload).
onTick(() => {
  const el = document.querySelector('[data-sw-live]');
  if (el && app.state.draft?.stopwatch) el.textContent = fmtHold(stopwatchSeconds(app.state.draft));
});

/**
 * ▶ on a prescribed hold: count down from the target (the typed time, else the target). At 0 it
 * vibrates and ticks the set; "each side" runs twice with a "Switch sides" cue. ■ stops it.
 */
actions.cd = (el) => {
  const { doc, b, s, i, which } = find(el);
  if (!s || which !== 'draft') return;
  if (doc.countdown?.setKey === s.key) {
    doc.countdown = null;
    save(which);
    rerender();
    return toast('Countdown stopped');
  }
  const total = effective(app.state, b, i).sec || b.rx?.seconds;
  if (!(total > 0)) return toast('Enter a time first');
  if (doc.rest) stopRest();
  startCountdown(doc, b.key, s.key, total, b.rx?.perSide ? 2 : 1);
  haptic(10);
  save(which);
  rerender();
};

function countdownTick() {
  const w = app.state.draft;
  if (!w?.countdown) return;
  const { blockKey } = w.countdown;
  const res = advanceCountdown(app.state, w);
  if (res === 'switch') {
    haptic([200, 100, 200]);
    playSound('warn', app.state.settings.restSound?.volume ?? 0.8);
    toast('Switch sides');
    commit();
    return rerender();
  }
  if (res === 'done') {
    const b = w.exercises.find((x) => x.key === blockKey);
    haptic([250, 120, 250]);
    commit();
    if (b) startRest(restFor(app.state, b.exId, b), b.exId);
    rerender();
    return toast('Hold done');
  }
  const el = document.querySelector('[data-cd-live]');
  if (el) el.textContent = `${fmtHold(countdownLeft(w))}${w.countdown.sides > 1 ? ` ${w.countdown.side === 1 ? 'L' : 'R'}` : ''}`;
}
onTick(countdownTick);
document.addEventListener('visibilitychange', () => { if (!document.hidden) countdownTick(); });

/** "↑ 2.5 kg suggested": adds the step to every unticked set of the exercise. */
actions.bump = (el) => {
  const { b, which } = find(el);
  if (!b) return;
  applyIncrement(app.state, b, Number(el.dataset.inc));
  save(which);
  haptic(5);
  rerender();
  toast(`Added ${fmtNum(Number(el.dataset.inc), 2)} kg to the sets left`);
};

/** Delete a set (button or swipe), with an Undo that puts it back exactly. */
actions['set-del'] = (el) => {
  const { doc, b, s, which } = find(el);
  if (!s) return;
  if (doc.stopwatch?.setKey === s.key) doc.stopwatch = null;
  if (doc.countdown?.setKey === s.key) doc.countdown = null;
  const undo = removeSet(doc, b.key, s.key);
  save(which);
  haptic(10);
  rerender();
  toast('Set removed', {
    undo: () => {
      const d = docFor(which);
      if (d && restoreSet(d, undo)) { save(which); rerender(); }
    },
  });
};

/* ------------------------------------------------------------------ */
/* Exercises                                                           */
/* ------------------------------------------------------------------ */

function deleteBlock(el) {
  const { doc, b, ex, which } = find(el);
  if (!b) return;
  const undo = removeBlock(doc, b.key);
  save(which);
  haptic(10);
  rerender();
  toast(`${ex?.name || 'Exercise'} removed`, {
    undo: () => {
      const d = docFor(which);
      if (d && restoreBlock(d, undo)) { save(which); rerender(); }
    },
  });
}
actions['ex-del'] = deleteBlock;
actions['ex-remove'] = (el) => { closeSheet(); deleteBlock(el); };

actions['ex-menu'] = (el) => {
  const { b, ex, which, live, doc } = find(el);
  const real = exById(b.exId);
  const rest = restFor(app.state, b.exId, b);
  const idx = doc.exercises.indexOf(b);
  const d = `data-doc="${which}" data-b="${b.key}"`;
  // The common rest lengths; an exercise's own other value (e.g. 0:45) is added so it stays visible.
  const rests = [...new Set([60, 90, 120, 180, rest])].sort((x, y) => x - y);
  const row = (cls, attrs, ic, title, sub = '') => `<button class="li${cls}" ${attrs}><span class="li-icon">${icon(ic, 24)}</span>
    <div class="li-main"><div class="li-title">${title}</div>${sub ? `<div class="li-sub">${sub}</div>` : ''}</div></button>`;
  openSheet(`<div class="sheet-title">${esc(ex.name)}</div>
    ${real ? `<div class="section-title" style="margin-top:0">Rest timer</div>
    <div class="seg" role="radiogroup" aria-label="Rest timer" style="margin-top:0">${rests.map((sec) => `<button class="${sec === rest ? 'on' : ''}" role="radio" aria-checked="${sec === rest}" data-act="ex-rest" ${d} data-sec="${sec}">${fmtRest(sec)}</button>`).join('')}</div>` : ''}
    <div class="list" style="margin-top:16px">
      ${row(idx === 0 ? ' disabled' : '', `data-act="ex-move" ${d} data-d="-1"`, 'arrowUp', 'Move up')}
      ${row(idx === doc.exercises.length - 1 ? ' disabled' : '', `data-act="ex-move" ${d} data-d="1"`, 'arrowDown', 'Move down')}
      ${live ? row('', `data-act="ex-replace" ${d}`, 'swap', 'Replace exercise') : row('', `data-act="ex-fix" ${d}`, 'repeat', 'Change exercise')}
      ${real ? `<a class="li" href="#exercise/${real.id}" data-act="sheet-nav"><span class="li-icon">${icon('sliders', 24)}</span>
        <div class="li-main"><div class="li-title">Exercise settings</div><div class="li-sub">${esc(exerciseSummary(real))}</div></div></a>` : ''}
    </div>
    <div class="list" style="margin-top:12px">${row(' danger', `data-act="ex-remove" ${d}`, 'trash', 'Remove exercise')}</div>`, { label: `${ex.name} options` });
};

actions['sheet-nav'] = (el) => { closeSheet(); go(el.getAttribute('href')); };

actions['ex-rest'] = (el) => {
  const { b, which } = find(el);
  const ex = exById(b.exId);
  const sec = Number(el.dataset.sec);
  // A program's rest is for this workout only; otherwise it is the exercise's own rest.
  if (b.rest != null && which === 'draft') { b.rest = sec; commit(); closeSheet(); rerender(); return toast(`Rest this workout: ${fmtRest(sec)}`); }
  ex.rest = sec;
  commit();
  closeSheet();
  rerender();
  toast(`Rest for ${ex.name}: ${fmtRest(ex.rest)}`);
};

/* ------------------------------------------------------------------ */
/* Replace exercise (live workout)                                     */
/* ------------------------------------------------------------------ */

/** Similar first (catalog entries with the same movement pattern, then your exercises in the same
 *  muscle group), then the whole library, filtered by the search box. */
function replaceList(b, q = '') {
  const lib = libraryNow();
  const cur = exById(b.exId);
  const st = app.state;
  const seen = new Set([b.exId]);
  const similar = [];
  const cat = lib ? catalogOf(st, lib, { exId: b.exId }) : null;
  if (cat && lib) {
    for (const [key, c] of Object.entries(lib.exercises)) {
      if (c.pattern !== cat.pattern || c === cat) continue;
      const mine = findCatalogMatch(st.exercises, lib, key);
      const id = mine ? mine.id : `cat:${key}`;
      if (seen.has(id)) continue;
      seen.add(id);
      similar.push({ id, name: mine ? mine.name : c.name, sub: mine ? mine.group : `${c.equipment[0].toUpperCase()}${c.equipment.slice(1)} · new to your library` });
    }
  }
  for (const e of st.exercises) if (cur && e.group === cur.group && !seen.has(e.id)) { seen.add(e.id); similar.push({ id: e.id, name: e.name, sub: e.group }); }
  const k = nameKey(q);
  const match = (x) => !k || nameKey(x.name).includes(k);
  const all = st.exercises.filter((e) => e.id !== b.exId && match(e) && (!similar.some((x) => x.id === e.id) || k))
    .sort((x, y) => x.name.localeCompare(y.name)).map((e) => ({ id: e.id, name: e.name, sub: e.group }));
  const item = (x) => `<button class="li" data-act="rep-pick" data-doc="draft" data-b="${b.key}" data-ex="${esc(x.id)}">
      <div class="li-main"><div class="li-title">${esc(x.name)}</div>${x.sub ? `<div class="li-sub">${esc(x.sub)}</div>` : ''}</div></button>`;
  const sim = k ? similar.filter(match) : similar;
  return `${sim.length ? `<div class="section-title">Similar</div><div class="list">${sim.map(item).join('')}</div>` : ''}
    <div class="section-title">${k ? 'Matches' : 'All exercises'}</div>
    ${all.length ? `<div class="list">${all.map(item).join('')}</div>` : '<p class="empty">No exercise with that name.</p>'}`;
}

actions['ex-replace'] = (el) => {
  const { b, ex } = find(el);
  closeSheet();
  const open = () => openSheet(`<div class="sheet-title">Replace ${esc(ex.name)}</div>
    <p class="muted small">Keeps ${b.sets.length} set${b.sets.length === 1 ? '' : 's'} and the rest time; weight and reps start empty.</p>
    <input class="input" type="search" placeholder="Search exercises" data-input="rep-search" data-doc="draft" data-b="${b.key}" autocomplete="off" aria-label="Search exercises">
    <div id="rep-list">${replaceList(b)}</div>`, { label: `Replace ${ex.name}`, tall: true });
  if (libraryNow()) open(); else loadLibrary().then(open, open);
};
inputs['rep-search'] = (el) => {
  const { b } = find(el);
  const box = document.getElementById('rep-list');
  if (b && box) box.innerHTML = replaceList(b, el.value);
};
actions['rep-pick'] = (el) => {
  const { doc, b, ex } = find(el);
  if (!b) return;
  let exId = el.dataset.ex;
  if (exId.startsWith('cat:')) exId = resolveCatalog(app.state, libraryNow(), exId.slice(4), b.rx || {}).exId;
  const before = ex.name;
  replaceExercise(app.state, doc, b.key, exId);
  commit();
  closeSheet();
  rerender();
  toast(`Replaced ${before} → ${exById(exId)?.name}`);
};

actions['ex-move'] = (el) => {
  const { doc, b, which } = find(el);
  closeSheet();
  if (moveBlock(doc, b.key, Number(el.dataset.d))) { save(which); rerender(); }
};

/* Editors: choose / name the exercise of a block (e.g. a pasted line the parser didn't know). */
function fixSheetHTML(b) {
  const isNew = b.exId === '__new';
  const d = `data-doc="editor" data-b="${b.key}"`;
  return `<div class="sheet-title">Exercise</div>
    ${b.raw ? `<div class="raw-line">${esc(b.raw)}</div>` : ''}
    <label class="label" for="fx-ex">Exercise</label>
    <select class="input" id="fx-ex" data-change="fx-ex" ${d}>${exerciseOptions(b.exId, { allowNew: true, newName: b.newName })}</select>
    ${isNew ? `<label class="label" for="fx-name">New exercise name</label>
      <input class="input" id="fx-name" data-input="fx-name" ${d} value="${esc(b.newName)}" autocomplete="off">
      <div class="label">Muscle group</div>
      <div class="chips">${GROUPS.map((g) => `<button class="chip${g === b.newGroup ? ' on' : ''}" data-act="fx-group" ${d} data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>
      <div class="label">Type</div>
      <div class="chips">${Object.entries(KINDS).map(([k, l]) => `<button class="chip${k === (b.kind || 'weight_reps') ? ' on' : ''}" data-act="fx-kind" ${d} data-k="${k}">${esc(l)}</button>`).join('')}</div>
      ${(b.kind || 'weight_reps') === 'weight_reps' ? `<label class="check-row"><input type="checkbox" data-change="fx-side" ${d}${b.perSide ? ' checked' : ''}> Weight is per side (plates)</label>` : ''}
      ${b.kind === 'timed' ? `<label class="check-row"><input type="checkbox" data-change="fx-each" ${d}${b.eachSide ? ' checked' : ''}> Time is per side (each side)</label>` : ''}` : ''}
    <button class="btn btn-primary" style="margin-top:24px" data-act="sheet-close">Done</button>`;
}

actions['ex-fix'] = (el) => {
  const { b } = find(el);
  if (!b) return;
  if (b.parseIssues.length) b.parseIssues = []; // the user has looked at it: drop the parser's "check" note
  openSheet(fixSheetHTML(b), { label: 'Exercise', onClose: () => rerender() });
};
const editorBlock = (el) => app.ui.editor?.exercises.find((x) => x.key === el.dataset.b);
changes['fx-ex'] = (el) => {
  const b = editorBlock(el);
  b.exId = el.value;
  const ex = exById(b.exId);
  if (ex) { b.perSide = !!ex.perSide; b.kind = kindOf(ex); }
  updateSheet(fixSheetHTML(b));
};
inputs['fx-name'] = (el) => { editorBlock(el).newName = el.value; };
actions['fx-group'] = (el) => {
  editorBlock(el).newGroup = el.dataset.g;
  el.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === el));
};
changes['fx-side'] = (el) => { editorBlock(el).perSide = el.checked; };
changes['fx-each'] = (el) => { editorBlock(el).eachSide = el.checked; };
actions['fx-kind'] = (el) => {
  const b = editorBlock(el);
  b.kind = el.dataset.k;
  if (b.kind !== 'weight_reps') b.perSide = false;
  updateSheet(fixSheetHTML(b));
};
