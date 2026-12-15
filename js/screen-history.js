/**
 * History (grouped by week) and the session report.
 */

import { app, actions, rerender, go, exById, withUndo, copyText, toast } from './core.js';
import { icon } from './icons.js';
import { head } from './ui.js';
import { buildReport, reportText, weekInProgress, signed, sessionTitle, sessionSummary } from './report.js';
import { sortedSessions, fmtSetShort, fmtHold } from './stats.js';
import { MAJOR_GROUPS } from './library.js';
import { CARDIO_TYPES, RUN_TYPES, SWIM_STYLES, cardioDate, cardioTime, fmtDuration, paceText, distanceText, easyRunTooHard } from './cardio.js';
import { TYPE_ICON } from './screen-cardio.js';
import { weekLoadHTML } from './week-ui.js';
import { openChangeSheet } from './screen-template.js';
import { today, fmtDate, fmtNum, fmtInt, esc, weekStart, addDays } from './util.js';

/* ================================================================== */
/* History                                                             */
/* ================================================================== */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function weekLabel(ws) {
  const thisWeek = weekStart(today());
  if (ws === thisWeek) return 'This week';
  if (ws === addDays(thisWeek, -7)) return 'Last week';
  const we = addDays(ws, 6);
  const [, m1, d1] = ws.split('-').map(Number), [, m2, d2] = we.split('-').map(Number);
  return m1 === m2 ? `${d1}–${d2} ${MONTHS[m2 - 1]}` : `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]}`;
}

const FILTERS = { all: 'All', gym: 'Gym', mobility: 'Mobility', run: 'Run', swim: 'Swim', golf: 'Golf' };

/** Gym sessions and cardio in one list, newest first. Each item: { kind, date, sortKey, data }. */
function timeline(filter = 'all') {
  const items = [];
  if (filter === 'all' || filter === 'gym' || filter === 'mobility') {
    for (const s of app.state.sessions) {
      if (filter !== 'all' && (s.kind === 'mobility') !== (filter === 'mobility')) continue;
      const t = s.startedAt || s.createdAt;
      items.push({ kind: 'gym', date: s.date, sortKey: `${s.date}T${t ? new Date(t).toTimeString().slice(0, 8) : '12:00:00'}`, data: s });
    }
  }
  for (const c of app.state.cardio || []) {
    if (filter === 'all' || filter === c.type) items.push({ kind: c.type, date: cardioDate(c), sortKey: `${c.startLocal}:00`, data: c });
  }
  return items.sort((x, y) => (x.sortKey < y.sortKey ? 1 : x.sortKey > y.sortKey ? -1 : 0));
}

function rowHTML({ swipe, id, href, iconName, title, sub, date, badge }) {
  return `<div class="swipe" data-swipe="${swipe}" data-id="${id}"><div class="swipe-bg">${icon('trash', 20)}Delete</div>
    <div class="swipe-fg"><a class="li hist-row" href="${href}">
      <span class="type-tile">${icon(iconName, 22)}</span>
      <div class="li-main"><div class="li-title">${esc(title)}</div><div class="li-sub">${esc(sub) || '–'}</div></div>
      <span class="hist-meta"><span>${esc(date)}</span>${badge || ''}</span>
    </a></div></div>`;
}

/** "25 min · 17 of 18 holds and drills" */
const mobilitySummary = (rep) => [rep.durationMin ? `${rep.durationMin} min` : null, `${rep.totalSets} of ${rep.setsPlanned} holds and drills`].filter(Boolean).join(' · ');

function gymRowHTML(s) {
  const rep = buildReport(app.state, s);
  return rowHTML({
    swipe: 'session-del', id: s.id, href: `#report/${s.id}`, iconName: rep.mobility ? 'mobility' : 'dumbbell',
    title: sessionTitle(app.state, s), sub: rep.mobility ? mobilitySummary(rep) : sessionSummary(rep), date: fmtDate(s.date),
    badge: rep.prCount ? `<span class="badge better">▲ ${rep.prCount} PR</span>` : '',
  });
}

function cardioRowHTML(c) {
  const title = c.type === 'run' ? ['Run', RUN_TYPES[c.run?.sessionType]] : c.type === 'golf' ? ['Golf', distanceText(c)] : [CARDIO_TYPES[c.type]];
  const sub = c.type === 'run' ? [distanceText(c), paceText(c), c.avgHr ? `${c.avgHr} bpm` : null]
    : c.type === 'swim' ? [c.swim?.distanceM != null ? `${fmtInt(c.swim.distanceM)} m` : null, paceText(c), c.swim?.swolf ? `SWOLF ${c.swim.swolf}` : null]
      : [c.golf?.walked == null ? null : c.golf.walked ? 'Walked' : 'Cart', c.durationSec ? fmtDuration(c.durationSec) : null, c.golf?.steps ? `${fmtInt(c.golf.steps)} steps` : null];
  if (c.type !== 'golf' && !sub.filter(Boolean).length && c.durationSec) sub.push(fmtDuration(c.durationSec));
  const laps = c.swim?.laps != null && !Number.isInteger(c.swim.laps);
  return rowHTML({
    swipe: 'cardio-del', id: c.id, href: `#cardio/${c.id}`, iconName: TYPE_ICON[c.type],
    title: title.filter(Boolean).join(' · '), sub: sub.filter(Boolean).join(' · '), date: fmtDate(cardioDate(c)),
    badge: easyRunTooHard(c) ? '<span class="badge warn">⚠ HR</span>' : laps ? '<span class="badge warn">⚠ Laps</span>' : '',
  });
}

const itemHTML = (it) => (it.kind === 'gym' ? gymRowHTML(it.data) : cardioRowHTML(it.data));

export function renderHistory() {
  const filter = FILTERS[app.ui.historyFilter] ? app.ui.historyFilter : 'all';
  const items = timeline(filter);
  const total = timeline().length;
  const $app = document.getElementById('app');
  const filters = `<div class="filter-row" role="radiogroup" aria-label="Show">${Object.entries(FILTERS).map(([k, label]) =>
    `<button class="${k === filter ? 'on' : ''}" role="radio" aria-checked="${k === filter}" data-act="history-filter" data-v="${k}">${label}</button>`).join('')}</div>`;
  if (!total) {
    $app.innerHTML = `${head({ title: 'History' })}<p class="empty">Nothing logged yet.</p><a class="btn btn-primary" href="#train">Start workout</a>`;
    return;
  }
  const weeks = new Map();
  for (const it of items) {
    const ws = weekStart(it.date);
    if (!weeks.has(ws)) weeks.set(ws, []);
    weeks.get(ws).push(it);
  }
  const noun = ['all', 'gym', 'mobility'].includes(filter) ? 'session' : FILTERS[filter].toLowerCase();
  $app.innerHTML = `${head({ title: 'History' })}
    ${filters}
    ${items.length ? [...weeks].map(([ws, list]) =>
      `<div class="week-head"><span>${weekLabel(ws)}</span><span class="faint">${list.length} ${noun}${list.length === 1 ? '' : noun.endsWith('h') ? 'es' : 's'}</span></div>
        <div class="list">${list.map(itemHTML).join('')}</div>`).join('')
      + '<p class="t-footnote hist-foot">Swipe a session left to delete it.</p>'
    : `<p class="empty">No ${FILTERS[filter].toLowerCase()} sessions yet.</p>`}`;
}

actions['history-filter'] = (el) => { app.ui.historyFilter = el.dataset.v; rerender(); };

actions['session-del'] = (row) => {
  const s = app.state.sessions.find((x) => x.id === row.dataset.id);
  withUndo('Session removed', () => {
    app.state.sessions = app.state.sessions.filter((x) => x.id !== s.id);
  });
};

/* ================================================================== */
/* Report                                                              */
/* ================================================================== */

const DELTA = {
  up: (p) => `<span class="delta up">▲ ${fmtNum(Math.abs(p), 0)} %</span>`,
  down: (p) => `<span class="delta down">▼ ${fmtNum(Math.abs(p), 0)} %</span>`,
  same: () => '<span class="delta same">=</span>',
};
const STATUS = { ok: ['On target', 'better'], low: ['⚠ Low', 'warn-text'], high: ['High', 'muted'] };

export function renderReport(id) {
  const $app = document.getElementById('app');
  const session = app.state.sessions.find((s) => s.id === id);
  if (!session) { $app.innerHTML = `${head({ title: 'Not found', back: { href: '#history', label: 'History' } })}`; return; }
  const rep = buildReport(app.state, session);
  const wk = rep.weekly;
  const soFar = weekInProgress(wk, today()) ? ' so far' : '';
  const open = app.ui.reportOpen || (app.ui.reportOpen = new Set());
  if (rep.mobility) { renderMobilityReport(id, session, rep); return; }
  const vol = rep.totalVolume >= 10000 ? `${fmtNum(rep.totalVolume / 1000, 1)}<small>t</small>` : `${Math.round(rep.totalVolume)}<small>kg</small>`;

  $app.innerHTML = `
    <div class="nav-row"><a class="nav-back" href="#history">${icon('chevronLeft', 24)}History</a></div>
    <div class="t-caption">${fmtDate(session.date, true)} · ${rep.exercises.length} exercise${rep.exercises.length === 1 ? '' : 's'}</div>
    <h1 class="report-title">${esc(sessionTitle(app.state, session))}</h1>
    <div class="stats">
      <div class="stat"><div class="v">${rep.durationMin != null ? `${rep.durationMin}<small>min</small>` : '–'}</div><div class="l">Duration</div></div>
      <div class="stat"><div class="v">${rep.totalSets}</div><div class="l">Sets</div></div>
      ${!rep.totalVolume && rep.totalTut
        ? `<div class="stat"><div class="v">${fmtHold(rep.totalTut)}</div><div class="l">Under tension</div></div>`
        : `<div class="stat"><div class="v">${vol}</div><div class="l">Volume</div></div>`}
      <div class="stat"><div class="v${rep.prCount ? ' better' : ''}">${rep.prCount}</div><div class="l">PRs</div></div>
    </div>
    <button class="btn btn-secondary" style="margin-top:12px" data-act="copy-report" data-id="${id}">${icon('copy', 20)}Copy report</button>

    <div class="section-title">Exercises</div>
    <div class="list">
    ${rep.exercises.map((x, i) => {
      const isOpen = open.has(`${id}:${i}`);
      const delta = x.cmp ? DELTA[x.cmp.trend](x.cmp.pct) : x.advice.kind === 'mobility' ? '' : '<span class="delta faint">New</span>';
      const adv = x.advice;
      return `<button class="rep-row" data-act="rep-toggle" data-k="${id}:${i}" aria-expanded="${isOpen}">
        <div class="rep-line"><span class="name">${esc(x.ex.name)}${x.prs.list.length ? `<span class="pr-badge">PR${x.prs.list.length > 1 ? ` ×${x.prs.list.length}` : ''}</span>` : ''}</span>${delta}</div>
        <div class="rep-line"><span class="best">Best ${esc(fmtSetShort(x.best, x.ex))} · ${x.stats.sets} set${x.stats.sets === 1 ? '' : 's'}</span>
          <span class="advice ${adv.kind}"><b>${esc(adv.short)}</b></span></div>
        ${isOpen ? `<div class="rep-detail">
          ${esc(x.setsText)}<br>
          ${x.kind === 'timed' ? `Time under tension ${fmtHold(x.stats.tut)}` : `Volume ${Math.round(x.stats.volume)} kg${x.kind === 'bodyweight_reps' ? ` (body weight ${fmtNum(rep.bodyWeight)} kg + added)` : ''}`}${x.cmp ? ` · last time ${fmtDate(x.cmp.prevDate)}: ${esc(x.cmp.prevSets)}` : ' · first time logged'}<br>
          ${x.prs.list.map((p) => `<span class="better">▲ PR</span> ${esc(p)}<br>`).join('')}
          ${esc(adv.text)}</div>` : ''}
      </button>`;
    }).join('')}
    </div>

    ${weekLoadHTML(session.date, `
      <div class="section-title">Hard sets per muscle<span class="count">target 8–12</span></div>
      <div class="list bars">${wk.groups.map((g) => {
        const max = 16;
        return `<div class="bar-row"><span>${esc(g.group)}</span>
          <span class="bar-track"><span class="target" style="left:${(8 / max) * 100}%;width:${(4 / max) * 100}%"></span>
            <span class="fill${g.status === 'ok' ? ' ok' : ''}" style="width:${Math.min(100, (g.sets / max) * 100)}%"></span></span>
          <span style="text-align:right;font-weight:600">${g.sets}</span><span class="st ${STATUS[g.status][1]}">${STATUS[g.status][0]}</span></div>`;
      }).join('')}
      ${wk.otherGroups.map((g) => `<div class="bar-row"><span class="muted">${esc(g.group)}</span><span></span><span style="text-align:right">${g.sets}</span><span class="st faint">No target</span></div>`).join('')}</div>
      ${wk.legWarning ? `<div class="warn-note rounded">${icon('alert', 18)}Legs trained ${wk.legDays}× this week${soFar}. Aim for 2.</div>` : ''}`)}

    ${rep.bw.avg7 != null ? `<div class="section-title">Body weight</div>
      <div class="list"><a class="li" href="#body"><div class="li-main"><div class="li-title">${fmtNum(rep.bw.avg7)} kg <span class="muted small">7-day average${rep.bw.change != null ? ` · ${signed(rep.bw.change)} kg vs last week` : ''}</span></div>
      <div class="li-sub wrap">${esc(rep.bw.rule.text)}</div></div></a></div>` : ''}

    <div class="list" style="margin-top:24px">
      <button class="li" data-act="report-template" data-id="${id}"><span class="li-icon">${icon('template', 20)}</span><div class="li-main"><div class="li-title">Save as template</div></div></button>
      <a class="li" href="#edit/${id}" data-act="edit-session" data-id="${id}"><span class="li-icon">${icon('pencil', 20)}</span><div class="li-main"><div class="li-title">Edit workout</div></div></a>
      <button class="li danger" data-act="report-delete" data-id="${id}"><span class="li-icon">${icon('trash', 20)}</span><div class="li-main"><div class="li-title">Delete workout</div></div></button>
    </div>`;
  if (app.ui.pendingChange?.sessionId === id) openChangeSheet();
}

/** Mobility session report (spec B10): duration and holds/drills done; no PR or advice blocks. */
function renderMobilityReport(id, session, rep) {
  document.getElementById('app').innerHTML = `
    <div class="nav-row"><a class="nav-back" href="#history">${icon('chevronLeft', 24)}History</a></div>
    <div class="t-caption">${fmtDate(session.date, true)} · Mobility</div>
    <h1 class="report-title">${esc(sessionTitle(app.state, session))}</h1>
    <div class="stats">
      <div class="stat"><div class="v">${rep.durationMin != null ? `${rep.durationMin}<small>min</small>` : '–'}</div><div class="l">Duration</div></div>
      <div class="stat"><div class="v">${rep.totalSets}<small>/ ${rep.setsPlanned}</small></div><div class="l">Holds &amp; drills</div></div>
      <div class="stat"><div class="v">${rep.exercises.length}</div><div class="l">Exercises</div></div>
    </div>
    <button class="btn btn-secondary" style="margin-top:12px" data-act="copy-report" data-id="${id}">${icon('copy', 20)}Copy report</button>
    <div class="section-title">Done</div>
    <div class="list">${rep.exercises.map((x) => `<div class="li"><div class="li-main">
      <div class="li-title">${esc(x.ex.name)}</div><div class="li-sub wrap">${esc(x.setsText)}</div></div></div>`).join('')}</div>
    ${weekLoadHTML(session.date)}
    <div class="list" style="margin-top:24px">
      <button class="li" data-act="report-template" data-id="${id}"><span class="li-icon">${icon('template', 20)}</span><div class="li-main"><div class="li-title">Save as template</div></div></button>
      <a class="li" href="#edit/${id}" data-act="edit-session" data-id="${id}"><span class="li-icon">${icon('pencil', 20)}</span><div class="li-main"><div class="li-title">Edit workout</div></div></a>
      <button class="li danger" data-act="report-delete" data-id="${id}"><span class="li-icon">${icon('trash', 20)}</span><div class="li-main"><div class="li-title">Delete workout</div></div></button>
    </div>`;
  if (app.ui.pendingChange?.sessionId === id) openChangeSheet();
}

/* Always start editing from the saved session (drop edits that were never saved). */
actions['edit-session'] = (el) => { app.ui.editor = null; go(`#edit/${el.dataset.id}`); };

actions['rep-toggle'] = (el) => {
  const open = app.ui.reportOpen;
  if (open.has(el.dataset.k)) open.delete(el.dataset.k); else open.add(el.dataset.k);
  rerender();
};

actions['copy-report'] = async (el) => {
  const session = app.state.sessions.find((s) => s.id === el.dataset.id);
  await copyText(reportText(buildReport(app.state, session), app.state));
  toast('Report copied');
};

actions['report-delete'] = (el) => {
  const id = el.dataset.id;
  const s = app.state.sessions.find((x) => x.id === id);
  go('#history');
  withUndo('Session removed', () => {
    app.state.sessions = app.state.sessions.filter((x) => x.id !== id);
  });
};

export { MAJOR_GROUPS };
