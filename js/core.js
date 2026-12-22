// Pure logic. No DOM, no network, no storage. Imported by the page and by test/test.mjs.

export const DAY_MS = 86400000;
export const DEFAULT_RECHECK_DAYS = 90;
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');

/* ---------- dates (always plain YYYY-MM-DD strings) ---------- */

export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function utc(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(iso, n) {
  const t = new Date(utc(iso) + n * DAY_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

// Whole days from a to b (positive when b is later).
export function daysBetween(a, b) {
  return Math.round((utc(b) - utc(a)) / DAY_MS);
}

export function formatDate(iso, { year = true } = {}) {
  if (!isISODate(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return year ? `${MONTHS[m - 1]} ${d}, ${y}` : `${MONTHS[m - 1]} ${d}`;
}

/* ---------- progress state ----------
   state = { [itemId]: { status: 'done' | 'clear' | 'skip', date: 'YYYY-MM-DD' } }
   done  = you opted out
   clear = you searched and weren't listed (still worth re-checking)
   skip  = doesn't apply to you (left out of the total)
*/

export const STATUSES = ['done', 'clear', 'skip'];

export function isComplete(entry) {
  return !!entry && (entry.status === 'done' || entry.status === 'clear');
}

export function sanitizeState(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, e] of Object.entries(raw)) {
    if (!e || typeof e !== 'object') continue;
    if (!STATUSES.includes(e.status) || !isISODate(e.date)) continue;
    out[id] = { status: e.status, date: e.date };
  }
  return out;
}

// A link that carries your progress to another browser: #progress=spokeo.d.20261221~radaris.c.20261222
// It holds site ids, a status letter and dates. Nothing about the person.
const STATUS_LETTER = { done: 'd', clear: 'c', skip: 's' };

export function progressHash(state) {
  const parts = Object.entries(sanitizeState(state)).map(([id, e]) => `${id}.${STATUS_LETTER[e.status]}.${e.date.replace(/-/g, '')}`);
  return parts.length ? `#progress=${parts.join('~')}` : '';
}

export function readProgressHash(hash) {
  const m = /^#progress=([\w.~-]+)$/.exec(String(hash || ''));
  if (!m) return {};
  const raw = {};
  for (const part of m[1].split('~')) {
    const p = /^([a-z0-9-]+)\.([dcs])\.(\d{4})(\d{2})(\d{2})$/.exec(part);
    if (p) raw[p[1]] = { status: STATUSES.find((s) => STATUS_LETTER[s] === p[2]), date: `${p[3]}-${p[4]}-${p[5]}` };
  }
  return sanitizeState(raw);
}

// Two copies of the same list: the later date wins for each site.
export function mergeProgress(mine, theirs) {
  const out = { ...mine };
  for (const [id, e] of Object.entries(theirs)) if (!out[id] || e.date > out[id].date) out[id] = e;
  return out;
}

export function nextRecheck(entry, recheckDays) {
  if (!isComplete(entry) || !recheckDays) return null;
  return addDays(entry.date, recheckDays);
}

export function recheckInfo(entry, recheckDays, today) {
  const next = nextRecheck(entry, recheckDays);
  if (!next) return null;
  const daysLeft = daysBetween(today, next);
  return { next, daysLeft, due: daysLeft <= 0 };
}

export function countProgress(items, state) {
  let done = 0;
  let skipped = 0;
  for (const it of items) {
    const e = state[it.id];
    if (!e) continue;
    if (e.status === 'skip') skipped++;
    else if (isComplete(e)) done++;
  }
  const total = items.length - skipped;
  return { done, total, skipped, pct: total > 0 ? done / total : 0 };
}

// A site's family: brands one opt-out covers (covers) plus sister sites that
// need the same form repeated, which the card asks you to finish first (bundle).
export function familyOf(site) {
  return [...(site.covers || []), ...(site.bundle || [])];
}

// Brands that are handled because their parent card is complete.
export function coveredBrandIds(sites, state) {
  const out = new Set();
  for (const s of sites) {
    if (!isComplete(state[s.id])) continue;
    for (const b of familyOf(s)) out.add(b);
  }
  return out;
}

// Which parent handled a brand, if any.
export function coveringParent(brandId, sites, state) {
  for (const s of sites) {
    if (familyOf(s).includes(brandId) && isComplete(state[s.id])) return s;
  }
  return null;
}

// Number of distinct sites you're off: completed sites plus the brands they cover.
export function sitesOffCount(sites, state) {
  const ids = new Set();
  for (const s of sites) if (isComplete(state[s.id])) ids.add(s.id);
  for (const b of coveredBrandIds(sites, state)) ids.add(b);
  return ids.size;
}

// Total distinct sites the list can get you off.
export function sitesReachable(sites) {
  const ids = new Set();
  for (const s of sites) {
    ids.add(s.id);
    for (const b of familyOf(s)) ids.add(b);
  }
  return ids.size;
}

export function firstOpen(items, state) {
  return items.find((it) => !state[it.id]) || null;
}

export function dueItems(items, state, today) {
  return items.filter((it) => {
    const info = recheckInfo(state[it.id], it.recheckDays, today);
    return info && info.due;
  });
}

/* ---------- deletion request text ---------- */

function clean(s, max = 300) {
  return String(s ?? '')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

/** Listing links get pasted with or without https://. Anything that isn't a web address comes back empty. */
export function asLink(text) {
  if (/^https?:\/\//i.test(text)) return text;
  return /^(?:[a-z0-9-]+\.)+[a-z]{2,}\/\S+$/i.test(text) ? `https://${text}` : '';
}

export function buildRequest(input, laws = {}) {
  const name = clean(input.name, 120);
  const otherNames = clean(input.otherNames, 200);
  const location = clean(input.location, 160);
  const urls = clean(input.urls, 1200)
    .split(/[\s,]+/)
    .map(asLink)
    .filter(Boolean);
  const siteName = clean(input.siteName, 80) || 'your site';
  const law = input.state && laws[input.state] ? laws[input.state] : null;

  const subject = law
    ? `${law.subjectTag} request: please delete my personal information`
    : 'Request to delete my personal information';

  const lines = [];
  lines.push(`To the privacy team at ${siteName}:`);
  lines.push('');
  lines.push(
    `I'm asking you to delete the personal information you hold about me, remove every profile or listing about me from ${siteName}, and stop selling or sharing my information.`
  );
  lines.push('');
  lines.push(`Name: ${name || '[your full name]'}`);
  if (otherNames) lines.push(`Other names I've used: ${otherNames}`);
  if (location) lines.push(`City and state shown on the listing: ${location}`);
  if (urls.length === 1) lines.push(`Listing: ${urls[0]}`);
  if (urls.length > 1) {
    lines.push('Listings:');
    for (const u of urls) lines.push(`  ${u}`);
  }
  lines.push('');
  lines.push('Please:');
  lines.push(`1. Remove every record about me from ${siteName} and from any other site or database you run.`);
  lines.push('2. Delete the personal information you hold about me, and don\'t sell or share it with anyone.');
  lines.push('3. Keep my information suppressed so it doesn\'t come back the next time your data refreshes.');
  lines.push('4. Reply to confirm once it\'s done.');
  lines.push('');
  if (law) {
    for (const p of law.paragraphs) {
      lines.push(p);
      lines.push('');
    }
  }
  lines.push(
    "Please don't ask me to create an account. If you need to confirm who I am, use the details in this email, and delete anything you collect for that purpose once my request is handled."
  );
  lines.push('');
  lines.push('Thank you,');
  lines.push(name || '[your full name]');

  return { subject, body: lines.join('\n'), law: law ? law.id : null };
}

/* ---------- calendar (.ics) ---------- */

export function icsEscape(s) {
  return String(s)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

const enc = new TextEncoder();

// Fold to 75 octets per line, never splitting a UTF-8 character.
export function icsFold(line) {
  if (enc.encode(line).length <= 75) return line;
  const parts = [];
  let cur = '';
  let curLen = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (curLen + n > limit) {
      parts.push(cur);
      cur = '';
      curLen = 0;
      limit = 74; // continuation lines start with a space
    }
    cur += ch;
    curLen += n;
  }
  parts.push(cur);
  return parts.map((p, i) => (i === 0 ? p : ' ' + p)).join('\r\n');
}

function stamp(now) {
  return (
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`
  );
}

const compact = (iso) => iso.replace(/-/g, '');

// events: [{ uid, date: 'YYYY-MM-DD', summary, description, url?, repeatDays? }]
export function buildICS(events, { now = new Date(), calName = 'Unlisted re-checks' } = {}) {
  const L = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Unlisted//Re-check reminders//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEscape(calName)}`,
  ];
  const dtstamp = stamp(now);
  for (const ev of events) {
    L.push('BEGIN:VEVENT');
    L.push(`UID:${ev.uid}`);
    L.push(`DTSTAMP:${dtstamp}`);
    L.push(`DTSTART;VALUE=DATE:${compact(ev.date)}`);
    L.push(`DTEND;VALUE=DATE:${compact(addDays(ev.date, 1))}`);
    L.push(`SUMMARY:${icsEscape(ev.summary)}`);
    if (ev.description) L.push(`DESCRIPTION:${icsEscape(ev.description)}`);
    if (ev.url) L.push(`URL:${ev.url}`);
    if (ev.repeatDays) L.push(`RRULE:FREQ=DAILY;INTERVAL=${ev.repeatDays}`);
    L.push('TRANSP:TRANSPARENT');
    L.push('BEGIN:VALARM');
    L.push('ACTION:DISPLAY');
    L.push(`DESCRIPTION:${icsEscape(ev.summary)}`);
    L.push('TRIGGER:PT9H');
    L.push('END:VALARM');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(icsFold).join('\r\n') + '\r\n';
}

// Turn progress into calendar events.
// mode 'single': one reminder every `every` days listing all your sites.
// mode 'each':   one reminder per site on that site's own interval.
export function planReminders(items, state, { mode = 'single', today, every = DEFAULT_RECHECK_DAYS, siteUrl = '' } = {}) {
  const tracked = items.filter((it) => it.recheckDays && isComplete(state[it.id]));
  if (!tracked.length) return [];
  const clampFuture = (iso) => (daysBetween(today, iso) < 1 ? addDays(today, 1) : iso);

  if (mode === 'each') {
    return tracked.map((it) => ({
      uid: `unlisted-${it.id}@prathammukewar.github.io`,
      date: clampFuture(nextRecheck(state[it.id], it.recheckDays)),
      summary: `Re-check ${it.name}`,
      description:
        `Search for yourself on ${it.name} again. If your listing is back, opt out again.` +
        (it.optOutUrl ? `\nOpt-out page: ${it.optOutUrl}` : '') +
        (siteUrl ? `\nChecklist: ${siteUrl}` : ''),
      url: it.optOutUrl || siteUrl || undefined,
      repeatDays: it.recheckDays,
    }));
  }

  const earliest = tracked
    .map((it) => nextRecheck(state[it.id], it.recheckDays))
    .sort()[0];
  const names = tracked.map((it) => it.name).join(', ');
  return [
    {
      uid: 'unlisted-all@prathammukewar.github.io',
      date: clampFuture(earliest),
      summary: 'Re-check the people-search sites',
      description:
        `Search for yourself again on: ${names}. Opt out again anywhere your listing came back.` +
        (siteUrl ? `\nChecklist: ${siteUrl}` : ''),
      url: siteUrl || undefined,
      repeatDays: every,
    },
  ];
}

/* ---------- share text ---------- */

export function shareHeadline(count) {
  if (count <= 0) return "I'm getting my address off people-search sites";
  if (count === 1) return 'I just got myself off a people-search site';
  return `I just removed myself from ${count} people-search sites`;
}
