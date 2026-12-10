/**
 * Body: morning weigh-ins, 7-day average, calorie rule, repeating-scale warning.
 */

import { app, actions, commit, rerender, withUndo, toast, haptic, openSheet, closeSheet } from './core.js';
import { icon } from './icons.js';
import { head, datePick } from './ui.js';
import { openNumpad } from './numpad.js';
import { lineChart, CHART_ACCENT, CHART_GREY } from './chart.js';
import { bodyweightAnalysis, rollingAverage } from './stats.js';
import { signed } from './report.js';
import { today, fmtDate, fmtNum, esc, addDays } from './util.js';

export function renderBody() {
  const t = today();
  const st = app.state;
  const a = bodyweightAnalysis(st.bodyweights, t);
  const sorted = [...st.bodyweights].sort((x, y) => (x.date < y.date ? 1 : -1));
  const todays = st.bodyweights.find((b) => b.date === t);
  const stuck = new Set();
  if (a.stuck) for (let d = a.stuck.from; d <= a.stuck.to; d = addDays(d, 1)) stuck.add(d);
  const ruleWord = { cut: 'Cut 150 kcal/day', add: 'Add 150 kcal/day', keep: 'No change', none: 'Not enough data' }[a.rule.kind];

  document.getElementById('app').innerHTML = `${head({ title: 'Body' })}
    <div class="kpis" style="padding-top:0">
      <div><div class="big">${a.avg7 != null ? `${fmtNum(a.avg7)}<small>kg</small>` : '–'}</div><div class="small muted">7-day avg · ${a.n7} weigh&#8209;in${a.n7 === 1 ? '' : 's'}</div></div>
      <div><div class="big">${a.change != null ? `${a.change > 0 ? '▲' : a.change < 0 ? '▼' : '='} ${fmtNum(Math.abs(a.change))}<small>kg</small>` : '–'}</div>
        <div class="small muted">${a.prevAvg7 != null ? `vs last week (${fmtNum(a.prevAvg7)})` : 'vs last week'}</div></div>
    </div>
    <button class="btn ${todays ? '' : 'btn-primary'} btn-lg" data-act="bw-log" data-date="${t}">${todays ? `Today: ${fmtNum(todays.kg, 2)} kg · Edit` : 'Log morning weight'}</button>
    <button class="btn-text" data-act="bw-other-day">${icon('calendar', 18)}Another day</button>

    ${a.stuck ? `<div class="warn-line" style="border-top:1px solid var(--line)">${icon('alert', 18)}
      <span>Same reading (${fmtNum(a.stuck.kg, 2)} kg) ${a.stuck.days} days in a row. Your scale may be repeating the last reading. Tap it to reset before stepping on.</span></div>` : ''}

    <div class="rule"><span class="${a.rule.kind === 'cut' || a.rule.kind === 'add' ? 'accent' : 'faint'}">${icon(a.rule.kind === 'none' ? 'timer' : 'progress', 20)}</span>
      <div><b>Calories: ${esc(ruleWord)}</b>
      <div class="small muted" style="margin-top:2px">${esc(ruleSentence(a.rule.text))} Rule: weekly average up &gt; 0.2 kg two weeks running → cut 150 kcal/day; down &gt; 0.2 kg → add 150 kcal/day.</div></div></div>

    ${sorted.length >= 2 ? '<div class="section-title">Last 90 days</div><div class="chart" id="bw-chart"></div>' : ''}

    ${sorted.length ? `<div class="section-title">Entries<span class="count">Swipe left to delete</span></div>
      <div class="list">${sorted.slice(0, 90).map((b) => `
        <div class="swipe" data-swipe="bw-del" data-date="${b.date}"><div class="swipe-bg">Delete</div>
          <div class="swipe-fg"><button class="li" data-act="bw-log" data-date="${b.date}">
            <div class="li-main"><div class="li-title">${fmtDate(b.date)}</div>${stuck.has(b.date) ? '<div class="li-sub warn">Repeated reading?</div>' : ''}</div>
            <span class="li-end" style="color:var(--text);font-weight:600">${fmtNum(b.kg, 2)} kg</span></button></div></div>`).join('')}</div>` : ''}`;

  if (sorted.length >= 2) {
    const since = addDays(t, -90);
    lineChart(document.getElementById('bw-chart'), {
      series: [
        { name: 'Daily', color: CHART_GREY, line: false, dotRadius: 2.5, points: st.bodyweights.filter((b) => b.date >= since).map((b) => ({ x: b.date, y: b.kg })) },
        { name: '7-day average', color: CHART_ACCENT, dots: false, points: rollingAverage(st.bodyweights).filter((p) => p.date >= since).map((p) => ({ x: p.date, y: Math.round(p.avg * 100) / 100 })) },
      ],
    });
  }
}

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
    title: date === today() ? 'Morning weight' : fmtDate(date),
    label: 'kg, after waking up',
    value: existing?.kg ?? null,
    placeholder: last?.kg ?? st.profile.weightKg,
    steps: [-0.1, 0.1],
    decimals: true,
    onCommit: (kg) => {
      if (kg == null) return;
      if (kg < 30 || kg > 250) return toast('Enter a weight in kg');
      if (existing) existing.kg = kg; else st.bodyweights.push({ date, kg });
      commit();
      haptic(10);
      toast(`${fmtNum(kg, 2)} kg saved for ${fmtDate(date)}`);
      rerender();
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

actions['bw-del'] = (row) => withUndo(`Weigh-in of ${fmtDate(row.dataset.date)} deleted`, () => {
  app.state.bodyweights = app.state.bodyweights.filter((b) => b.date !== row.dataset.date);
});
