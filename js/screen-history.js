/**
 * History (grouped by week) and the session report.
 */

import { app, actions, rerender, go, exById, withUndo, copyText, toast } from './core.js';
import { icon } from './icons.js';
import { head } from './ui.js';
import { buildReport, reportText, weekInProgress, signed } from './report.js';
import { sortedSessions, fmtSetShort } from './stats.js';
import { MAJOR_GROUPS } from './library.js';
import { today, fmtDate, fmtNum, esc, weekStart, addDays } from './util.js';

/* ================================================================== */
/* History                                                             */
/* ================================================================== */

function weekLabel(ws) {
  const thisWeek = weekStart(today());
  if (ws === thisWeek) return 'This week';
  if (ws === addDays(thisWeek, -7)) return 'Last week';
  return `${fmtDate(ws).replace(/^\w+ /, '')} – ${fmtDate(addDays(ws, 6)).replace(/^\w+ /, '')}`;
}

export function renderHistory() {
  const sessions = sortedSessions(app.state).reverse();
  const $app = document.getElementById('app');
  if (!sessions.length) {
    $app.innerHTML = `${head({ title: 'History' })}<p class="empty">No workouts yet.</p><a class="btn btn-primary" href="#train">Start workout</a>`;
    return;
  }
  const weeks = new Map();
  for (const s of sessions) {
    const ws = weekStart(s.date);
    if (!weeks.has(ws)) weeks.set(ws, []);
    weeks.get(ws).push(s);
  }
  $app.innerHTML = `${head({ title: 'History', sub: `${sessions.length} workout${sessions.length === 1 ? '' : 's'}` })}
    ${[...weeks].map(([ws, list]) => {
      const days = new Set(list.map((s) => s.date)).size;
      return `<div class="week-head">${weekLabel(ws)} <span class="faint">· ${days} session${days === 1 ? '' : 's'}</span></div>
        ${list.map(rowHTML).join('')}`;
    }).join('')}`;
}

function rowHTML(s) {
  const sets = s.entries.reduce((a, e) => a + e.sets.length, 0);
  const groups = [...new Set(s.entries.map((e) => exById(e.exId)?.group).filter(Boolean))];
  const prs = buildReport(app.state, s).prCount;
  return `<div class="swipe" data-swipe="session-del" data-id="${s.id}"><div class="swipe-bg">Delete</div>
    <div class="swipe-fg"><a class="li" href="#report/${s.id}">
      <div class="li-main"><div class="li-title">${fmtDate(s.date)}</div><div class="li-sub">${esc(groups.join(' · ')) || '–'}</div></div>
      <span class="li-end">${prs ? `<span class="pr-count">${prs} PR</span>` : ''}${sets} sets<span class="chev">${icon('chevronRight', 20)}</span></span>
    </a></div></div>`;
}

actions['session-del'] = (row) => {
  const s = app.state.sessions.find((x) => x.id === row.dataset.id);
  withUndo(`Workout of ${fmtDate(s.date)} deleted`, () => {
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
const STATUS = { ok: ['On target', 'accent'], low: ['Low', 'faint'], high: ['High', 'muted'] };

export function renderReport(id) {
  const $app = document.getElementById('app');
  const session = app.state.sessions.find((s) => s.id === id);
  if (!session) { $app.innerHTML = `${head({ title: 'Not found', back: { href: '#history', label: 'History' } })}`; return; }
  const rep = buildReport(app.state, session);
  const wk = rep.weekly;
  const soFar = weekInProgress(wk, today()) ? ' so far' : '';
  const open = app.ui.reportOpen || (app.ui.reportOpen = new Set());
  const vol = rep.totalVolume >= 10000 ? `${fmtNum(rep.totalVolume / 1000, 1)}<small>t</small>` : `${Math.round(rep.totalVolume)}<small>kg</small>`;

  $app.innerHTML = `
    ${head({ title: fmtDate(session.date), sub: `${session.date.slice(0, 4)} · ${rep.exercises.length} exercise${rep.exercises.length === 1 ? '' : 's'}`, back: { href: '#history', label: 'History' } })}
    <div class="stats">
      <div class="stat"><div class="v">${rep.durationMin != null ? `${rep.durationMin}<small>min</small>` : '–'}</div><div class="l">Duration</div></div>
      <div class="stat"><div class="v">${rep.totalSets}</div><div class="l">Sets</div></div>
      <div class="stat"><div class="v">${vol}</div><div class="l">Volume</div></div>
      <div class="stat"><div class="v${rep.prCount ? ' accent' : ''}">${rep.prCount}</div><div class="l">PRs</div></div>
    </div>
    <button class="btn btn-primary" style="margin-top:16px" data-act="copy-report" data-id="${id}">${icon('copy', 20)}Copy report</button>

    <div class="section-title">Exercises</div>
    <div style="border-top:1px solid var(--line)">
    ${rep.exercises.map((x, i) => {
      const isOpen = open.has(`${id}:${i}`);
      const delta = x.cmp ? DELTA[x.cmp.trend](x.cmp.pct) : '<span class="delta faint">New</span>';
      const adv = x.advice;
      return `<button class="rep-row" data-act="rep-toggle" data-k="${id}:${i}" aria-expanded="${isOpen}">
        <div class="rep-line"><span class="name">${esc(x.ex.name)}${x.prs.list.length ? `<span class="pr-badge">PR${x.prs.list.length > 1 ? ` ×${x.prs.list.length}` : ''}</span>` : ''}</span>${delta}</div>
        <div class="rep-line"><span class="best">Best ${esc(fmtSetShort(x.best))} · ${x.stats.sets} set${x.stats.sets === 1 ? '' : 's'}</span>
          <span class="advice ${adv.kind}"><b>${esc(adv.short)}</b></span></div>
        ${isOpen ? `<div class="rep-detail">
          ${esc(x.setsText)}<br>
          Volume ${Math.round(x.stats.volume)} kg${x.cmp ? ` · last time ${fmtDate(x.cmp.prevDate)}: ${esc(x.cmp.prevSets)}` : ' · first time logged'}<br>
          ${x.prs.list.map((p) => `<span class="accent">PR</span> ${esc(p)}<br>`).join('')}
          ${esc(adv.text)}</div>` : ''}
      </button>`;
    }).join('')}
    </div>

    <div class="section-title">This week${soFar}<span class="count">${fmtDate(wk.from).replace(/^\w+ /, '')} – ${fmtDate(wk.to).replace(/^\w+ /, '')}</span></div>
    <div class="bar-row" style="grid-template-columns:1fr auto;border-top:1px solid var(--line);padding-top:8px">
      <span>Sessions</span><span><b>${wk.sessions}</b> <span class="muted">of 3–4</span></span></div>
    <div class="small muted" style="margin:8px 0 4px">Hard sets per muscle group · target 8–12</div>
    ${wk.groups.map((g) => {
      const max = 16;
      return `<div class="bar-row"><span>${esc(g.group)}</span>
        <span class="bar-track"><span class="target" style="left:${(8 / max) * 100}%;width:${(4 / max) * 100}%"></span>
          <span class="fill${g.status === 'ok' ? ' ok' : ''}" style="width:${Math.min(100, (g.sets / max) * 100)}%"></span></span>
        <span style="text-align:right;font-weight:600">${g.sets}</span><span class="st ${STATUS[g.status][1]}">${STATUS[g.status][0]}</span></div>`;
    }).join('')}
    ${wk.otherGroups.map((g) => `<div class="bar-row"><span class="muted">${esc(g.group)}</span><span></span><span style="text-align:right">${g.sets}</span><span class="st faint">No target</span></div>`).join('')}
    ${wk.legWarning ? `<div class="warn-line">${icon('alert', 18)}Legs trained ${wk.legDays}× this week${soFar}. Aim for 2.</div>` : ''}

    ${rep.bw.avg7 != null ? `<div class="section-title">Body weight</div>
      <div class="list"><a class="li" href="#body"><div class="li-main"><div class="li-title">${fmtNum(rep.bw.avg7)} kg <span class="muted small">7-day average${rep.bw.change != null ? ` · ${signed(rep.bw.change)} kg vs last week` : ''}</span></div>
      <div class="li-sub wrap">${esc(rep.bw.rule.text)}</div></div></a></div>` : ''}

    <div class="list" style="margin-top:24px">
      <a class="li" href="#edit/${id}"><span class="li-icon">${icon('pencil', 20)}</span><div class="li-main"><div class="li-title">Edit workout</div></div></a>
      <button class="li" data-act="report-delete" data-id="${id}"><span class="li-icon down">${icon('trash', 20)}</span><div class="li-main"><div class="li-title down">Delete workout</div></div></button>
    </div>`;
}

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
  withUndo(`Workout of ${fmtDate(s.date)} deleted`, () => {
    app.state.sessions = app.state.sessions.filter((x) => x.id !== id);
  });
};

export { MAJOR_GROUPS };
