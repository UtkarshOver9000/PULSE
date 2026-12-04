// Heartwood app: story, cards, ranger (Rovo agent), weather (pulse-load), evidence drop.
import { REQS, BUILDS, history, runsFor, stats, tailEstimate, ringFromEvidence, rng } from './engine.js';
import { Forest } from './forest.js';
import { drawRings, drawSpark, drawCore, drawDust, HEX, fmt } from './panels.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AEB = 0;
const WORD = { pass: 'On track', risk: 'At risk', fail: 'Missed' };
const HR = rng('builds');
const BUILD_IDS = Array.from({ length: BUILDS }, () => Math.floor(HR() * 0xfffffff).toString(16).padStart(7, '0'));

// ------------------------------------------------------------------ data
const H = { with: REQS.map((r) => history(r, 'with')), without: REQS.map((r) => history(r, 'without')) };
const S = { mode: 'with', build: BUILDS - 1, focus: null, weather: 'calm', chapter: 0, extra: REQS.map(() => []), wxBurn: REQS.map(() => 0), roots: false };
// without PULSE, teams only have a pass/fail test: nobody sees "at risk"
const vfor = (mode, b) => (mode === 'without' ? (b.misses > 0 ? 'fail' : 'pass') : b.verdict);
function buildsOf(i, mode = S.mode) {
  const list = H[mode][i].builds.map((b) => ({ ...b, verdict: vfor(mode, b), flag: mode === 'with' && b.flag, id: BUILD_IDS[b.b] }));
  return S.build === BUILDS - 1 ? list.concat(S.extra[i]) : list.slice(0, S.build + 1);
}
const cur = (i) => { const l = buildsOf(i); return l[l.length - 1]; };
const lim = (i, b) => b?.limit ?? REQS[i].limit;
const pct = (x) => `${Math.round(x * 100)}%`;

// dust and core numbers for the braking story (computed once)
const AEBH = H.without[AEB];
const FAIL_B = AEBH.firstFail ?? 10, FLAG_B = H.with[AEB].detect ?? 5, DUST_B = FAIL_B - 1;
const dust = {};
function dustFor(b) {
  if (!dust[b]) { // predict from the usual 200-run test, then check against 1,000 runs
    const ci = runsFor(REQS[AEB], b, 'without'), runs = runsFor(REQS[AEB], b, 'without', { n: 1000, salt: 'dust' });
    dust[b] = { runs, ci: stats(REQS[AEB], ci), st: stats(REQS[AEB], runs), est: tailEstimate(REQS[AEB], ci) }; }
  return dust[b];
}

// ------------------------------------------------------------------ 3D
const forest = new Forest($('#gl'), REQS);
forest.on('pick', (i) => { stopShow(); focus(i); });
forest.on('hover', (i) => document.querySelectorAll('.tl').forEach((t, k) => t.classList.toggle('hov', k === i)));
const ringMemo = [];
function renderTrees() {
  REQS.forEach((req, i) => {
    const list = buildsOf(i); const last = list[list.length - 1];
    const key = `${S.mode}|${S.build}|${S.extra[i].length}`;
    const growth = 0.45 + (0.55 * (Math.min(S.build, BUILDS - 1) + 1)) / BUILDS;
    const sh = shares(i);
    forest.setTree(i, { verdict: S.wxBurn[i] ? 'fail' : last.verdict, growth, burn: last.verdict === 'fail' || !!S.wxBurn[i], amber: sh.amber, red: sh.red,
      ringDraw: ringMemo[i] === key ? null : (cv) => drawRings(cv, req, list, list.length - 1, list.length - 1, { labels: true }) });
    ringMemo[i] = key;
  });
}

// what the live pulses show: the share of this build's runs that came close to (or past) the deadline
const shareMemo = {};
function runsNow(i) {
  const key = `${S.mode}|${S.build}|${S.weather}|${i}`;
  if (!shareMemo[key]) shareMemo[key] = runsFor(REQS[i], Math.min(S.build, BUILDS - 1), S.mode, { detect: H[S.mode][i].detect, weather: S.weather === 'calm' ? '' : S.weather });
  return shareMemo[key];
}
function shares(i) {
  const runs = runsNow(i), L = REQS[i].limit; let a = 0, r = 0;
  for (const x of runs) { if (x > L) r++; else if (x >= 0.8 * L) a++; }
  // boost so a few slow runs are still visible as beads (1 in 4 beads at most is amber/red for small shares)
  const n = runs.length; return { amber: Math.min(0.6, (a / n) * 2.5), red: Math.min(0.5, r ? Math.max(0.08, (r / n) * 3) : 0) };
}

// ------------------------------------------------------------------ live pipeline strip
let runCount = 48213, runIdx = 0, evN = 1;
function pipeTick() {
  const i = S.focus ?? AEB, r = REQS[i], runs = runsNow(i);
  const x = runs[runIdx++ % runs.length]; runCount += 1 + Math.floor(Math.random() * 3);
  const vq = x > r.limit ? 'fail' : x >= 0.8 * r.limit ? 'risk' : '';
  const q = $('#pn-qnx'); q.className = `pn ${vq}`;
  $('#pv-qnx').textContent = `run ${runCount.toLocaleString('en-US')} · ${fmt(x)} ms`;
  if (runIdx % 8 === 0) $('#pv-ev').textContent = `#${String(evN++ % 1000).padStart(3, '0')} · b${S.build + 1}`;
  const col = $('#pn-col'), jira = $('#pn-jira');
  const vs = REQS.map((_, k) => (S.wxBurn[k] ? 'fail' : cur(k).verdict));
  const worst = vs.includes('fail') ? 'fail' : vs.includes('risk') ? 'risk' : '';
  if (S.mode === 'with') {
    const b = cur(i), v = S.wxBurn[i] ? 'fail' : b.verdict;
    col.className = `pn pulse-only ${v === 'pass' ? '' : v}`;
    $('#pv-col').textContent = v === 'fail' ? `${r.short}: missed` : v === 'risk' ? `${r.short}: ${b.flag ? 'drift' : 'near limit'}` : `${r.short}: on track`;
    const k = vs.findIndex((v) => v === 'fail') >= 0 ? vs.findIndex((v) => v === 'fail') : vs.findIndex((v) => v === 'risk');
    jira.className = `pn ${worst}`;
    $('#pv-jira').textContent = k >= 0 ? `${REQS[k].issue} → ${REQS[k].owner}` : 'all 6 green';
  } else {
    col.className = 'pn pulse-only'; $('#pv-col').textContent = 'verdict · drift · tail';
    jira.className = `pn ${vs.includes('fail') ? 'fail' : ''}`;
    $('#pv-jira').textContent = vs.includes('fail') ? 'test: FAIL (too late)' : 'test: PASS';
  }
}
setInterval(pipeTick, 420);

// ------------------------------------------------------------------ labels over trees
const labelBox = $('#labels');
const tLabels = REQS.map((r, i) => {
  const d = el('div', 'tl', `<span class="dot"></span><span class="n">${r.short}</span><span class="m"></span>`);
  d.onclick = () => { stopShow(); focus(i); }; labelBox.appendChild(d); return d;
});
const rangerLabel = el('div', 'rangerl', 'RANGER · Rovo agent'); labelBox.appendChild(rangerLabel);
let rootLabels = [];
forest.on('frame', () => {
  forest.trees.forEach((t, i) => {
    const p = forest.project(t.pos.clone().setY(t.H * t.group.scale.x + 0.9));
    const d = tLabels[i]; d.style.left = `${p.x}px`; d.style.top = `${p.y}px`; d.style.display = p.behind || S.focus === i ? 'none' : '';
  });
  const rp = forest.project(forest.rangerSprite.position); rangerLabel.style.left = `${rp.x}px`; rangerLabel.style.top = `${rp.y}px`;
  rangerLabel.style.opacity = S.focus != null ? 1 : 0;
  (forest.rootNodes || []).forEach((n, k) => { const p = forest.project(n.pos); const d = rootLabels[k]; if (d) { d.style.left = `${p.x}px`; d.style.top = `${p.y}px`; } });
});
function updateLabels() {
  REQS.forEach((r, i) => {
    const b = cur(i); const v = S.wxBurn[i] ? 'fail' : b.verdict;
    tLabels[i].className = `tl ${v}${S.focus != null && S.focus !== i ? ' dim' : ''}`;
    tLabels[i].querySelector('.m').textContent = `${fmt(b.worst)} / ${fmt(lim(i, b))} ms`;
  });
}
function showRoots(on) {
  S.roots = on; rootLabels.forEach((d) => d.remove()); rootLabels = [];
  if (!on || S.focus == null) { forest.setRoots(null); return; }
  const i = S.focus, r = REQS[i], b = cur(i);
  const nodes = [
    { k: 'Owner', v: r.owner, color: '#7cc7ff' },
    { k: 'Jira issue', v: `${r.issue} · ${WORD[b.verdict]}`, color: '#5b8cff' },
    { k: 'Build', v: `#${Math.min(S.build, BUILDS - 1) + 1} · ${b.id || b.build || ''}`, color: '#4ff0d2' },
    { k: 'Evidence', v: `run-${String(S.build + 1).padStart(4, '0')}.json`, color: '#ffb627' },
  ];
  forest.setRoots(i, nodes);
  rootLabels = nodes.map((n) => { const d = el('div', 'rl', `<small>${n.k}</small>${n.v}`); labelBox.appendChild(d); return d; });
}

// ------------------------------------------------------------------ top bar
const ticks = $('#ticks');
for (let b = 0; b < BUILDS; b++) { const t = el('div', 'tk', `<span>${b + 1}</span>`); t.dataset.b = b; ticks.appendChild(t); }
ticks.addEventListener('pointerdown', (e) => {
  const pickAt = (x) => { const r = ticks.getBoundingClientRect(); setBuild(Math.max(0, Math.min(BUILDS - 1, Math.floor(((x - r.left) / r.width) * BUILDS)))); };
  stopShow(); stopPlay(); pickAt(e.clientX);
  const mv = (ev) => pickAt(ev.clientX); const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
function renderTicks() {
  const i = S.focus ?? AEB; const full = H[S.mode][i].builds;
  [...ticks.children].forEach((t, b) => {
    const v = S.focus == null ? worstVerdict(b) : vfor(S.mode, full[b]);
    t.style.color = HEX[v];
    t.className = `tk${b <= S.build ? ' past' : ''}${b === S.build ? ' cur' : ''}${S.mode === 'with' && full[b].flag && S.focus != null ? ' flag' : ''}${b === BUILDS - 1 && S.focus != null && S.extra[i].length ? ' evid' : ''}`;
  });
  $('#build-label').innerHTML = `Build ${S.build + 1}${S.live ? '<span class="live">LIVE</span>' : ''}`;
  ticks.setAttribute('aria-valuenow', S.build + 1);
}
function worstVerdict(b) { const order = { pass: 0, risk: 1, fail: 2 }; let w = 'pass'; REQS.forEach((r, i) => { const v = vfor(S.mode, H[S.mode][i].builds[b]); if (order[v] > order[w]) w = v; }); return w; }
function setMode(m) {
  S.mode = m; document.querySelectorAll('.mode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  $('.mode').classList.toggle('without', m === 'without'); document.body.classList.toggle('no-pulse', m === 'without'); placeGlider(); render();
}
function placeGlider() { const on = $('.mode button.on'); const g = $('.mode-glider'); g.style.left = `${on.offsetLeft}px`; g.style.width = `${on.offsetWidth}px`; }
document.querySelectorAll('.mode button').forEach((b) => (b.onclick = () => { stopShow(); setMode(b.dataset.mode); }));
function setBuild(b) { S.build = b; render(); }
let playTok = 0;
async function playBuilds(from = 0, to = BUILDS - 1, ms = 650) {
  const tok = ++playTok; $('#play').classList.add('on');
  for (let b = from; b <= to; b++) { if (tok !== playTok) return; setBuild(b); await sleep(ms); }
  if (tok === playTok) $('#play').classList.remove('on');
}
function stopPlay() { playTok++; $('#play').classList.remove('on'); stopLive(); }
let liveTok = 0;
async function startLive() {
  const tok = ++liveTok; S.live = true; renderTicks();
  while (tok === liveTok) {
    for (let b = 0; b < BUILDS && tok === liveTok; b++) { S.build = b; render(); await sleep(b === BUILDS - 1 ? 5200 : 2300); }
  }
}
function stopLive() { if (!S.live) return; liveTok++; S.live = false; renderTicks(); }
$('#play').onclick = () => { stopShow(); $('#play').classList.contains('on') ? stopPlay() : playBuilds(0); };

// ------------------------------------------------------------------ focus + card
function focus(i) {
  S.focus = i; forest.setFocus(i); showRoots(S.roots && i != null); answer(null); render();
}
$('#home').onclick = () => { stopShow(); showRoots(false); focus(null); };

const card = $('#card');
function renderCard() {
  const i = S.focus;
  if (i == null) return renderForestCard();
  const r = REQS[i], list = buildsOf(i), b = list[list.length - 1], L = lim(i, b);
  const v = S.wxBurn[i] ? 'fail' : b.verdict;
  const isEv = !!b.task;
  card.innerHTML = `
    <div class="c-head"><span class="c-key">${r.id}</span><span class="verdict ${v}">${WORD[v]}</span><span class="sp"></span><button class="x" aria-label="Back to forest" title="Back to the forest">&times;</button></div>
    <h3>${r.short}</h3>
    <div class="c-machine">${r.machine}</div>
    <p class="c-rule">${r.rule}</p>
    <div class="metrics">
      <div><b style="color:${HEX[v]}">${fmt(b.worst)}<small> ms</small></b><small>slowest run</small></div>
      <div><b>${pct(b.margin)}</b><small>time to spare</small></div>
      <div><b style="color:${b.misses ? HEX.fail : 'inherit'}">${b.misses}</b><small>missed deadlines</small></div>
    </div>
    <canvas id="spark"></canvas>
    <div class="c-ring"><canvas width="384" height="384" id="mini-ring"></canvas>
      <p>${isEv ? `<b>Your evidence ring.</b> Task <b>${b.task}</b> on <b>${b.target || 'QNX'}</b>, build ${b.build || '?'}: slowest ${fmt(b.worst)} ms of ${fmt(L)} ms.`
        : `<b>Build ${S.build + 1}</b> · ${b.id} · ${RUNS(i)} runs on QNX 8.0.<br/>Every extra ms here = <b>${r.physical.per} ${r.physical.unit}</b> ${r.physical.label}.`}</p></div>
    <div class="jira">
      <div class="row"><svg class="jlogo" viewBox="0 0 16 16"><path d="M8 1 1 8l3.5 3.5L8 8l3.5 3.5L15 8z" fill="#5b8cff"/></svg><b>${r.issue}</b><span class="sp" style="flex:1"></span><span class="verdict ${v}" style="font-size:10px">${v === 'pass' ? 'Done' : v === 'risk' ? 'In progress' : 'Blocker'}</span></div>
      <div class="row"><span class="k">Owner</span><span class="ava">${initials(r.owner)}</span>${r.owner}</div>
      <div class="row"><span class="k">Limit</span><span class="mono">${fmt(L)} ms · 0 misses allowed</span></div>
      <div class="row"><span class="k">Linked</span>Confluence spec · ${RUNS(i)}-run evidence · build ${b.id || b.build}</div>
    </div>
    <p class="c-why"><b>Why it matters.</b> ${r.why}</p>
    ${rangerBox(true)}`;
  card.querySelector('.x').onclick = () => { stopShow(); focus(null); };
  drawSpark(card.querySelector('#spark'), list.slice(0, H[S.mode][i].builds.length > list.length ? list.length : undefined), list.length - 1);
  drawRings(card.querySelector('#mini-ring'), r, list, list.length - 1, list.length - 1);
  wireRanger();
}
const RUNS = () => 200;
function renderForestCard() {
  const rows = REQS.map((r, i) => { const b = cur(i); const v = S.wxBurn[i] ? 'fail' : b.verdict;
    return `<button data-i="${i}"><canvas width="160" height="160"></canvas><span><b>${r.short}</b><small>${r.id} · limit ${fmt(r.limit)} ms</small></span><span class="verdict ${v}">${WORD[v]}</span></button>`; }).join('');
  const counts = { pass: 0, risk: 0, fail: 0 }; REQS.forEach((r, i) => counts[cur(i).verdict]++);
  card.innerHTML = `
    <div class="c-head"><span class="c-key">FOREST · BUILD ${S.build + 1}</span><span class="sp"></span></div>
    <h3>${S.mode === 'with' ? 'With PULSE' : 'Without PULSE'}</h3>
    <div class="c-machine">${counts.pass} on track · ${counts.risk} at risk · ${counts.fail} missed</div>
    <div class="sec-t">Six timing rules · click a tree</div>
    <div class="list">${rows}</div>
    <div class="sec-t">How to read a tree</div>
    <p class="c-why"><b>Tree</b> = one timing rule. <b>Ring</b> = one software build, centre outwards. <b>Wide ring</b> = time to spare. <b>Thin ring</b> = margin shrinking. <b style="color:var(--amber)">Amber</b> = PULSE sees a drift. <b style="color:#ff7a5c">Burnt scar</b> = deadline missed.</p>
    ${rangerBox(false)}`;
  card.querySelectorAll('.list button').forEach((b) => { const i = +b.dataset.i; b.onclick = () => { stopShow(); focus(i); };
    const l = buildsOf(i); drawRings(b.querySelector('canvas'), REQS[i], l, l.length - 1, null); });
  wireRanger();
}
const initials = (n) => n.replace(/^Dr\.\s*/, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

// ------------------------------------------------------------------ ranger (Rovo agent)
const QS = [
  ['worse', 'Which rules got worse, and who owns them?'],
  ['why', 'Why is this tree this colour?'],
  ['changed', 'What changed in this build?'],
  ['ship', 'Is it safe to ship this build?'],
];
let lastAnswer = null;
function rangerBox(focused) {
  const qs = QS.filter(([k]) => focused || (k !== 'why' && k !== 'changed'));
  return `<div class="ranger"><div class="ranger-h"><span class="lantern"></span>Ask the ranger <small>· Rovo agent</small></div>
    <div class="chips">${qs.map(([k, q]) => `<button data-q="${k}">${q}</button>`).join('')}</div><div class="answer" id="answer"></div></div>`;
}
function wireRanger() { card.querySelectorAll('.chips button').forEach((b) => (b.onclick = () => answer(b.dataset.q))); if (lastAnswer) answer(lastAnswer, true); }
let typeTok = 0;
function answer(k, instant) {
  lastAnswer = k; const box = $('#answer'); if (!box) return; if (!k) { box.innerHTML = ''; return; }
  const q = QS.find((x) => x[0] === k)[1];
  const html = `<div class="q">${q}</div>${ANSWERS[k]()}<div style="margin-top:6px;color:var(--dim);font-size:11px">Answer built from PULSE evidence in Jira (demo answers run offline).</div>`;
  const tok = ++typeTok;
  if (instant) { box.innerHTML = html; return; }
  box.innerHTML = `<div class="q">${q}</div><span style="color:var(--mute)">Reading the evidence…</span>`;
  setTimeout(() => { if (tok === typeTok && $('#answer')) { $('#answer').innerHTML = html; $('#answer').closest('.ranger').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); $('#answer').animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 350 }); } }, 550);
}
const ANSWERS = {
  worse() {
    if (S.mode === 'without') return '<p>Without PULSE there is no build-by-build evidence to read. Each test only said pass or fail. Switch to <b>With PULSE</b> to ask again.</p>';
    const rows = REQS.map((r, i) => {
      const l = buildsOf(i), b = l[l.length - 1]; const base = l.slice(0, 3).map((x) => x.worst).sort((a, c) => a - c)[1] ?? b.worst;
      const ch = b.worst / base - 1; return { r, b, ch, i };
    }).filter((x) => x.ch > 0.08 || x.b.verdict !== 'pass').sort((a, c) => c.ch - a.ch);
    if (!rows.length) return `<p>None right now. All six rules are within 8% of how they ran in build 1.${S.build >= FLAG_B && S.mode === 'with' ? ` (Emergency braking drifted in build ${FLAG_B + 1}, but ${REQS[AEB].owner} fixed it the next build.)` : ''}</p>`;
    return `<ul>${rows.map(({ r, b, ch }) => `<li><b>${r.short}</b> (${r.id}): slowest run ${fmt(b.worst)} ms of ${fmt(r.limit)} ms, ${ch >= 0 ? 'up' : 'down'} ${pct(Math.abs(ch))} since build 1 → <b style="color:${HEX[b.verdict]}">${WORD[b.verdict]}</b>. Owner <b>${r.owner}</b>, ${r.issue}.</li>`).join('')}</ul>`;
  },
  why() {
    const i = S.focus ?? AEB, r = REQS[i], l = buildsOf(i), b = l[l.length - 1], L = lim(i, b);
    if (b.verdict === 'fail') return `<p><b style="color:#ff7a5c">${b.misses} of ${RUNS(i)} runs</b> took longer than ${fmt(L)} ms. That is a missed deadline, so the ring is scarred.${r.pattern === 'pathfinder' ? ' This is the Mars Pathfinder bug: a low-priority task held a lock the bus task needed. Priority inheritance fixes it.' : ''}</p>`;
    if (b.verdict === 'risk') return b.flag
      ? `<p>Every run still finished in time, but the slow runs crept up: the 99th-percentile time is <b>${pct(b.p99 / (l.slice(0, 3).map((x) => x.p99).sort()[1]) - 1)}</b> above normal. PULSE flags the <b>trend</b> before any deadline is missed.</p>`
      : `<p>The slowest run (${fmt(b.worst)} ms) is within 20% of the ${fmt(L)} ms limit. Not a miss yet, but too close to ignore.</p>`;
    return `<p>The slowest of ${RUNS(i)} runs took ${fmt(b.worst)} ms against a ${fmt(L)} ms limit, so <b>${pct(b.margin)}</b> of the time is still spare, and there's no upward trend.${r.pattern === 'noisy' ? ' Its timing is noisy, but noise is not drift: PULSE stays quiet.' : ''}</p>`;
  },
  changed() {
    const i = S.focus ?? AEB, r = REQS[i], l = buildsOf(i), b = l[l.length - 1], a = l[l.length - 2];
    if (!a) return '<p>This is the first build. Nothing to compare yet.</p>';
    const d = b.worst - a.worst, rel = d / a.worst;
    if (Math.abs(rel) < 0.04) return `<p>Almost nothing: the slowest run moved ${d >= 0 ? '+' : ''}${fmt(Math.abs(d))} ms (${pct(Math.abs(rel))}). That's normal noise.</p>`;
    return `<p>The slowest run went from ${fmt(a.worst)} to <b>${fmt(b.worst)} ms</b> (${d > 0 ? '+' : '−'}${pct(Math.abs(rel))}). Most of the change is in the <b>${r.drift}</b> step.${d > 0 ? ` In real terms that's ${fmt(Math.abs(d) * r.physical.per)} ${r.physical.unit} ${r.physical.label}.` : ''}</p>`;
  },
  ship() {
    const vs = REQS.map((r, i) => ({ r, v: cur(i).verdict }));
    const f = vs.filter((x) => x.v === 'fail'), k = vs.filter((x) => x.v === 'risk');
    if (f.length) return `<p><b style="color:#ff7a5c">No.</b> ${f.map((x) => x.r.short).join(', ')} missed a deadline in build ${S.build + 1}. Block the release and page ${f.map((x) => x.r.owner).join(', ')}.</p>`;
    if (k.length) return `<p><b style="color:var(--amber)">Not yet.</b> Nothing has failed, but ${k.map((x) => x.r.short).join(', ')} ${k.length > 1 ? 'are' : 'is'} drifting. Fix or sign off first.</p>`;
    return `<p><b style="color:var(--teal)">Yes.</b> All six rules pass in build ${S.build + 1}, with no drift.</p>`;
  },
};

// ------------------------------------------------------------------ weather (pulse-load stress tests)
const WX = {
  wind: { name: 'Wind', cmd: 'qnx-load --cpu-hog --prio 10', what: 'Heavy background work at <b>low priority</b>.' },
  lightning: { name: 'Lightning', cmd: 'qnx-load --rogue-task --prio 60', what: 'A task set <b>above</b> the safety task by mistake.' },
  hail: { name: 'Hail', cmd: 'qnx-load --burst 5ms/50ms', what: 'Short <b>bursts</b> of load.' },
};
let wxTimer = 0;
function setWeather(w) {
  S.weather = w; document.querySelectorAll('#weather button').forEach((b) => b.classList.toggle('on', b.dataset.wx === w));
  forest.setWeather(w); clearTimeout(wxTimer); S.wxBurn = REQS.map(() => 0);
  const box = $('#wx-report');
  if (w === 'calm') { box.hidden = true; render(); return; }
  const i = S.focus ?? AEB, r = REQS[i], mode = S.mode, b = Math.min(S.build, BUILDS - 1);
  const o = { detect: H[mode][i].detect };
  const calm = stats(r, runsFor(r, b, mode, o)), st = stats(r, runsFor(r, b, mode, { ...o, weather: w }));
  let verdict;
  if (w === 'wind') verdict = `QNX always runs the higher-priority ${r.short.toLowerCase()} task first, so the tree barely sways: slowest run ${fmt(calm.worst)} → ${fmt(st.worst)} ms.`;
  if (w === 'lightning') { verdict = `It cuts in line. <b style="color:#ff7a5c">${st.misses} of 200 runs</b> miss the ${fmt(r.limit)} ms deadline, and the tree is scarred. PULSE catches it in the first stress run, before it ships.`; S.wxBurn[i] = 1; }
  if (w === 'hail') verdict = `The typical run hardly moves (${fmt(calm.p50)} → ${fmt(st.p50)} ms), but the slowest run jumps ${fmt(calm.worst)} → <b>${fmt(st.worst)} ms</b>. Averages hide this. PULSE watches the slowest runs.`;
  box.innerHTML = `<button class="close-x" style="top:8px;right:8px;width:26px;height:26px;font-size:16px" aria-label="Close">&times;</button>
    <h4>${WX[w].name} on ${r.short}</h4><code>${WX[w].cmd}</code><p>${WX[w].what} ${verdict}</p>
    <div class="nums"><span><small>typical</small>${fmt(st.p50)} ms</span><span><small>slowest</small>${fmt(st.worst)} ms</span><span><small>misses</small><b style="color:${st.misses ? HEX.fail : HEX.pass}">${st.misses}</b></span><span><small>limit</small>${fmt(r.limit)} ms</span></div>`;
  box.querySelector('.close-x').onclick = () => setWeather('calm');
  box.hidden = false; box.style.animation = 'none'; void box.offsetWidth; box.style.animation = '';
  render();
}
document.querySelectorAll('#weather button').forEach((b) => (b.onclick = () => { stopShow(); setWeather(b.dataset.wx); }));

// ------------------------------------------------------------------ overlays: core sample + dust
let ovTok = 0;
function openOverlay(kind, opts = {}) {
  const tok = ++ovTok; $('#overlay').hidden = false; document.body.classList.add('ov-open');
  const cv = $('#ov-canvas'), r = REQS[AEB];
  if (kind === 'core') {
    const b1 = H.with[AEB].builds[0], bad = AEBH.builds[FAIL_B], good = H.with[AEB].builds[FAIL_B];
    const lane = (label, b) => { const extra = b.worst - b1.worst; return { label, total: b.worst, verdict: vfor('with', b) === 'fail' || b.misses ? 'fail' : b.verdict, extra,
      stages: r.chain.map(([n, f]) => [n, b1.worst * f + (n === r.drift ? extra : 0), n === r.drift]) }; };
    const lanes = [lane('Build 1', b1), lane(`Build ${FAIL_B + 1} · no PULSE`, bad), lane(`Build ${FAIL_B + 1} · PULSE`, good)];
    const extra = bad.worst - b1.worst, cm = extra * r.physical.per;
    $('#ov-kicker').textContent = 'Core sample · one run in slow motion';
    $('#ov-title').innerHTML = 'Camera to brake: <i>where did the time go?</i>';
    $('#ov-sub').innerHTML = `One run of the emergency-braking chain, slowed down about 1,000×. The ${r.drift.toLowerCase()} step grew a little in every build. At 100 km/h a car moves <b>2.8 cm every millisecond</b>.`;
    cv.style.height = '300px';
    $('#ov-stats').innerHTML = `
      <div class="stat pass"><b>${fmt(b1.worst)} ms</b><span>Build 1, slowest run</span></div>
      <div class="stat fail"><b>${fmt(bad.worst)} ms</b><span>Build ${FAIL_B + 1} without PULSE: deadline missed</span></div>
      <div class="stat big risk"><b>+${fmt(cm)} cm</b><span>further the car travels before it starts braking</span></div>
      <div class="stat pass"><b>${fmt(good.worst)} ms</b><span>Build ${FAIL_B + 1} with PULSE (drift fixed in build ${FLAG_B + 2})</span></div>
      <div style="grid-column:1/-1" class="road" id="road"></div>`;
    const road = $('#road'); const span = bad.worst * 1.12; const X = (ms) => `${(ms / span) * 100}%`;
    road.innerHTML = `<div class="stop" style="left:${X(b1.worst)}"></div><div class="stop late" style="left:${X(bad.worst)}"></div>
      <div class="gap" style="left:${X(b1.worst)};width:0"></div><div class="car" style="left:0">${CAR}</div>
      <span class="lab" style="left:${X(b1.worst)}">build 1 brakes here</span><span class="lab" style="left:${X(bad.worst)};color:#ff7a5c">build ${FAIL_B + 1} · +${fmt(cm)} cm</span>`;
    $('#ov-actions').innerHTML = '<button data-a="replay">Replay</button>';
    $('#ov-actions [data-a=replay]').onclick = () => openOverlay('core');
    const t0 = performance.now(); const dur = 3600;
    setTimeout(() => { if (tok !== ovTok) return; road.querySelector('.car').style.left = X(bad.worst); const g = road.querySelector('.gap'); g.style.width = `${((bad.worst - b1.worst) / span) * 100}%`; }, 300);
    const loop = () => { if (tok !== ovTok || $('#overlay').hidden) return; drawCore(cv, r, lanes, Math.min(1, (performance.now() - t0) / dur)); requestAnimationFrame(loop); };
    loop(); tick(() => tok === ovTok, () => drawCore(cv, r, lanes, Math.min(1, (performance.now() - t0) / dur)));
  }
  if (kind === 'dust') {
    const b = opts.b ?? DUST_B; const d = dustFor(b), next = dustFor(Math.min(BUILDS - 1, b + 1));
    $('#ov-kicker').textContent = 'Dust · 1,000 runs';
    $('#ov-title').innerHTML = `Build ${b + 1}: <i>averages lie</i>`;
    $('#ov-sub').innerHTML = `Each grain of dust is one run of the braking chain, placed by its slowest moment. The usual test runs 200 times: <b>${d.ci.misses ? `${d.ci.misses} missed, so it said FAIL` : '0 missed, so it said PASS'}</b>. From those same 200 runs, PULSE fits a curve to the slowest ones (amber) and predicts how often the deadline <i>will</i> be missed. Then we ran it 1,000 times to check.`;
    cv.style.height = '320px';
    $('#ov-stats').innerHTML = `
      <div class="stat pass"><b>${fmt(d.st.p50)} ms</b><span>typical run: looks fine</span></div>
      <div class="stat ${d.ci.misses ? 'fail' : 'pass'}"><b>${d.ci.misses} / 200</b><span>usual test: ${d.ci.misses ? 'FAIL' : 'PASS'}</span></div>
      <div class="stat big risk"><b>≈ ${d.est.perThousand < 0.1 ? '<0.1' : fmt(d.est.perThousand)} / 1,000</b><span>misses PULSE predicts from those 200 runs</span></div>
      <div class="stat ${d.st.misses ? 'fail' : 'pass'}"><b>${d.st.misses} / 1,000</b><span>what 1,000 real runs did</span></div>`;
    $('#ov-actions').innerHTML = [DUST_B - 3, DUST_B, FAIL_B].filter((x) => x >= 0 && x < BUILDS).map((x) => `<button data-b="${x}" class="${x === b ? 'on' : ''}">Build ${x + 1}</button>`).join('') + '<button data-a="replay">Replay</button>';
    $('#ov-actions').querySelectorAll('[data-b]').forEach((x) => (x.onclick = () => openOverlay('dust', { b: +x.dataset.b })));
    $('#ov-actions [data-a=replay]').onclick = () => openOverlay('dust', { b });
    const t0 = performance.now(); const draw = () => drawDust(cv, r, d.runs, Math.min(1, (performance.now() - t0) / 4200), d.est);
    const loop = () => { if (tok !== ovTok || $('#overlay').hidden) return; draw(); requestAnimationFrame(loop); };
    loop(); tick(() => tok === ovTok, draw);
  }
}
// keep canvases moving even if the window is in the background (rAF pauses there)
function tick(alive, fn) { const id = setInterval(() => (alive() && !$('#overlay').hidden ? fn() : clearInterval(id)), 120); }
function closeOverlay() { ovTok++; $('#overlay').hidden = true; document.body.classList.remove('ov-open'); }
$('#ov-close').onclick = () => { stopShow(); closeOverlay(); };
$('#overlay').addEventListener('click', (e) => { if (e.target.id === 'overlay') { stopShow(); closeOverlay(); } });
const CAR = '<svg width="58" height="26" viewBox="0 0 58 26"><path d="M4 18c0-4 2-6 6-7l8-6c2-1 4-2 7-2h10c3 0 5 1 7 3l5 5c4 1 7 3 7 7v2H4z" fill="#dff7f3"/><path d="M20 6h7v6H14zM30 6h6l5 6H30z" fill="#0b2230"/><circle cx="15" cy="20" r="4.5" fill="#0b2230" stroke="#dff7f3" stroke-width="2"/><circle cx="44" cy="20" r="4.5" fill="#0b2230" stroke="#dff7f3" stroke-width="2"/><rect x="51" y="13" width="5" height="3" rx="1" fill="#ffb627"/></svg>';

// ------------------------------------------------------------------ evidence drop
function addEvidence(ev, name) {
  let rings; try { rings = ringFromEvidence(ev); } catch (e) { rings = []; }
  if (!rings.length) return toast('That file has no tasks in it. Expected the PULSE evidence format (tasks[].latency_us).');
  rings.forEach((ring) => { const i = REQS.findIndex((r) => r.id === ring.id); S.extra[i].push({ ...ring, req: ring.id, id: ring.build || 'evidence' }); });
  stopLive(); S.build = BUILDS - 1; ringMemo.length = 0;
  const first = REQS.findIndex((r) => r.id === rings[0].id);
  focus(first);
  toast(`${name || 'Evidence'}: ${rings.length} new ring${rings.length > 1 ? 's' : ''} · ${rings.map((r) => `${r.task} ${WORD[r.verdict].toLowerCase()}`).join(' · ')}`);
}
async function loadSample() {
  try { const res = await fetch('demo-data/sample_evidence.json'); addEvidence(await res.json(), 'sample_evidence.json'); }
  catch (e) { toast('Could not read demo-data/sample_evidence.json'); }
}
const drop = $('#drop'); let dragN = 0;
addEventListener('dragenter', (e) => { if (e.dataTransfer?.types?.includes('Files')) { dragN++; drop.hidden = false; } });
addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; drop.hidden = true; } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', async (e) => { e.preventDefault(); dragN = 0; drop.hidden = true; const f = e.dataTransfer.files[0]; if (f) readFile(f); });
async function readFile(f) { try { addEvidence(JSON.parse(await f.text()), f.name); } catch (err) { toast(`${f.name} is not valid JSON.`); } }
$('#btn-drop').onclick = () => $('#file').click();
$('#file').onchange = (e) => { const f = e.target.files[0]; if (f) readFile(f); e.target.value = ''; };

// ------------------------------------------------------------------ toast + sources
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 4200); }
$('#sources-body').innerHTML = `
  <p>Heartwood is the visual front of <b>PULSE</b>. The numbers come from a seeded simulation of the PULSE evidence format (the same JSON our QNX target writes). Drop a real evidence file to grow a real ring. Owners are example people.</p>
  <h4>The six rules (limits are our assumptions, chosen from these sources)</h4>
  <ul>
    <li><b>Emergency braking 50 ms.</b> US FMVSS No. 127 (NHTSA final rule, 2024) requires AEB in new light vehicles from September 2029, tested up to 100 km/h. 100 km/h = 2.78 cm per ms.</li>
    <li><b>Mars Pathfinder.</b> 1997 priority inversion fixed by enabling priority inheritance. <a href="https://www.cs.cornell.edu/courses/cs614/1999sp/papers/pathfinder.html" target="_blank" rel="noopener">Account by Mike Jones, with Glenn Reeves (JPL)</a>. QNX mutexes use priority inheritance by default.</li>
    <li><b>Press guard 10 ms.</b> ISO 13855: S = K·T + C, K = 2 mm/ms. <a href="https://www.pilz.com/en-INT/support/law-standards-norms/iso-standards/efficiency-guards/safety-distance" target="_blank" rel="noopener">Pilz</a> · <a href="https://www.keyence.com/ss/products/safetyknowledge/caution/" target="_blank" rel="noopener">Keyence</a></li>
    <li><b>Airbag 5 ms.</b> Full inflation about 30 ms (US patents 6012008, 6270116; SAE 2004-01-1633).</li>
    <li><b>Robot arm 1 ms.</b> 1 kHz control loops in <a href="https://control.ros.org/rolling/doc/ros2_control/controller_manager/doc/userdoc.html" target="_blank" rel="noopener">ros2_control</a>.</li>
    <li><b>Pacemaker 2 ms.</b> Illustrative, based on the public <a href="https://sqrl.cas.mcmaster.ca/_SQRLDocuments/PACEMAKER.pdf" target="_blank" rel="noopener">PACEMAKER system specification</a> (Boston Scientific / McMaster).</li>
  </ul>
  <h4>The method</h4>
  <ul>
    <li><b>Verdict:</b> fail if any run misses its deadline; at risk if the slowest run is within 20% of the limit, or the trend detector fires.</li>
    <li><b>Trend detector:</b> robust baseline (median and MAD) plus CUSUM on the 99th percentile, build over build. The same family of change-point methods MongoDB uses for CI performance (<a href="https://arxiv.org/abs/2003.00584v1" target="_blank" rel="noopener">Daly et al., ICPE 2020</a>).</li>
    <li><b>Tail estimate:</b> Gumbel (extreme value) fit to per-run worst cases, after <a href="https://personals.ac.upc.edu/equinone/docs/2012/ecrts_2012.pdf" target="_blank" rel="noopener">Cucu-Grosjean et al., ECRTS 2012</a>. An estimate, not a proof.</li>
    <li><b>QNX tools:</b> <a href="https://qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/t/tracelogger.html" target="_blank" rel="noopener">tracelogger</a> and kernel event tracing; ClockCycles() timing; pulses for periodic tasks. QEMU timing is not real-time accurate, so absolute numbers come from a Raspberry Pi 5.</li>
    <li><b>Atlassian:</b> Forge app on Jira and Confluence, a <a href="https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/" target="_blank" rel="noopener">Rovo agent</a> (the ranger), an <a href="https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/" target="_blank" rel="noopener">MCP server</a>, and Teamwork Graph links (the roots).</li>
  </ul>
  <h4>Keys</h4>
  <p><kbd>←</kbd> <kbd>→</kbd> chapters · <kbd>T</kbd> story mode · <kbd>Space</kbd> play builds · <kbd>1</kbd>–<kbd>6</kbd> trees · <kbd>W</kbd> weather · <kbd>Esc</kbd> back</p>
  <p style="color:var(--dim)">three.js (MIT), Inter and JetBrains Mono (OFL) are bundled. No network requests.</p>`;
$('#btn-sources').onclick = () => ($('#sources').hidden = !$('#sources').hidden);
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => ($(`#${b.dataset.close}`).hidden = true)));

// ------------------------------------------------------------------ story
const d0 = dustFor(DUST_B), d1 = dustFor(FAIL_B);
const coreExtra = AEBH.builds[FAIL_B].worst - H.with[AEB].builds[0].worst;
const CH = [
  { t: 'Safety has a <i>deadline</i>', beat: 'Safety has a <i>deadline.</i>', secs: 10,
    text: `A car must decide to brake within <b>50 milliseconds</b>. A pacemaker must pulse on time. These timing rules are written in documents, tested once, and forgotten, while every new software build can quietly make the code slower. <span class="f">This forest is six real rules. One is on fire.</span>`,
    go: () => { setMode('without'); setBuild(BUILDS - 1); focus(null); setWeather('calm'); } },
  { t: 'How to read a <i>tree</i>', beat: 'Every rule is a tree.<br/>Every build, <i>a ring.</i>', secs: 10,
    text: `This tree is the <b>emergency-braking</b> rule. Each ring is one software build, from the centre out. A <b>wide ring</b> means lots of time to spare. A <b>thin ring</b> means the margin is shrinking. A <span class="f">burnt scar</span> means a deadline was missed.`,
    go: () => { setMode('without'); setBuild(BUILDS - 1); focus(AEB); } },
  { t: 'Without PULSE, <i>nobody looks</i>', beat: 'What happens when <i>nobody watches</i> the rings?', secs: 13,
    text: `Each build adds a little work to the perception step. The test only says pass or fail, and it keeps saying <span class="t">PASS</span>, so nobody looks. Watch the rings get thinner. At <b>build ${FAIL_B + 1}</b> the brake decision takes longer than 50 ms. <span class="f">The test finally fails, after ${FAIL_B} builds of warning signs.</span>`,
    go: async (tok) => { setMode('without'); focus(AEB); await sleep(700); if (tok()) await playBuilds(0, BUILDS - 1, 820); } },
  { t: 'With PULSE, the tree <i>warns you</i>', beat: 'Now let the forest <i>speak up.</i>', secs: 14,
    text: `PULSE measures every build on QNX and watches the trend, not just pass or fail. At <b>build ${FLAG_B + 1}</b> the tree turns <span class="a">amber</span>: still passing, but drifting. PULSE opens Jira issue <b>${REQS[AEB].issue}</b> and tells the owner, ${REQS[AEB].owner}. It's fixed in build ${FLAG_B + 2}. The rings grow wide again. <span class="t">No fire.</span>`,
    go: async (tok) => { setMode('with'); focus(AEB); await sleep(700); if (tok()) await playBuilds(0, BUILDS - 1, 820); } },
  { t: 'One millisecond, <i>in centimetres</i>', beat: '1 ms sounds tiny.<br/>At 100 km/h it is <i>2.8 cm.</i>', secs: 11,
    text: `Pull a core sample: one run of the braking chain in slow motion. Build ${FAIL_B + 1} without PULSE is <b>${fmt(coreExtra)} ms</b> slower than build 1. The car travels <span class="f">${fmt(coreExtra * 2.78)} cm further</span> before it starts to brake.`,
    go: () => { setMode('without'); setBuild(FAIL_B); focus(AEB); openOverlay('core'); } },
  { t: 'A thousand runs: <i>averages lie</i>', beat: 'Averages <i>lie.</i>', secs: 12,
    text: `Each grain is one run. In build ${DUST_B + 1} the usual 200-run test saw <b>${d0.ci.misses} misses</b> and said PASS. But the slowest runs are creeping towards the red line. From those same 200 runs PULSE predicts about <span class="a">${fmt(d0.est.perThousand)} misses per 1,000</span>. We ran 1,000: <span class="f">${d0.st.misses} missed</span>. The next build, ${d1.st.misses}.`,
    go: () => { setMode('without'); setBuild(DUST_B); focus(AEB); openOverlay('dust'); } },
  { t: 'Make weather on purpose: <i>why QNX</i>', beat: 'Don\'t wait for the storm.<br/><i>Make one.</i>', secs: 14,
    text: `PULSE stress-tests every build. <b>Wind</b>: heavy background work at low priority. QNX's priority scheduler keeps the safety task first. <b>Lightning</b>: a task set too high by mistake. It cuts in and scars the tree. <b>Hail</b>: short bursts. The average stays calm, the slowest runs don't.`,
    actions: [['Wind', () => setWeather('wind')], ['Lightning', () => setWeather('lightning')], ['Hail', () => setWeather('hail')], ['Calm', () => setWeather('calm')]],
    go: async (tok) => { closeOverlay(); setMode('with'); setBuild(BUILDS - 1); focus(AEB); await sleep(1200); if (!tok()) return; setWeather('wind'); await sleep(3800); if (!tok()) return; setWeather('lightning'); await sleep(3800); if (!tok()) return; setWeather('hail'); } },
  { t: 'Roots: <i>who owns it</i>', beat: 'Every tree has <i>roots.</i>', secs: 11,
    text: `Each tree's roots reach the people and the work: the <b>owner</b>, the <b>Jira issue</b>, the <b>build</b> and the <b>evidence file</b>, linked through Atlassian's Teamwork Graph. The lantern is the <b>ranger</b>, our Rovo agent. Ask it which rules got worse, and who owns them.`,
    go: async (tok) => { setWeather('calm'); setMode('with'); setBuild(FLAG_B); S.roots = true; focus(AEB); showRoots(true); await sleep(1500); if (tok()) answer('worse'); } },
  { t: 'The whole <i>forest</i>', beat: 'One forest.<br/>Six machines that <i>must be on time.</i>', secs: 13,
    text: `<b>Mars Pathfinder</b>: in 1997 a priority mix-up kept resetting the lander. See the old scar at build 3, healed by priority inheritance (QNX's default). <b>Robot arm</b>: a logging task got too high a priority in build 11, and was caught the same day. <b>Airbag</b>: noisy but always safe, so PULSE stays quiet. <b>Pacemaker</b>: faster every build.`,
    go: async (tok) => { showRoots(false); setMode('with'); focus(null); await sleep(400); if (tok()) await playBuilds(0, BUILDS - 1, 520); } },
  { t: 'Your turn: <i>grow a ring</i>', beat: 'Your turn.', secs: 8,
    text: `Drop a real QNX evidence file (the JSON our target writes) anywhere on the forest, and a new ring grows on the matching tree. Or click any tree, scrub the builds, ask the ranger, and make some weather.`,
    actions: [['Load sample evidence', () => loadSample()], ['Choose a file…', () => $('#file').click()], ['Explore freely', () => { focus(null); }]],
    go: () => { closeOverlay(); setMode('with'); focus(null); if (!showing) startLive(); else setBuild(BUILDS - 1); } },
];

const rail = $('#rail');
CH.forEach((c, k) => { const b = el('button', '', `<b>${String(k + 1).padStart(2, '0')}</b><span>${c.t.replace(/<[^>]+>/g, '')}</span>`); b.onclick = () => { stopShow(); goChapter(k); }; rail.appendChild(b); });
let chTok = 0;
async function goChapter(k, { beat = true } = {}) {
  hideTitle(); k = Math.max(0, Math.min(CH.length - 1, k)); S.chapter = k; const c = CH[k]; const tok = ++chTok; const alive = () => tok === chTok;
  stopPlay(); stopLive(); closeOverlay(); setWeather('calm'); if (k !== 7) { S.roots = false; showRoots(false); }
  [...rail.children].forEach((b, j) => { b.classList.toggle('on', j === k); b.classList.toggle('done', j < k); });
  const cap = $('#caption'); cap.classList.add('swap');
  if (beat) await showBeat(k, c.beat); if (!alive()) return;
  $('#cap-kicker').textContent = `[${String(k + 1).padStart(2, '0')}] · ${String(k + 1).padStart(2, '0')} / ${CH.length}`;
  $('#cap-title').innerHTML = c.t; $('#cap-text').innerHTML = c.text;
  const acts = $('#cap-actions'); acts.innerHTML = '';
  (c.actions || []).forEach(([label, fn]) => { const b = el('button', '', label); b.onclick = () => { stopShow(); fn(); }; acts.appendChild(b); });
  $('#cap-progress i').style.width = `${((k + 1) / CH.length) * 100}%`;
  $('#next').innerHTML = k === CH.length - 1 ? 'Start over <span>↺</span>' : 'Next <span>&#8594;</span>';
  cap.classList.remove('swap');
  try { await c.go(alive); } catch (e) { console.warn(e); }
}
// the "beat": one big line, full screen, before each chapter
const beatEl = el('div', '', ''); beatEl.id = 'beat'; document.body.appendChild(beatEl);
async function showBeat(k, html) {
  beatEl.innerHTML = `<div class="beat-n">[${String(k + 1).padStart(2, '0')}]</div><div class="beat-line"></div><div class="beat-t">${html}</div>`;
  beatEl.className = 'on'; await sleep(showing ? 1900 : 1500); beatEl.className = 'off'; await sleep(350); beatEl.className = '';
}
$('#prev').onclick = () => { stopShow(); goChapter(S.chapter - 1); };
$('#next').onclick = () => { stopShow(); goChapter(S.chapter === CH.length - 1 ? 0 : S.chapter + 1); };

// story mode: the whole thing plays by itself (for the demo video)
let showing = 0;
const TOTAL = CH.reduce((a, c) => a + c.secs + 1.9, 0);
async function playShow() {
  const id = ++showing; document.body.classList.add('showing'); $('#cap-show').hidden = false; hideTitle();
  const t0 = performance.now(); const clock = setInterval(() => { if (id !== showing) return clearInterval(clock); const s = (performance.now() - t0) / 1000; $('#show-time').textContent = `${mmss(s)} / ${mmss(TOTAL)}`; }, 250);
  for (let k = 0; k < CH.length; k++) { if (id !== showing) return; goChapter(k); await sleep((CH[k].secs + 2.25) * 1000); }
  if (id === showing) { stopShow(); toast('That was Heartwood. Press T to watch again, or explore.'); }
}
function stopShow() { if (!showing) return; showing = 0; document.body.classList.remove('showing'); $('#cap-show').hidden = true; }
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
$('#btn-story').onclick = () => (showing ? stopShow() : playShow());

// ------------------------------------------------------------------ render all
function render() { renderTrees(); renderTicks(); updateLabels(); renderCard(); if (S.roots && S.focus != null) showRoots(true); }

// ------------------------------------------------------------------ title screen
const title = $('#title');
drawRings($('#title-rings'), REQS[AEB], H.with[AEB].builds.map((b) => ({ ...b })), BUILDS - 1, null);
// six live ring slices float around the title, like photographs on a table
const floaters = el('div', 'floaters'); title.insertBefore(floaters, title.querySelector('.title-inner'));
const SPOTS = [[-38, -24, 1.1], [33, -28, 0.9], [-42, 18, 0.8], [40, 16, 1.15], [-20, 34, 0.7], [22, 36, 0.75]];
REQS.forEach((r, i) => {
  const f = el('figure', 'floater'); const c = el('canvas'); c.width = c.height = 320;
  const l = H.without[i].builds.map((b) => ({ ...b, verdict: vfor('with', H.with[i].builds[b.b]) }));
  drawRings(c, r, H.with[i].builds, BUILDS - 1, null);
  f.appendChild(c); f.appendChild(el('figcaption', '', `${r.short}<small>${fmt(r.limit)} ms</small>`));
  const [x, y, s] = SPOTS[i]; f.style.setProperty('--x', `${x}vw`); f.style.setProperty('--y', `${y}vh`); f.style.setProperty('--s', s); f.style.setProperty('--d', `${i * 0.12}s`);
  floaters.appendChild(f);
});
title.addEventListener('pointermove', (e) => { const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5; floaters.style.transform = `translate(${x * -26}px, ${y * -18}px)`; $('#title .title-inner').style.transform = `translate(${x * 8}px, ${y * 6}px)`; });
function hideTitle() { title.classList.add('gone'); }
$('#begin').onclick = () => { hideTitle(); goChapter(0); };
$('#begin-show').onclick = () => playShow();
$('#explore').onclick = () => { hideTitle(); setMode('with'); focus(null); goChapter(9, { beat: false }); };
$('#begin-show').textContent = `Watch it play (${mmss(TOTAL)})`;

// ------------------------------------------------------------------ keys
addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea')) return;
  const k = e.key;
  if (k === 'Escape') { stopShow(); if (!$('#overlay').hidden) return closeOverlay(); if (!$('#sources').hidden) return ($('#sources').hidden = true); if (S.focus != null) return focus(null); }
  if (!title.classList.contains('gone')) { if (k === 'Enter') $('#begin').click(); if (k === 't' || k === 'T') playShow(); return; }
  if (k === 'ArrowRight') { stopShow(); goChapter(S.chapter + 1); }
  if (k === 'ArrowLeft') { stopShow(); goChapter(S.chapter - 1); }
  if (k === 't' || k === 'T') showing ? stopShow() : playShow();
  if (k === ' ') { e.preventDefault(); $('#play').click(); }
  if (k >= '1' && k <= '6') { stopShow(); focus(+k - 1); }
  if (k === 's' || k === 'S') $('#btn-sources').click();
  if (k === 'w' || k === 'W') { const order = ['calm', 'wind', 'lightning', 'hail']; setWeather(order[(order.indexOf(S.weather) + 1) % 4]); }
});

// ------------------------------------------------------------------ start
setMode('with'); render(); requestAnimationFrame(placeGlider);
if (location.hash === '#story') playShow();
else if (location.hash === '#explore') $('#explore').click();
window.__hw = { S, H, REQS, goChapter, focus, setWeather, openOverlay, closeOverlay, playShow, stopShow, setBuild, setMode, addEvidence, loadSample, forest, TOTAL };
