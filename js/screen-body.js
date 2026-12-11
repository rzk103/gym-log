/**
 * Body: morning weigh-ins, 7-day average, calorie rule, repeating-scale warning.
 */

import { app, actions, rerender, withUndo, toast, openSheet, closeSheet } from './core.js';
import { icon } from './icons.js';
import { head, datePick } from './ui.js';
import { openNumpad } from './numpad.js';
import { lineChart, CHART_INK, CHART_MUTE } from './chart.js';
import { bodyweightAnalysis, rollingAverage } from './stats.js';
import { today, fmtDate, fmtNum, esc, addDays } from './util.js';

const kgText = (v) => (Number.isInteger(Math.round(v * 100) / 10) ? v.toFixed(1) : v.toFixed(2));
const kg1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

/** The ±150 kcal rule as one coloured row: what to do, then why, with the numbers. */
function ruleHTML(a) {
  const [w0, w1, w2] = a.weeks;
  const c1 = w0 && w1 ? w0.avg - w1.avg : null, c2 = w1 && w2 ? w1.avg - w2.avg : null;
  const move = (c) => `${c > 0 ? 'up' : c < 0 ? 'down' : 'level at'} ${kg1(Math.abs(c))} kg`;
  const why = c1 != null && c2 != null ? `${move(c1).replace(/^./, (x) => x.toUpperCase())} this week, ${move(c2)} the week before.` : '';
  const R = {
    keep: ['good', 'check', 'Keep calories as they are', `${why} Within ±0.2 kg a week.`],
    cut: ['check', 'alert', 'Cut 150 kcal a day', `${why} Up more than 0.2 kg a week, two weeks running.`],
    add: ['check', 'alert', 'Add 150 kcal a day', `${why} Down more than 0.2 kg a week, two weeks running.`],
    none: ['none', 'timer', 'Calories: not enough data yet', ruleSentence(a.rule.text)],
  }[a.rule.kind];
  return `<div class="rule ${R[0]}">${icon(R[1], 20)}<div><div class="r-t">${esc(R[2])}</div><div>${esc(R[3].trim())}</div></div></div>`;
}

function recentRow(b, prev) {
  const d = prev ? Math.round((b.kg - prev.kg) * 10) / 10 : null;
  return `<div class="swipe" data-swipe="bw-del" data-date="${b.date}"><div class="swipe-bg">${icon('trash', 20)}Delete</div>
    <div class="swipe-fg"><button class="li bw-row" data-act="bw-log" data-date="${b.date}">
      <div class="li-main"><div class="li-title t-body">${fmtDate(b.date)}</div></div>
      <span class="v">${kgText(b.kg)}</span><span class="bw-d">${d == null ? '' : d === 0 ? '=' : d > 0 ? `+${kg1(d)}` : `−${kg1(-d)}`}</span></button></div></div>`;
}

export function renderBody() {
  const t = today();
  const st = app.state;
  const a = bodyweightAnalysis(st.bodyweights, t);
  const asc = [...st.bodyweights].sort((x, y) => (x.date < y.date ? -1 : 1));
  const todays = st.bodyweights.find((b) => b.date === t);
  const showAll = app.ui.bodyAll;
  const recent = asc.slice(showAll ? -90 : -7).reverse();
  const badge = a.change == null ? '' : `<span class="badge neutral">${a.change > 0 ? '▲' : a.change < 0 ? '▼' : '='} ${kg1(Math.abs(a.change))} kg vs last week</span>`;

  document.getElementById('app').innerHTML = `${head({ title: 'Body' })}
    <div class="t-caption hero-cap">7-day average</div>
    <div class="hero"><span class="big">${a.avg7 != null ? kg1(a.avg7) : '–'}</span><span class="unit">kg</span></div>
    ${badge ? `<div class="hero-badge">${badge}</div>` : ''}

    <div class="list body-rule">
      ${ruleHTML(a)}
      ${a.stuck ? `<div class="warn-note">${icon('alert', 20)}<span>Same reading ${a.stuck.days} days in a row (${fmtNum(a.stuck.kg, 2)} kg). Check the scale is on a hard, level floor, and tap it to reset before stepping on.</span></div>` : ''}
      ${todays ? `<button class="li" data-act="bw-log" data-date="${t}"><div class="li-main"><div class="li-title t-body">Today</div><div class="li-sub">${fmtDate(t)} · tap to edit</div></div>
        <span class="v">${kgText(todays.kg)}<small>kg</small></span><span class="chev">${icon('chevronRight', 20)}</span></button>` : ''}
    </div>

    ${asc.length >= 2 ? '<div class="chart-box" id="bw-chart"></div>' : ''}

    ${asc.length ? `<div class="section-title">Recent<span class="count">Swipe left to delete</span></div>
      <div class="list">${recent.map((b) => recentRow(b, asc[asc.indexOf(b) - 1])).join('')}</div>
      ${asc.length > 7 ? `<button class="btn-text muted" data-act="bw-all">${showAll ? 'Show the last 7 days' : `Show all ${Math.min(asc.length, 90)}`}</button>` : ''}` : ''}
    <button class="btn-text muted" data-act="bw-other-day">${icon('calendar', 20)}Log another day</button>
    ${todays ? '' : `<div class="action-bar"><button class="btn btn-primary" data-act="bw-log" data-date="${t}">Log weigh-in</button></div>`}`;

  if (asc.length >= 2) {
    const since = addDays(t, -56);
    lineChart(document.getElementById('bw-chart'), {
      series: [
        { name: '7-day average', color: CHART_INK, points: rollingAverage(st.bodyweights).filter((p) => p.date >= since).map((p) => ({ x: p.date, y: Math.round(p.avg * 100) / 100 })) },
        { name: 'Morning weigh-in', color: CHART_MUTE, line: false, points: st.bodyweights.filter((b) => b.date >= since).map((b) => ({ x: b.date, y: b.kg })) },
      ],
    });
  }
}

actions['bw-all'] = () => { app.ui.bodyAll = !app.ui.bodyAll; rerender(); };

/** "Not enough data yet: the rule needs…" → "The rule needs….", so it doesn't repeat the title. */
function ruleSentence(text) {
  const t = text.replace(/^Not enough data yet:\s*/i, '').replace(/\.?$/, '.');
  return t[0].toUpperCase() + t.slice(1);
}

function logFor(date) {
  const st = app.state;
  const existing = st.bodyweights.find((b) => b.date === date);
  const last = [...st.bodyweights].sort((x, y) => (x.date < y.date ? 1 : -1))[0];
  openNumpad({
    title: `Morning weigh-in · ${fmtDate(date)}`,
    label: 'kg, after waking up',
    unit: 'kg',
    cancel: true,
    doneLabel: 'Save',
    value: existing?.kg ?? null,
    placeholder: last?.kg ?? st.profile.weightKg,
    steps: [-0.1, 0.1],
    decimals: true,
    onCommit: (kg) => {
      if (kg == null) return;
      if (kg < 30 || kg > 250) return toast('Enter a weight in kg');
      withUndo(`Weigh-in saved · ${fmtNum(kg, 2)} kg${date === today() ? '' : ` · ${fmtDate(date)}`}`, () => {
        const cur = st.bodyweights.find((b) => b.date === date);
        if (cur) cur.kg = kg; else st.bodyweights.push({ date, kg });
      });
    },
  });
}

actions['bw-log'] = (el) => logFor(el.dataset.date);

actions['bw-other-day'] = () => openSheet(`<div class="sheet-title">Weigh-in date</div>
  ${datePick(addDays(today(), -1), `id="bw-date" max="${today()}" aria-label="Date"`, 'input')}
  <button class="btn btn-primary" style="margin-top:16px" data-act="bw-other-go">Next</button>`, { label: 'Weigh-in date' });
actions['bw-other-go'] = () => {
  const d = document.getElementById('bw-date').value;
  closeSheet();
  if (d) setTimeout(() => logFor(d), 200);
};

actions['bw-del'] = (row) => withUndo('Weigh-in removed', () => {
  app.state.bodyweights = app.state.bodyweights.filter((b) => b.date !== row.dataset.date);
});
