{
const $ = i => document.getElementById(i), $$ = s => [...document.querySelectorAll(s)];
const KEY = 'board-filters-2', MARKS = 'board-marks', DAY = 864e5;
const BOARDS = ['YC jobs', 'Ashby', 'Greenhouse', 'Lever', 'Hacker News', 'LinkedIn'];
const START = { off: [], yc: false, where: 'me', level: 'ok', age: '30', sort: 'new', show: 'todo', q: '' };
const load = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return { ...d }; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
let f = { ...load(KEY, START), q: '' }, marks = load(MARKS, {}), jobs = [], meta = null, live = null, limit = 50, checked = null, busy = false, undo = null, toastTimer;

const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k.filter(x => x != null && x !== false && x !== '')); return e; };
const icon = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-' + n); s.setAttribute('aria-hidden', 'true'); s.append(u); return s; };
const hours = j => Math.max(0, (Date.now() - new Date(j.posted)) / 36e5);
const short = h => h < 1 ? '<1h' : h < 48 ? Math.floor(h) + 'h' : Math.floor(h / 24) + 'd';
const ago = t => { const m = Math.round((Date.now() - new Date(t)) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 2880 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; };
const safe = u => /^https:\/\//.test(u || '') ? u : '#';
const mark = j => marks[j.id] || {};
// your own note wins over the daily LinkedIn figure
const countOf = j => mark(j).count ?? j.applicants ?? null;
function setMark(id, p) { marks = { ...marks, [id]: { ...marks[id], ...p } }; if (!store(MARKS, marks)) toast('This browser would not save that change.'); }

// "47", "Over 100 applicants", "Be among the first 25 applicants" -> number plus how to show it
function parseCount(s) {
  const n = (s.match(/\d[\d,]*/) || [])[0]; if (!n) return null;
  const v = +n.replace(/,/g, '');
  return /first|under|fewer|</i.test(s) ? { count: v - 1, label: 'Under ' + v } : /over|more|\+/i.test(s) ? { count: v, label: v + '+' } : { count: v, label: String(v) };
}

const passes = (j, skip) => hours(j) <= f.age * 24
  && (skip === 'board' || !f.off.includes(j.source)) && (!f.yc || j.batch)
  && (f.where === 'all' || (f.where === 'me' ? j.where === 'India' || j.where === 'Remote' || j.visa === 'yes' || j.visa === 'open' : f.where === 'India' ? j.where === 'India' : j.where === 'India' || j.where === 'Remote'))
  && (f.level === 'all' || (f.level === 'Junior' ? j.level === 'Junior' : j.level !== 'Senior' && !(j.years >= 4)))
  && (!f.q || [j.company, j.title, j.loc, j.about].join(' ').toLowerCase().includes(f.q.toLowerCase()));
const inTab = (j, t) => t === 'todo' ? !mark(j).status : mark(j).status === t;

function row(j) {
  const h = hours(j), m = mark(j), title = el('a', { href: safe(j.url), target: '_blank', rel: 'noopener', textContent: j.title });
  const tag = (t, c = '') => el('span', { className: c, textContent: t });
  const tags = el('div', { className: 'tags' },
    j.live && tag('Just found', 'hot'), countOf(j) != null && countOf(j) < 25 && tag('Few applicants', 'good'),
    j.years === 0 && tag('New grads OK', 'good'), j.years > 0 && tag(`${j.years}+ years`), j.visa === 'open' && tag('No US visa needed', 'good'), j.visa === 'yes' && tag('Sponsors visas', 'good'),
    j.visa === 'no' && j.where !== 'India' && tag('US work rights needed'), j.where === 'Remote, region limits' && tag('Remote in some regions'), j.pay && tag(j.pay), tag(j.source), tag(`Fit ${j.fit}/100`));
  const shown = m.label ?? m.count ?? (j.applicants == null ? '' : j.applicants >= 200 ? '200+' : j.applicants <= 25 ? 'Up to 25' : j.applicants);
  const input = el('input', { id: 'c-' + j.id, placeholder: 'Unknown', value: shown, autocomplete: 'off', title: 'Type a number or paste LinkedIn’s wording' });
  input.onchange = () => {
    const p = parseCount(input.value);
    if (!p && input.value.trim()) { toast('Type a number, such as 40 or 100+.'); input.value = shown; return; }
    setMark(j.id, p ? { ...p, countAt: new Date().toISOString(), was: m.count != null ? { label: m.label ?? String(m.count), at: m.countAt } : null } : { count: null, label: null, countAt: null, was: null });
    draw();
  };
  const act = (s, text, ic, only) => {
    const on = m.status === s, b = el('button', { type: 'button', className: 'btn' + (only ? ' icon' : '') + (on ? ' done' : '') }, icon(on ? 'check' : ic), only ? null : on ? 'Applied' : text);
    b.setAttribute('aria-label', (on ? 'Move back to To apply: ' : text + ': ') + j.title + ' at ' + j.company); if (only) b.title = on ? 'Move back' : text;
    b.onclick = () => move(j, on ? null : s, box); return b;
  };
  const look = j.linkedin ? safe(j.linkedin) : 'https://www.linkedin.com/jobs/search/?sortBy=DD&keywords=' + encodeURIComponent(j.company + ' ' + j.title);
  const box = el('article', { className: 'job' + (h < 24 ? ' new' : '') },
    el('div', { className: 'age', textContent: short(h), title: 'Posted ' + new Date(j.posted).toLocaleString() }),
    el('div', {}, el('h3', {}, title),
      el('p', { className: 'co' }, el('strong', { textContent: j.company }), [j.batch && ', YC ' + j.batch, j.size && `, ${j.size} people`].filter(Boolean).join('') + (j.loc ? ' in ' + j.loc : '')),
      j.about && el('p', { className: 'about', textContent: j.about }), tags,
      j.reposted && el('p', { className: 'warn', textContent: 'Older than it looks: first listed on YC around ' + new Date(j.reposted).toLocaleDateString([], { month: 'short', year: 'numeric' }) })),
    el('div', { className: 'side' }, el('div', { className: 'acts' }, act('applied', 'Mark applied', 'check'), act('skip', 'Skip', 'x', true)),
      el('label', { className: 'count' }, 'Applicants', input),
      m.countAt ? el('small', { textContent: `You noted ${ago(m.countAt)}` + (m.was ? `, was ${m.was.label}` : '') }) : j.countAt && el('small', { textContent: `LinkedIn, ${ago(j.countAt)}` + (j.was != null ? `, was ${j.was}` : '') }),
      el('a', { href: look, target: '_blank', rel: 'noopener', textContent: j.linkedin ? 'Open on LinkedIn' : 'Look up on LinkedIn' })));
  return box;
}

function move(j, status, box) {
  const before = mark(j).status ?? null;
  const next = box.nextElementSibling?.querySelector?.('.acts button') || box.previousElementSibling?.querySelector?.('.acts button');
  const nextId = next?.closest('.job').querySelector('input').id;
  setMark(j.id, { status, at: new Date().toISOString() });
  box.classList.add('leaving');
  setTimeout(() => { draw(); (nextId && $(nextId)?.closest('.job').querySelector('.acts button') || $('list')).focus({ preventScroll: true }); }, matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 220);
  toast(`${j.title} ${status === 'applied' ? 'marked as applied' : status === 'skip' ? 'skipped' : 'moved back to To apply'}`, () => { setMark(j.id, { status: before }); draw(); });
}
function toast(text, back) {
  clearTimeout(toastTimer); undo = back || null; $('toast').hidden = false;
  $('toast').firstElementChild.textContent = text; $('toast').lastElementChild.hidden = !back;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}
$('toast').lastElementChild.onclick = () => { undo?.(); $('toast').hidden = true; };

function draw() {
  const hit = jobs.filter(j => passes(j)), r = hit.filter(j => inTab(j, f.show)).sort((a, b) => hours(a) - hours(b));
  if (f.sort === 'fit') r.sort((a, b) => b.fit - a.fit);
  if (f.sort === 'few') r.sort((a, b) => (countOf(a) ?? 1e9) - (countOf(b) ?? 1e9));
  $$('.tabs button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.show === f.show); b.lastElementChild.textContent = hit.filter(j => inTab(j, b.dataset.show)).length; });
  const pool = jobs.filter(j => passes(j, 'board') && inTab(j, f.show));
  $$('#boards .opt').forEach(o => { o.lastElementChild.textContent = pool.filter(j => j.source === o.dataset.b).length; o.hidden = o.dataset.b === 'LinkedIn' && !jobs.some(j => j.source === 'LinkedIn'); });
  const shown = r.slice(0, limit), out = [];
  if (f.sort === 'new') {
    for (const [name, lo, hi] of [['Last 24 hours', 0, 24], ['This week', 24, 168], ['Earlier', 168, 1e9]]) {
      const g = shown.filter(j => hours(j) >= lo && hours(j) < hi);
      if (g.length) out.push(el('h2', {}, name, el('span', { textContent: r.filter(j => hours(j) >= lo && hours(j) < hi).length })), ...g.map(row));
    }
  } else out.push(...shown.map(row));
  if (!r.length) {
    const b = el('button', { type: 'button', className: 'btn', textContent: 'Reset filters', onclick: reset });
    const t = f.show === 'todo' ? ['No jobs match these filters', 'Try a longer period, another place or more job boards.'] : f.show === 'applied' ? ['Nothing marked as applied here', 'Press “Mark applied” on a job and it moves to this tab.'] : ['Nothing skipped here', 'Jobs you skip move to this tab, so you can bring them back.'];
    out.push(el('div', { className: 'empty' }, el('h3', { textContent: t[0] }), el('p', { textContent: t[1] }), f.show === 'todo' && b));
  }
  $('list').replaceChildren(...out); $('more').hidden = r.length <= limit;
  const n = f.off.length + (f.yc ? 1 : 0) + ['where', 'level', 'age'].filter(k => f[k] !== START[k]).length; $('active').hidden = !n; $('active').textContent = n;
  const { q, ...keep } = f; store(KEY, keep);
}
function sync() {
  for (const n of ['where', 'level', 'age']) { const i = document.querySelector(`[name=${n}][value="${f[n]}"]`); if (i) i.checked = true; else { f[n] = START[n]; document.querySelector(`[name=${n}][value="${f[n]}"]`).checked = true; } }
  $$('#boards input').forEach(i => { i.checked = !f.off.includes(i.value); }); $('yc').checked = f.yc; $('sort').value = f.sort; $('q').value = f.q;
}
function reset() { f = { ...START, off: [], show: f.show, sort: f.sort }; limit = 50; sync(); draw(); }

function status(text) {
  if (text) { $('status').textContent = text; return; }
  if (!meta) return;
  $('status').textContent = checked ? `Company feeds checked ${ago(checked.at)}${checked.failed ? `, ${checked.failed} did not answer` : ''}. Full refresh ${ago(meta.updated)}` : `Full refresh ${ago(meta.updated)}`;
}
async function loadJobs() {
  const d = await (await fetch('jobs.json?t=' + Math.floor(Date.now() / 6e4), { cache: 'no-cache' })).json();
  if (meta?.updated === d.meta.updated) return;
  const known = new Set(d.jobs.map(j => j.url)); jobs = [...d.jobs, ...jobs.filter(j => j.live && !known.has(j.url))]; meta = d.meta; 
}
// The full list comes from the scheduled refresh. Company feeds can also be read from here directly.
async function check() {
  if (busy) return; busy = true; $('check').disabled = true; $('check').classList.add('busy');
  try {
    await loadJobs(); live ??= await (await fetch('live.json')).json(); LIVE.setRules(live.rules);
    const { fresh, failed } = await LIVE.check(live.feeds, new Set(jobs.map(j => j.url)), (a, b) => status(`Checking company feeds, ${a} of ${b}`));
    jobs = [...jobs, ...fresh]; checked = { at: Date.now(), failed }; status();
    if (fresh.length) { const n = fresh.filter(j => passes(j)).length; toast(`${fresh.length} new ${fresh.length === 1 ? 'job' : 'jobs'} found${n < fresh.length ? `, ${n} match your filters` : ''}`); }
    if (!document.activeElement?.id.startsWith('c-')) draw();
  } catch { status('The check did not finish. Press “Check now” to try again.'); }
  busy = false; $('check').disabled = false; $('check').classList.remove('busy');
}

for (const b of BOARDS) { const o = el('label', { className: 'opt' }, el('input', { type: 'checkbox', value: b }), el('span', { textContent: b }), el('b')); o.dataset.b = b; $('boards').append(o); }
sync();
$('filters').onsubmit = e => e.preventDefault();
$('filters').onchange = () => {
  f.off = $$('#boards input').filter(i => !i.checked).map(i => i.value); f.yc = $('yc').checked;
  for (const n of ['where', 'level', 'age']) f[n] = document.querySelector(`[name=${n}]:checked`).value;
  limit = 50; draw();
};
$('q').oninput = () => { f.q = $('q').value.trim(); limit = 50; draw(); };
$('sort').onchange = () => { f.sort = $('sort').value; draw(); };
$$('.tabs button').forEach(b => { b.onclick = () => { f.show = b.dataset.show; limit = 50; draw(); }; });
$('reset').onclick = reset; $('more').onclick = () => { limit += 50; draw(); }; $('check').onclick = check;
$('toggle').onclick = () => $('toggle').setAttribute('aria-expanded', $('filters').classList.toggle('open'));

loadJobs().then(() => {
  draw(); status();
  const auto = () => { if (!document.hidden && !navigator.connection?.saveData && (!checked || Date.now() - checked.at > 10 * 6e4 - 5e3)) check(); };
  auto(); setInterval(() => { status(busy ? $('status').textContent : ''); auto(); }, 6e4);
  document.addEventListener('visibilitychange', auto);
}).catch(() => { $('list').replaceChildren(el('div', { className: 'empty' }, el('h3', { textContent: 'The job list did not load' }), el('p', { textContent: 'Check your connection and reload the page.' }))); status('Not loaded'); });
}
