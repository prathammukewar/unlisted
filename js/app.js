import { AUTHOR_URL, REPO_URL, SITE_URL, GOATCOUNTER } from './config.js';
import { levers, sites, brands, gone, stats, paidPrice, laws, lawStatesOn, requestTargets } from './data.js';
import {
  toISO,
  formatDate,
  sanitizeState,
  progressHash,
  readProgressHash,
  mergeProgress,
  isComplete,
  recheckInfo,
  countProgress,
  familyOf,
  sitesOffCount,
  sitesReachable,
  buildRequest,
  buildICS,
  planReminders,
  shareHeadline,
} from './core.js';
import { drawShareCard } from './share.js';

const KEY = 'unlisted:v1';
const THEME_KEY = 'unlisted:theme';
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const allItems = [...levers, ...sites];
const byId = new Map(allItems.map((it) => [it.id, it]));
const brandById = new Map(brands.map((b) => [b.id, b]));

let state = loadState();
const today = () => toISO(new Date());

/* ---------- storage ---------- */

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    const clean = sanitizeState(raw.items);
    for (const id of Object.keys(clean)) if (!byId.has(id)) delete clean[id];
    return clean;
  } catch {
    return {};
  }
}

function saveState() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, items: state }));
  } catch {
    /* private mode or storage blocked: progress lasts for this visit only */
  }
}

// Opening a progress link adds it to whatever is already here, then tidies the address bar.
function openProgressLink() {
  const linked = readProgressHash(location.hash);
  for (const id of Object.keys(linked)) if (!byId.has(id)) delete linked[id];
  if (location.hash.startsWith('#progress=')) history.replaceState(null, '', location.pathname);
  const n = Object.keys(linked).length;
  if (!n) return 0;
  state = mergeProgress(state, linked);
  saveState();
  return n;
}

/* ---------- theme ---------- */

function currentTheme() {
  const set = document.documentElement.getAttribute('data-theme');
  if (set) return set;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function syncThemeButton() {
  const t = currentTheme();
  $('theme-toggle').setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}

function initTheme() {
  syncThemeButton();
  $('theme-toggle').addEventListener('click', () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
    syncThemeButton();
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', syncThemeButton);
}

/* ---------- small UI helpers ---------- */

let toastTimer;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function flash(el, msg) {
  el.textContent = msg;
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.textContent = ''), 3000);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    ta.remove();
    return ok;
  }
}

const sources = (s) => (Array.isArray(s) ? s : [s]);
const hostOf = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};

const CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const EXT_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

function diffDots(n) {
  return `<span class="diff-dots" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
}

const DIFF = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };

// Link text for a list of sources: the host, numbered when a host repeats.
function sourceLinks(list) {
  const seen = {};
  return list
    .map((u) => {
      const h = hostOf(u);
      seen[h] = (seen[h] || 0) + 1;
      const label = seen[h] > 1 ? `${h} (${seen[h]})` : h;
      return `<a href="${esc(u)}" rel="noopener noreferrer" target="_blank">${esc(label)}</a>`;
    })
    .join(', ');
}

const CHECKED_LABELS = { '2026-09': 'Sep 2026', '2026-12': 'Dec 2026' };

function sourceLine(it) {
  const links = sourceLinks(sources(it.source));
  return `<p class="src-line">Source: ${links} · checked ${esc(CHECKED_LABELS[it.checked] || it.checked)} · <span class="conf" title="How sure we are these steps are current">${esc(it.confidence)} confidence</span></p>`;
}

/* ---------- render: facts ---------- */

function renderFacts() {
  $('facts').innerHTML = stats
    .map(
      (s) => `<div class="fact">
        <span class="fact-num">${esc(s.value)}</span>
        <p>${esc(s.text)}</p>
        <span class="src">Source: <a href="${esc(sources(s.source)[0])}" rel="noopener noreferrer" target="_blank">${esc(s.sourceLabel)}</a></span>
      </div>`
    )
    .join('');
  if (paidPrice) {
    $('hero-fine').innerHTML = `${esc(paidPrice.heroLine)} <span class="src">Source: <a href="${esc(sources(paidPrice.source)[0])}" rel="noopener noreferrer" target="_blank">${esc(paidPrice.sourceLabel)}</a></span>`;
  }
}

function renderLawPanel() {
  const del = lawStatesOn(today()).filter((c) => c !== 'NV').map((c) => laws[c].state);
  const list = del.slice(0, -1).join(', ') + ' and ' + del[del.length - 1];
  $('law-panel').innerHTML = `<h3>Your state may give you a legal right to this</h3>
    <p>${del.length} states have a privacy law with a right to delete: ${esc(list)}. In Iowa and Utah it only covers data you gave a company yourself. Nevada lets you tell data brokers to stop selling your information. The <a href="#request">email request</a> below cites the right law for your state.</p>
    <p class="src">Most of these laws only cover companies above a certain size, and all of them leave out "publicly available" information. Sources are linked from each state in the request section.</p>`;
}

/* ---------- render: cards ---------- */

function checkControl(it) {
  return `<label class="check">
    <input type="checkbox" data-act="toggle" data-id="${esc(it.id)}" aria-label="Done: ${esc(it.name)}" aria-describedby="status-${esc(it.id)}">
    <span class="check-box">${CHECK_SVG}</span>
    <span class="check-label" aria-hidden="true">Done</span>
  </label>`;
}

function stepsBlock(it) {
  const notes = (it.notes || []).map((n) => `<p>${esc(n)}</p>`).join('');
  return `<details class="how">
    <summary>How to do it</summary>
    <ol class="steps">${it.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    ${notes ? `<div class="how-notes">${notes}</div>` : ''}
    ${sourceLine(it)}
  </details>`;
}

function renderLevers() {
  $('lever-list').innerHTML = levers
    .map(
      (it, i) => `<article class="card lever" id="item-${esc(it.id)}" data-id="${esc(it.id)}" aria-labelledby="title-${esc(it.id)}">
      <div class="card-top">
        <div class="card-title">
          <p class="card-kicker"><span>Lever ${i + 1}</span><span>${esc(it.who)}</span></p>
          <h3 id="title-${esc(it.id)}">${esc(it.name)}</h3>
        </div>
        ${checkControl(it)}
      </div>
      <p class="card-why">${esc(it.why)}</p>
      <dl class="meta">
        <div><dt>Cost</dt><dd>${esc(it.cost)}</dd></div>
        <div><dt>Takes</dt><dd>${esc(it.time)}</dd></div>
      </dl>
      ${stepsBlock(it)}
      <div class="card-actions">
        ${(it.links || [])
          .map((l) => `<a class="btn btn-small" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ${EXT_SVG}</a>`)
          .join('')}
        <a class="btn btn-small${it.links ? ' btn-quiet' : ''}" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">${esc(it.urlLabel)} ${EXT_SVG}</a>
        ${it.skipLabel ? `<button class="linkish" type="button" data-act="skip" data-id="${esc(it.id)}">${esc(it.skipLabel)}</button>` : ''}
      </div>
      <p class="status" id="status-${esc(it.id)}"></p>
      <button class="linkish fold-btn" type="button" data-act="fold" data-id="${esc(it.id)}" aria-expanded="false" hidden>Show the steps</button>
    </article>`
    )
    .join('');
}

function familyNote(it) {
  const covered = (it.covers || []).map((b) => brandById.get(b)).filter(Boolean);
  const bundle = (it.bundle || []).map((b) => brandById.get(b)).filter(Boolean);
  const names = (list) =>
    list.length > 1 ? list.slice(0, -1).map((b) => esc(b.name)).join(', ') + ' and ' + esc(list[list.length - 1].name) : esc(list[0].name);
  if (covered.length)
    return `<p class="covers"><strong>One opt-out, ${covered.length + 1} sites</strong>Also covers ${names(covered)}.</p>`;
  if (bundle.length)
    return `<p class="covers covers-bundle"><strong>One company, ${bundle.length + 1} sites, ${bundle.length + 1} forms</strong>Same opt-out on ${names(bundle)}. Check this off when all of them are done.</p>`;
  return '';
}

function linkButtons(list) {
  return (list || [])
    .map((l) => `<a class="btn btn-small btn-quiet" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ${EXT_SVG}</a>`)
    .join('');
}

const GROUPS = {
  family: ['Start here: one company, many sites', ''],
  search: ['The free lookup sites', "Anyone can see these without an account, which is exactly the problem. Most take a name, an email and a captcha."],
  broker: ['The brokers behind the scenes', "You won't find a public listing on these, but they sell and share data that ends up elsewhere."],
};

function renderSites() {
  let lastGroup = null;
  $('site-list').innerHTML = sites
    .map((it, i) => {
      const g = it.group || 'search';
      let head = '';
      if (g !== lastGroup) {
        lastGroup = g;
        let blurb = GROUPS[g][1];
        if (g === 'family') {
          const fam = sites.filter((s) => s.group === 'family');
          const n = fam.reduce((sum, s) => sum + 1 + familyOf(s).length, 0);
          blurb = `These ${fam.length} cards cover ${n} sites between them, so they come first.`;
        }
        head = `<div class="list-group" data-group="${g}"><h3>${esc(GROUPS[g][0])}</h3><p>${esc(blurb)}</p></div>`;
      }
      return head + `<article class="card site" id="item-${esc(it.id)}" data-id="${esc(it.id)}" aria-labelledby="title-${esc(it.id)}">
      <div class="card-top">
        <span class="rank" aria-hidden="true">${i + 1}</span>
        <div class="card-title">
          <p class="card-kicker"><span>${esc(it.kind)}</span></p>
          <h3 id="title-${esc(it.id)}"><span class="sr-only">${i + 1}. </span>${esc(it.name)}</h3>
          <p class="card-domain">${esc(it.domain)}</p>
        </div>
        ${checkControl(it)}
      </div>
      ${it.why ? `<p class="card-why">${esc(it.why)}</p>` : ''}
      ${familyNote(it)}
      <p class="sr-only shows-label" id="shows-${esc(it.id)}">Shows:</p>
      <ul class="shows" aria-labelledby="shows-${esc(it.id)}">${it.shows.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
      <dl class="meta">
        <div><dt>Asks for</dt><dd>${esc(it.needs)}</dd></div>
        <div><dt>Gone in</dt><dd>${esc(it.time)}</dd></div>
        <div><dt>Comes back?</dt><dd>${esc(it.comesBackShort)}</dd></div>
        <div><dt>Difficulty</dt><dd><span class="diff">${diffDots(it.difficulty)} ${DIFF[it.difficulty]}</span></dd></div>
      </dl>
      <p class="brand-note" data-brand-note hidden></p>
      ${stepsBlock(it)}
      <div class="card-actions">
        <a class="btn btn-small" href="${esc(it.optOutUrl)}" target="_blank" rel="noopener noreferrer">Open opt-out page ${EXT_SVG}</a>
        ${linkButtons(it.links)}
        <button class="linkish" type="button" data-act="clear" data-id="${esc(it.id)}">I'm not listed here</button>
      </div>
      <p class="status" id="status-${esc(it.id)}"></p>
      <button class="linkish fold-btn" type="button" data-act="fold" data-id="${esc(it.id)}" aria-expanded="false" hidden>Show the steps</button>
    </article>`;
    })
    .join('');
}

function renderGone() {
  $('gone-list').innerHTML = gone
    .map((g) => {
      const links = sourceLinks(sources(g.source));
      return `<li><strong>${esc(g.name)}</strong> ${esc(g.text)} <span class="src">Source: ${links}</span></li>`;
    })
    .join('');
}

/* ---------- state changes ---------- */

// Finished cards the reader opened again. Not saved.
const opened = new Set();

function setEntry(id, entry, announce) {
  opened.delete(id);
  if (entry) state[id] = entry;
  else delete state[id];
  saveState();
  update(announce);
}

function onListClick(e) {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const id = btn.dataset.id;
  const it = byId.get(id);
  if (!it) return;
  const act = btn.dataset.act;
  if (act === 'fold') {
    if (opened.has(id)) opened.delete(id);
    else opened.add(id);
    update();
    keepInView(id);
    return;
  }
  if (act === 'clear') setEntry(id, { status: 'clear', date: today() }, `Marked ${it.name} as not listed.`);
  else if (act === 'skip') setEntry(id, { status: 'skip', date: today() }, `Skipped ${it.name}.`);
  else if (act === 'undo') setEntry(id, null, `Reset ${it.name}.`);
  else if (act === 'recheck') {
    const cur = state[id];
    setEntry(id, { status: cur ? cur.status : 'done', date: today() }, `Re-checked ${it.name} today.`);
  }
  // The button that was pressed is gone now, so hand the focus to the card's checkbox.
  $(`item-${id}`).querySelector('input[data-act="toggle"]')?.focus({ preventScroll: true });
  keepInView(id);
}

/** Folding a card can pull it above the top of the screen. Bring it back if so. */
function keepInView(id) {
  const card = $(`item-${id}`);
  const bar = document.querySelector('.topbar').offsetHeight;
  if (card.getBoundingClientRect().top < bar) card.scrollIntoView({ behavior: 'instant', block: 'start' });
}

function onListChange(e) {
  const input = e.target.closest('input[data-act="toggle"]');
  if (!input) return;
  const it = byId.get(input.dataset.id);
  if (!it) return;
  if (input.checked) setEntry(it.id, { status: 'done', date: today() }, `Marked ${it.name} done.`);
  else setEntry(it.id, null, `Unmarked ${it.name}.`);
}

/* ---------- update everything that depends on state ---------- */

function statusHtml(it, entry, t) {
  if (!entry) return '';
  if (entry.status === 'skip') {
    return `<span>Skipped. Doesn't apply to you.</span><button class="linkish" type="button" data-act="undo" data-id="${esc(it.id)}">Undo</button>`;
  }
  const verb = entry.status === 'clear' ? 'Not listed as of' : it.doneVerb || 'Done';
  let html = `<span class="when">${esc(verb)} ${esc(formatDate(entry.date))}</span>`;
  const info = recheckInfo(entry, it.recheckDays, t);
  if (info) {
    if (info.due) html += `<span class="due">Re-check due now</span>`;
    else html += `<span>Re-check ${esc(formatDate(info.next))}</span>`;
    if (info.due || info.daysLeft <= 14)
      html += `<button class="linkish" type="button" data-act="recheck" data-id="${esc(it.id)}">I checked again today</button>`;
  } else if (it.afterNote) {
    html += `<span>${esc(it.afterNote)}</span>`;
  }
  if (entry.status === 'clear')
    html += `<button class="linkish" type="button" data-act="undo" data-id="${esc(it.id)}">Undo</button>`;
  return html;
}

const CIRC = 2 * Math.PI * 50;
let lastPct = -1;

function update(announce) {
  const t = today();
  const firstOpenItem = allItems.find((it) => !state[it.id]);

  for (const it of allItems) {
    const card = $(`item-${it.id}`);
    if (!card) continue;
    const entry = state[it.id];
    const complete = isComplete(entry);
    card.classList.toggle('is-complete', complete);
    card.classList.toggle('is-skipped', entry?.status === 'skip');
    card.classList.toggle('is-next', firstOpenItem === it);
    // A finished card folds up, until its re-check is due and the steps matter again.
    const canFold = !!entry && !recheckInfo(entry, it.recheckDays, t)?.due;
    const folded = canFold && !opened.has(it.id);
    card.classList.toggle('is-folded', folded);
    const fold = card.querySelector('.fold-btn');
    fold.hidden = !canFold;
    fold.textContent = folded ? 'Show the steps' : 'Hide the steps';
    fold.setAttribute('aria-expanded', String(!folded));
    const box = card.querySelector('input[data-act="toggle"]');
    if (box) box.checked = complete;
    const kicker = card.querySelector('.card-kicker');
    kicker.querySelector('.next-flag')?.remove();
    if (firstOpenItem === it) kicker.insertAdjacentHTML('afterbegin', '<span class="next-flag">Next up</span>');
    const clearBtn = card.querySelector('button[data-act="clear"]');
    if (clearBtn) clearBtn.hidden = !!entry;
    const skipBtn = card.querySelector('button[data-act="skip"]');
    if (skipBtn) skipBtn.hidden = !!entry;
    const label = card.querySelector('.shows-label');
    if (label) label.textContent = complete ? 'Was showing:' : 'Shows:';
    $(`status-${it.id}`).innerHTML = statusHtml(it, entry, t);
  }

  // progress
  const p = countProgress(allItems, state);
  const pct = p.pct;
  const off = sitesOffCount(sites, state);
  $('ring-fill').setAttribute('stroke-dashoffset', String(CIRC * (1 - pct)));
  $('ring-count').textContent = `${p.done}/${p.total}`;
  $('tracker-pct').textContent = `${Math.round(pct * 100)}%`;
  $('topbar-fill').style.width = `${pct * 100}%`;
  $('off-count').textContent = String(off);
  $('off-label').textContent = `${off === 1 ? "site you're off" : "sites you're off"}, out of ${sitesReachable(sites)}. Sister sites covered by a family card count too.`;

  // next up
  if (firstOpenItem) {
    $('next-up').innerHTML = `<a href="#item-${esc(firstOpenItem.id)}">${esc(firstOpenItem.name)}</a>`;
  } else {
    $('next-up').textContent = "That's everything. Keep the re-checks going.";
  }

  // re-checks
  const upcoming = allItems
    .map((it) => ({ it, info: recheckInfo(state[it.id], it.recheckDays, t) }))
    .filter((x) => x.info)
    .sort((a, b) => a.info.next.localeCompare(b.info.next));
  if (!upcoming.length) {
    $('due-list').innerHTML = '<li>Nothing to re-check yet.</li>';
  } else {
    const shown = upcoming.slice(0, 5);
    $('due-list').innerHTML =
      shown
        .map(({ it, info }) =>
          info.due
            ? `<li><a href="#item-${esc(it.id)}">${esc(it.name)}</a>: <span class="due">due now</span></li>`
            : `<li><a href="#item-${esc(it.id)}">${esc(it.name)}</a>: ${esc(formatDate(info.next, { year: false }))}</li>`
        )
        .join('') + (upcoming.length > shown.length ? `<li>and ${upcoming.length - shown.length} more</li>` : '');
  }
  const trackable = allItems.some((it) => it.recheckDays && isComplete(state[it.id]));
  $('ics-btn').setAttribute('aria-disabled', trackable ? 'false' : 'true');
  $('ics-note').textContent = trackable
    ? 'Adds repeating re-check reminders to your calendar app. Nothing is uploaded.'
    : 'Check off a site first. The file goes straight to your calendar app.';

  // dossier redaction
  const fields = [...document.querySelectorAll('#dossier .redact')];
  const n = pct >= 1 ? fields.length : Math.ceil(pct * (fields.length - 1));
  for (const f of fields) {
    const on = Number(f.dataset.r) <= n;
    f.classList.toggle('is-redacted', on);
    let note = f.nextElementSibling;
    if (on && !(note && note.classList.contains('redact-note'))) {
      f.insertAdjacentHTML('afterend', '<span class="sr-only redact-note"> (blacked out)</span>');
    } else if (!on && note && note.classList.contains('redact-note')) {
      note.remove();
    }
  }
  const stamp = $('stamp');
  const clean = pct >= 1 && p.total > 0;
  if (clean !== stamp.classList.contains('is-clean')) {
    stamp.textContent = clean ? 'Unlisted' : 'Public';
    stamp.classList.toggle('is-clean', clean);
    if (clean && lastPct >= 0) {
      stamp.classList.remove('slam');
      void stamp.offsetWidth;
      stamp.classList.add('slam');
    }
  }

  if (announce) {
    const msg = `${announce} ${p.done} of ${p.total} done. You're off ${off} ${off === 1 ? 'site' : 'sites'}.`;
    $('progress-live').textContent = msg;
  }
  if (lastPct >= 0 && pct >= 1 && lastPct < 1) toast('Every item done. Set the re-check reminders so it stays that way.');
  lastPct = pct;

  applyFilter();
  renderShare();
}

/* ---------- filter ---------- */

function applyFilter() {
  const q = $('site-filter').value.trim().toLowerCase();
  const hideDone = $('hide-done').checked;
  let shown = 0;
  for (const it of sites) {
    const card = $(`item-${it.id}`);
    const entry = state[it.id];
    let match = true;
    let brandHit = null;
    if (q) {
      const own = `${it.name} ${it.domain}`.toLowerCase().includes(q);
      brandHit = familyOf(it)
        .map((b) => brandById.get(b))
        .find((b) => b && `${b.name} ${b.domain}`.toLowerCase().includes(q));
      match = own || !!brandHit;
      if (own) brandHit = null;
    }
    if (hideDone && entry) match = false;
    card.hidden = !match;
    const note = card.querySelector('[data-brand-note]');
    if (brandHit) {
      note.hidden = false;
      note.textContent = (it.covers || []).includes(brandHit.id)
        ? `${brandHit.name} is covered by this opt-out. You don't need a separate one.`
        : `${brandHit.name} is one of this company's sister sites. Its opt-out link is on this card.`;
    } else {
      note.hidden = true;
    }
    if (match) shown++;
  }
  // hide a group heading when none of its cards are showing
  for (const head of document.querySelectorAll('#site-list .list-group')) {
    let el = head.nextElementSibling;
    let any = false;
    while (el && !el.classList.contains('list-group')) {
      if (el.classList.contains('site') && !el.hidden) any = true;
      el = el.nextElementSibling;
    }
    head.hidden = !any;
  }
  let empty = $('list-empty');
  if (!shown) {
    if (!empty) {
      empty = document.createElement('p');
      empty.id = 'list-empty';
      empty.className = 'list-empty';
      $('site-list').appendChild(empty);
    }
    empty.textContent = q
      ? `Nothing on the list matches "${$('site-filter').value.trim()}". It may be a smaller site; the email request below works for any company.`
      : 'Every site here is finished. Nice.';
  } else if (empty) {
    empty.remove();
  }
  if (q || hideDone) $('filter-live').textContent = `${shown} ${shown === 1 ? 'site' : 'sites'} shown.`;
  else $('filter-live').textContent = '';
}

/* ---------- calendar ---------- */

function downloadICS() {
  const mode = document.querySelector('input[name="ics-mode"]:checked')?.value || 'single';
  const events = planReminders(allItems, state, { mode, today: today(), siteUrl: SITE_URL + progressHash(state) });
  if (!events.length) {
    toast('Check off at least one site first.');
    return;
  }
  const ics = buildICS(events);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'unlisted-rechecks.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(events.length === 1 ? 'Calendar file downloaded.' : `Calendar file with ${events.length} reminders downloaded.`);
}

/* ---------- request generator ---------- */

function initRequest() {
  const siteSel = $('req-site');
  siteSel.innerHTML =
    requestTargets.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('') +
    '<option value="other">Another company</option>';
  const stateSel = $('req-state');
  stateSel.innerHTML =
    '<option value="">Leave it out</option>' +
    lawStatesOn(today()).map((code) => `<option value="${esc(code)}">${esc(laws[code].state)}</option>`).join('') +
    '<option value="none">Somewhere else</option>';

  const form = $('req-form');
  form.addEventListener('input', renderRequest);
  form.addEventListener('change', renderRequest);
  form.addEventListener('submit', (e) => e.preventDefault());
  $('req-copy').addEventListener('click', async () => {
    const ok = await copyText($('req-body').value);
    flash($('req-copied'), ok ? 'Request copied. Paste it into a new email.' : 'Copy failed. Select the text and copy it by hand.');
  });
  $('req-copy-subject').addEventListener('click', async () => {
    const ok = await copyText($('req-subject').textContent);
    flash($('req-copied'), ok ? 'Subject copied.' : 'Copy failed. Select the subject and copy it by hand.');
  });
  // Long requests get cut off in a mailto link, so the link carries the subject and the clipboard carries the rest.
  $('req-mailto').addEventListener('click', () => {
    copyText($('req-body').value).then((ok) =>
      flash($('req-copied'), ok ? 'Request copied. Paste it into the email that opens.' : 'Copy the request too, then paste it into the email.')
    );
  });
  renderRequest();
}

function renderRequest() {
  const targetId = $('req-site').value;
  const target = requestTargets.find((t) => t.id === targetId);
  $('req-other-wrap').hidden = targetId !== 'other';
  const siteName = target ? target.company : $('req-other').value;
  const stateCode = $('req-state').value;
  const out = buildRequest(
    {
      name: $('req-name').value,
      otherNames: $('req-aliases').value,
      location: $('req-location').value,
      urls: $('req-urls').value,
      siteName,
      state: stateCode,
    },
    laws
  );
  $('req-subject').textContent = out.subject;
  $('req-body').value = out.body;

  const law = laws[stateCode];
  let html = '';
  if (target && target.howTo) html += `<p class="req-target-note">${esc(target.howTo)}</p>`;
  if (law) {
    const srcs = sources(law.source);
    const links =
      srcs.length === law.cites.length
        ? srcs.map((u, i) => `<a href="${esc(u)}" rel="noopener noreferrer" target="_blank">${esc(law.cites[i])}</a>`).join(', ')
        : sourceLinks(srcs);
    html += `<p>${esc(law.summary)}</p><p class="src">Law text: ${links}</p>`;
  } else if (stateCode === 'none') {
    html += "<p>No state law is cited, so the request rests on the company's own removal policy. Most companies on this list take removal requests from anyone, whatever state you live in.</p>";
  } else {
    html += '<p>Pick your state to cite its privacy law, if it has one.</p>';
  }
  $('req-law').innerHTML = html;

  const mail = $('req-mailto');
  if (target && target.email) {
    mail.hidden = false;
    mail.href = `mailto:${target.email}?subject=${encodeURIComponent(out.subject)}`;
    $('req-mailto-addr').textContent = target.email;
  } else {
    mail.hidden = true;
    mail.removeAttribute('href');
  }
}

/* ---------- share ---------- */

function shareMessage(off) {
  if (off > 0)
    return `${shareHeadline(off)}, for free. Your address is probably on them too. Here's the list: ${SITE_URL}`;
  return `People-search sites post your home address for anyone to see. Here's how to get off them for free: ${SITE_URL}`;
}

const PASS_TEXT = `Your home address is probably on sites like FastPeopleSearch, free for anyone to look up. This walks you through getting it taken down without paying anyone: ${SITE_URL}`;

let shareTimer;
function renderShare() {
  const off = sitesOffCount(sites, state);
  $('share-text').textContent = shareMessage(off);
  $('share-canvas').setAttribute('aria-label', `Share card: ${shareHeadline(off)}. Unlisted, prathammukewar.github.io/unlisted`);
  clearTimeout(shareTimer);
  shareTimer = setTimeout(() => drawShareCard($('share-canvas'), off), 60);
}

function canvasBlob() {
  return new Promise((resolve) => $('share-canvas').toBlob(resolve, 'image/png'));
}

function initShare() {
  $('share-copy-img').addEventListener('click', async () => {
    try {
      if (!window.ClipboardItem || !navigator.clipboard?.write) throw new Error('no clipboard');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasBlob() })]);
      flash($('share-copied'), 'Image copied. Paste it anywhere.');
    } catch {
      flash($('share-copied'), "Your browser won't copy images. Use Download PNG instead.");
    }
  });
  $('share-download').addEventListener('click', async () => {
    const blob = await canvasBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'unlisted.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash($('share-copied'), 'Saved unlisted.png.');
  });
  $('share-copy-text').addEventListener('click', async () => {
    const ok = await copyText($('share-text').textContent);
    flash($('share-copied'), ok ? 'Text copied.' : 'Copy failed. Select it and copy by hand.');
  });
  $('pass-copy').addEventListener('click', async () => {
    const ok = await copyText(PASS_TEXT);
    flash($('pass-copied'), ok ? 'Copied a message with the link. Send it to them.' : 'Copy failed.');
  });

  if (navigator.share) {
    $('share-native').hidden = false;
    $('pass-native').hidden = false;
    $('share-native').addEventListener('click', async () => {
      const text = $('share-text').textContent;
      try {
        const blob = await canvasBlob();
        const file = new File([blob], 'unlisted.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ text, files: [file] });
        } else {
          await navigator.share({ text });
        }
      } catch {
        /* cancelled */
      }
    });
    $('pass-native').addEventListener('click', async () => {
      try {
        await navigator.share({ text: PASS_TEXT });
      } catch {}
    });
  }
}

/* ---------- misc ---------- */

function initFooter() {
  $('author-link').href = AUTHOR_URL;
  $('source-link').href = REPO_URL;
  $('issue-link').href = `${REPO_URL}/issues/new?title=${encodeURIComponent('A step changed: ')}`;
}

function initAnalytics() {
  if (!GOATCOUNTER) return;
  const s = document.createElement('script');
  s.async = true;
  s.src = '//gc.zgo.at/count.js';
  s.dataset.goatcounter = `https://${GOATCOUNTER}.goatcounter.com/count`;
  document.head.appendChild(s);
}

function init() {
  initTheme();
  initFooter();
  renderFacts();
  renderLevers();
  renderLawPanel();
  renderSites();
  renderGone();

  for (const id of ['lever-list', 'site-list']) {
    $(id).addEventListener('click', onListClick);
    $(id).addEventListener('change', onListChange);
  }
  $('site-filter').addEventListener('input', applyFilter);
  $('hide-done').addEventListener('change', applyFilter);
  $('ics-btn').addEventListener('click', downloadICS);
  $('progress-link').addEventListener('click', async () => {
    const hash = progressHash(state);
    if (!hash) {
      toast('Check off a site first.');
      return;
    }
    const ok = await copyText(SITE_URL + hash);
    toast(ok ? 'Link copied. Open it in any browser to pick up here.' : 'Copy failed. Your browser blocked it.');
  });
  const pickUp = () => {
    const n = openProgressLink();
    if (!n) return;
    update();
    toast(`Picked up ${n} ${n === 1 ? 'site' : 'sites'} from your link.`);
  };
  window.addEventListener('hashchange', pickUp);
  $('reset-btn').addEventListener('click', () => {
    if (!Object.keys(state).length) {
      toast('Nothing to clear.');
      return;
    }
    if (!window.confirm('Clear all your progress on this device? This removes every check mark and date.')) return;
    state = {};
    saveState();
    update('Progress cleared.');
  });
  // other tabs
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      state = loadState();
      update();
    }
  });

  initRequest();
  initShare();
  update();
  pickUp();
  initAnalytics();

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => renderShare());
}

init();
