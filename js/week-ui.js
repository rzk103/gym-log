/**
 * "This week" block: gym sessions and cardio together (the whole week's load), plus the
 * warning when a hard run lands the day before a squat / hex bar session.
 * Used by the gym report, the cardio report and Progress → Cardio.
 */

import { app } from './core.js';
import { icon } from './icons.js';
import { weeklyLoad, fmtDuration, cardioDate } from './cardio.js';
import { today, fmtDate, fmtNum, esc } from './util.js';
import { programWeek, libraryNow } from './programs.js';

const shortDate = (iso) => fmtDate(iso).replace(/^\w+ /, '');
const minutesText = (m) => (m >= 60 ? fmtDuration(m * 60).replace(/:00$/, '') + ' h' : `${m} min`);

/**
 * @param {string} date any day of the week
 * @param {string} extra HTML inserted after the totals (e.g. the gym report's sets per muscle group)
 */
export function weekLoadHTML(date, extra = '') {
  const wk = weeklyLoad(app.state, date);
  const soFar = today() >= wk.from && today() <= wk.to ? ' so far' : '';
  const t = wk.byType;
  const row = (ic, label, value) => `<div class="kv"><span class="kv-k">${ic ? icon(ic, 18) : ''}${esc(label)}</span><span>${value}</span></div>`;
  const typeRow = (key, ic, label, dist) => (t[key].count
    ? row(ic, label, `<b>${t[key].count}</b> <span class="muted">· ${dist ? `${dist} · ` : ''}${minutesText(t[key].minutes)}</span>`)
    : '');
  // "Program: Reddit PPL, 4 of 6 sessions this week" (no target for programs without one).
  const pw = app.state.activeProgram ? programWeek(app.state, libraryNow(), date) : null;
  const progRow = pw ? `<div class="kv"><span class="kv-k">${icon('programs', 18)}<span class="ell">${esc(pw.program.name)}</span></span>
      <span><b>${pw.done}</b> <span class="muted">${pw.target ? `of ${pw.target} sessions` : `session${pw.done === 1 ? '' : 's'}`}</span></span></div>` : '';
  return `<div class="section-title">This week${soFar}<span class="count">${shortDate(wk.from)} – ${shortDate(wk.to)}</span></div>
    <div class="list">
      ${progRow}
      ${row('dumbbell', 'Gym', `<b>${wk.gymDays}</b> <span class="muted">of 3–4 sessions</span>`)}
      ${wk.mobility ? row('mobility', 'Mobility', `<b>${wk.mobility}</b> <span class="muted">session${wk.mobility === 1 ? '' : 's'}</span>`) : ''}
      ${typeRow('run', 'run', 'Run', t.run.km ? `${fmtNum(t.run.km, 2)} km` : '')}
      ${typeRow('swim', 'swim', 'Swim', t.swim.m ? `${t.swim.m} m` : '')}
      ${typeRow('golf', 'golf', 'Golf', t.golf.holes ? `${t.golf.holes} holes` : '')}
      ${wk.cardioCount ? row('', 'Cardio total', `<b>${wk.cardioCount}</b> <span class="muted">· ${minutesText(wk.cardioMinutes)}</span>`) : row('', 'Cardio', '<span class="muted">None yet</span>')}
    </div>
    ${extra}
    ${wk.hardRunFlags.map(({ run, session }) => `<div class="warn-line">${icon('alert', 18)}<span>Hard run ${esc(fmtDate(cardioDate(run)))}, then squats / hex bar ${esc(fmtDate(session.date))}. Keep a day between them.</span></div>`).join('')}`;
}
