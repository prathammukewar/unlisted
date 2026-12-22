// Run with: node test/test.mjs   (no dependencies)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../js/core.js';
import * as data from '../js/data.js';
import { cardLines } from '../js/share.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (e) {
    failed++;
    failures.push(`FAIL ${name}\n     ${e.message}`);
  }
}

function eq(a, b, msg = '') {
  if (a !== b) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}
function ok(v, msg = 'expected truthy') {
  if (!v) throw new Error(msg);
}

const { addDays, daysBetween, formatDate, nextRecheck, recheckInfo, countProgress } = core;

/* ---------------- dates ---------------- */

test('addDays: 90 days from Sep 29, 2026', () => eq(addDays('2026-09-29', 90), '2026-12-28'));
test('addDays: year rollover', () => eq(addDays('2026-12-31', 1), '2027-01-01'));
test('addDays: leap day 2028', () => eq(addDays('2028-02-28', 1), '2028-02-29'));
test('addDays: not a leap year 2027', () => eq(addDays('2027-02-28', 1), '2027-03-01'));
test('addDays: across US DST change', () => {
  eq(addDays('2026-03-07', 1), '2026-03-08');
  eq(addDays('2026-03-08', 1), '2026-03-09');
  eq(addDays('2026-11-01', 1), '2026-11-02');
});
test('addDays: negative', () => eq(addDays('2026-01-01', -1), '2025-12-31'));
test('daysBetween', () => {
  eq(daysBetween('2026-09-29', '2026-12-28'), 90);
  eq(daysBetween('2026-12-28', '2026-09-29'), -90);
  eq(daysBetween('2026-03-01', '2026-04-01'), 31);
});
test('formatDate', () => {
  eq(formatDate('2026-09-29'), 'Sep 29, 2026');
  eq(formatDate('2026-12-28', { year: false }), 'Dec 28');
  eq(formatDate('nope'), '');
});
test('isISODate rejects impossible dates', () => {
  ok(core.isISODate('2026-02-28'));
  ok(!core.isISODate('2026-02-30'));
  ok(!core.isISODate('2026-9-1'));
  ok(!core.isISODate(null));
});
test('toISO uses local calendar date', () => eq(core.toISO(new Date(2026, 8, 29, 23, 59)), '2026-09-29'));

test('nextRecheck: done and clear get a date, skip does not', () => {
  eq(nextRecheck({ status: 'done', date: '2026-09-29' }, 90), '2026-12-28');
  eq(nextRecheck({ status: 'clear', date: '2026-09-29' }, 60), '2026-11-28');
  eq(nextRecheck({ status: 'skip', date: '2026-09-29' }, 90), null);
  eq(nextRecheck(undefined, 90), null);
  eq(nextRecheck({ status: 'done', date: '2026-09-29' }, null), null);
});
test('recheckInfo: due exactly on the day, not the day before', () => {
  const e = { status: 'done', date: '2026-06-01' };
  const next = addDays('2026-06-01', 90);
  eq(recheckInfo(e, 90, addDays(next, -1)).due, false);
  eq(recheckInfo(e, 90, addDays(next, -1)).daysLeft, 1);
  eq(recheckInfo(e, 90, next).due, true);
  eq(recheckInfo(e, 90, addDays(next, 30)).due, true);
  eq(recheckInfo(e, 90, addDays(next, 30)).daysLeft, -30);
});
test('dueItems picks only overdue items', () => {
  const items = [
    { id: 'a', recheckDays: 90 },
    { id: 'b', recheckDays: 90 },
    { id: 'c', recheckDays: null },
  ];
  const st = {
    a: { status: 'done', date: '2026-01-01' },
    b: { status: 'done', date: '2026-09-01' },
    c: { status: 'done', date: '2020-01-01' },
  };
  const due = core.dueItems(items, st, '2026-09-29').map((x) => x.id);
  eq(due.join(','), 'a');
});

/* ---------------- progress ---------------- */

test('countProgress: done + clear count, skip leaves the total', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const p = countProgress(items, {
    a: { status: 'done', date: '2026-09-29' },
    b: { status: 'clear', date: '2026-09-29' },
    c: { status: 'skip', date: '2026-09-29' },
  });
  eq(p.done, 2);
  eq(p.total, 3);
  eq(p.skipped, 1);
  eq(Math.round(p.pct * 1000), 667);
});
test('countProgress: empty state and all skipped', () => {
  eq(countProgress([{ id: 'a' }], {}).pct, 0);
  const p = countProgress([{ id: 'a' }], { a: { status: 'skip', date: '2026-09-29' } });
  eq(p.total, 0);
  eq(p.pct, 0);
});
test('sanitizeState drops junk', () => {
  const s = core.sanitizeState({
    a: { status: 'done', date: '2026-09-29' },
    b: { status: 'bogus', date: '2026-09-29' },
    c: { status: 'done', date: 'yesterday' },
    d: null,
    e: { status: 'clear', date: '2026-09-01', extra: 'x' },
  });
  eq(Object.keys(s).join(','), 'a,e');
  eq(Object.keys(s.e).join(','), 'status,date');
  eq(Object.keys(core.sanitizeState('nope')).length, 0);
});
test('progress over the real list', () => {
  const items = [...data.levers, ...data.sites];
  const st = {};
  st[data.sites[0].id] = { status: 'done', date: '2026-09-29' };
  st[data.levers[0].id] = { status: 'done', date: '2026-09-29' };
  const p = countProgress(items, st);
  eq(p.done, 2);
  eq(p.total, items.length);
});

/* ---------------- sister-site coverage ---------------- */

const parents = data.sites.filter((s) => (s.covers || []).length);

test('at least one family opt-out exists', () => ok(parents.length >= 2, 'expected several family opt-outs'));

test('checking a parent marks every covered brand', () => {
  for (const p of parents) {
    const st = { [p.id]: { status: 'done', date: '2026-09-29' } };
    const covered = core.coveredBrandIds(data.sites, st);
    for (const b of p.covers) ok(covered.has(b), `${p.id} should cover ${b}`);
    eq(core.sitesOffCount(data.sites, st), 1 + p.covers.length, `${p.id} off count`);
    for (const b of p.covers) eq(core.coveringParent(b, data.sites, st)?.id, p.id);
  }
});
test('unchecked parent covers nothing; skip covers nothing', () => {
  const p = parents[0];
  eq(core.coveredBrandIds(data.sites, {}).size, 0);
  eq(core.coveredBrandIds(data.sites, { [p.id]: { status: 'skip', date: '2026-09-29' } }).size, 0);
  eq(core.sitesOffCount(data.sites, {}), 0);
});
test('"not listed" on a parent also counts its family', () => {
  const p = parents[0];
  const st = { [p.id]: { status: 'clear', date: '2026-09-29' } };
  eq(core.sitesOffCount(data.sites, st), 1 + p.covers.length);
});
test('two parents add up without double counting', () => {
  const [a, b] = parents;
  const st = { [a.id]: { status: 'done', date: '2026-09-29' }, [b.id]: { status: 'done', date: '2026-09-29' } };
  const expected = new Set([a.id, b.id, ...a.covers, ...b.covers]).size;
  eq(core.sitesOffCount(data.sites, st), expected);
});
test('every covered id is a brand, and every brand points back at its parent', () => {
  const brandIds = new Set(data.brands.map((b) => b.id));
  for (const s of data.sites) for (const b of core.familyOf(s)) ok(brandIds.has(b), `${s.id} covers unknown brand ${b}`);
  for (const b of data.brands) {
    const parent = data.sites.find((s) => s.id === b.coveredBy);
    ok(parent, `brand ${b.id} has unknown parent ${b.coveredBy}`);
    ok(core.familyOf(parent).includes(b.id), `${parent.id} should list ${b.id}`);
  }
  const all = data.sites.flatMap((s) => core.familyOf(s));
  eq(new Set(all).size, all.length, 'a brand belongs to one parent only');
});
test('bundle cards (same company, separate forms) count their sister sites once done', () => {
  const bundles = data.sites.filter((s) => (s.bundle || []).length);
  ok(bundles.length >= 1, 'expected a bundle card');
  for (const p of bundles) {
    const st = { [p.id]: { status: 'done', date: '2026-09-29' } };
    eq(core.sitesOffCount(data.sites, st), 1 + core.familyOf(p).length);
    for (const b of p.bundle) ok(core.coveredBrandIds(data.sites, st).has(b));
    // each sister site in a bundle has its own opt-out link on the card
    for (const b of p.bundle) {
      const brand = data.brands.find((x) => x.id === b);
      ok((p.links || []).some((l) => l.url.includes(brand.domain)), `${p.id} should link ${brand.domain}`);
    }
  }
});
test('sitesReachable counts parents plus brands once', () => {
  const ids = new Set([...data.sites.map((s) => s.id), ...data.brands.map((b) => b.id)]);
  eq(core.sitesReachable(data.sites), ids.size);
});
test('family opt-outs come first in the list', () => {
  const firstPlain = data.sites.findIndex((s) => !core.familyOf(s).length);
  const lastParent = data.sites.map((s) => core.familyOf(s).length > 0).lastIndexOf(true);
  ok(lastParent < firstPlain, 'every family card should come before the single sites');
});

/* ---------------- request generator ---------------- */

const base = { name: 'Jordan Reyes', siteName: 'Example People Search' };

test('request: no state cites no law', () => {
  const r = core.buildRequest(base, data.laws);
  eq(r.law, null);
  eq(r.subject, 'Request to delete my personal information');
  ok(r.body.includes('Jordan Reyes'));
  ok(r.body.includes('Example People Search'));
  ok(!/Civ\. Code|Code Ann|Rev\. Stat|§/.test(r.body), 'generic request should not cite a statute');
});
test('request: "none" and unknown states fall back to generic', () => {
  eq(core.buildRequest({ ...base, state: 'none' }, data.laws).law, null);
  eq(core.buildRequest({ ...base, state: 'ZZ' }, data.laws).law, null);
});
test('request: California cites the CCPA deletion and opt-out sections', () => {
  const r = core.buildRequest({ ...base, state: 'CA' }, data.laws);
  eq(r.law, 'CA');
  ok(r.body.includes('California Consumer Privacy Act'));
  ok(r.body.includes('1798.105'), 'deletion section');
  ok(r.body.includes('1798.120'), 'opt-out of sale section');
  ok(r.subject.includes('CCPA'));
});
test('request: every listed state cites its own statute and names the state', () => {
  for (const code of data.lawStates) {
    const law = data.laws[code];
    const r = core.buildRequest({ ...base, state: code }, data.laws);
    eq(r.law, code, `${code} law id`);
    ok(r.body.includes(law.state), `${code} body names the state`);
    for (const cite of law.cites) ok(r.body.includes(cite), `${code} body should include "${cite}"`);
    ok(r.subject.startsWith(law.subjectTag), `${code} subject`);
  }
});
test('request: states cite distinct statutes', () => {
  const seen = new Map();
  for (const code of data.lawStates) {
    const key = data.laws[code].cites[0];
    ok(!seen.has(key), `${code} and ${seen.get(key)} share citation ${key}`);
    seen.set(key, code);
  }
});
test('request: optional fields appear only when given', () => {
  const r1 = core.buildRequest(base, data.laws);
  ok(!r1.body.includes('Other names'));
  ok(!r1.body.includes('Listing'));
  const r2 = core.buildRequest(
    { ...base, otherNames: 'Jordan Smith', location: 'Riverton, OH', urls: 'https://example.com/a\nnot-a-url\nhttps://example.com/b' },
    data.laws
  );
  ok(r2.body.includes("Other names I've used: Jordan Smith"));
  ok(r2.body.includes('City and state shown on the listing: Riverton, OH'));
  ok(r2.body.includes('https://example.com/a') && r2.body.includes('https://example.com/b'));
  ok(!r2.body.includes('not-a-url'), 'non-links are dropped');
});
test('progress link: comes back as the same progress', () => {
  const st = { spokeo: { status: 'done', date: '2026-12-21' }, mylife: { status: 'clear', date: '2026-12-01' }, 'ca-drop': { status: 'skip', date: '2026-11-30' } };
  eq(JSON.stringify(core.readProgressHash(core.progressHash(st))), JSON.stringify(st));
  const all = Object.fromEntries([...data.levers, ...data.sites].map((it) => [it.id, { status: 'done', date: '2026-12-21' }]));
  eq(JSON.stringify(core.readProgressHash(core.progressHash(all))), JSON.stringify(all));
  ok(core.progressHash(all).length < 1500, 'short enough to paste');
  eq(core.progressHash({}), '');
});
test('progress link: junk is ignored', () => {
  for (const h of ['', '#list', '#progress=', '#progress=<img>', '#progress=spokeo.x.20261221', '#progress=spokeo.d.20261399']) eq(Object.keys(core.readProgressHash(h)).length, 0, h);
});
test('progress link: the later date wins when merging', () => {
  const a = { x: { status: 'done', date: '2026-12-01' }, y: { status: 'done', date: '2026-12-20' } };
  const b = { x: { status: 'clear', date: '2026-12-10' }, y: { status: 'clear', date: '2026-12-02' }, z: { status: 'skip', date: '2026-12-05' } };
  const m = core.mergeProgress(a, b);
  eq(m.x.status, 'clear');
  eq(m.y.status, 'done');
  eq(m.z.status, 'skip');
});
test('request: links pasted without https:// are kept', () => {
  const r = core.buildRequest({ ...base, urls: 'www.spokeo.com/Jordan-Smith/p123, truepeoplesearch.com/find/person/x' }, data.laws);
  ok(r.body.includes('https://www.spokeo.com/Jordan-Smith/p123'));
  ok(r.body.includes('https://truepeoplesearch.com/find/person/x'));
  for (const junk of ['jordan@example.com', 'Jordan', '614-555-0142', 'spokeo.com', 'javascript:alert(1)']) eq(core.asLink(junk), '', junk);
});
test('request: placeholder when name is blank, control characters stripped', () => {
  const r = core.buildRequest({ name: '  ', siteName: '' }, data.laws);
  ok(r.body.includes('[your full name]'));
  ok(r.body.includes('your site'));
  const r2 = core.buildRequest({ name: 'Jo\u0000rdan\u0007', siteName: 'X' }, data.laws);
  ok(r2.body.includes('Jordan'));
});

/* ---------------- calendar ---------------- */

function checkICS(ics) {
  ok(ics.startsWith('BEGIN:VCALENDAR\r\n'), 'starts with BEGIN:VCALENDAR');
  ok(ics.endsWith('END:VCALENDAR\r\n'), 'ends with END:VCALENDAR + CRLF');
  ok(!/[^\r]\n/.test(ics), 'every line ends in CRLF');
  const lines = ics.split('\r\n').slice(0, -1);
  const enc = new TextEncoder();
  for (const l of lines) ok(enc.encode(l).length <= 75, `line too long: ${l}`);
  // unfold
  const unfolded = ics.replace(/\r\n[ \t]/g, '').split('\r\n').slice(0, -1);
  const stack = [];
  for (const l of unfolded) {
    if (l.startsWith('BEGIN:')) stack.push(l.slice(6));
    if (l.startsWith('END:')) eq(stack.pop(), l.slice(4), 'BEGIN/END balance');
  }
  eq(stack.length, 0, 'unclosed components');
  ok(unfolded.includes('VERSION:2.0'));
  ok(unfolded.some((l) => l.startsWith('PRODID:')));
  const events = ics.replace(/\r\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1);
  const uids = new Set();
  for (const ev of events) {
    for (const p of ['UID:', 'DTSTAMP:', 'DTSTART;VALUE=DATE:', 'SUMMARY:']) ok(ev.includes('\r\n' + p) || ev.startsWith('\r\n' + p), `event missing ${p}`);
    ok(/DTSTAMP:\d{8}T\d{6}Z/.test(ev), 'DTSTAMP format');
    ok(/DTSTART;VALUE=DATE:\d{8}/.test(ev), 'DTSTART format');
    const uid = ev.match(/UID:([^\r]+)/)[1];
    ok(!uids.has(uid), 'duplicate UID');
    uids.add(uid);
  }
  return { unfolded, events };
}

const now = new Date(Date.UTC(2026, 8, 29, 12, 0, 0));

test('ics: escaping and folding', () => {
  eq(core.icsEscape('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  const long = 'DESCRIPTION:' + 'x'.repeat(200);
  const folded = core.icsFold(long);
  for (const part of folded.split('\r\n')) ok(part.length <= 75);
  eq(folded.replace(/\r\n /g, ''), long);
  const uni = 'SUMMARY:' + 'é'.repeat(80);
  const f2 = core.icsFold(uni);
  const enc = new TextEncoder();
  for (const part of f2.split('\r\n')) ok(enc.encode(part).length <= 75);
  eq(f2.replace(/\r\n /g, ''), uni);
});
test('ics: single reminder every 90 days', () => {
  const items = [...data.levers, ...data.sites];
  const st = {
    [data.sites[0].id]: { status: 'done', date: '2026-09-29' },
    [data.sites[1].id]: { status: 'done', date: '2026-09-15' },
  };
  const evs = core.planReminders(items, st, { mode: 'single', today: '2026-09-29', siteUrl: 'https://prathammukewar.github.io/unlisted/' });
  eq(evs.length, 1);
  eq(evs[0].repeatDays, 90);
  eq(evs[0].date, addDays('2026-09-15', data.sites[1].recheckDays));
  const { unfolded } = checkICS(core.buildICS(evs, { now }));
  ok(unfolded.includes('RRULE:FREQ=DAILY;INTERVAL=90'));
  ok(unfolded.includes(`DTSTART;VALUE=DATE:${evs[0].date.replace(/-/g, '')}`));
  ok(unfolded.includes('DTSTAMP:20260929T120000Z'));
});
test('ics: one event per site with its own interval', () => {
  const items = [...data.levers, ...data.sites];
  const st = {};
  for (const s of data.sites.slice(0, 4)) st[s.id] = { status: 'done', date: '2026-09-29' };
  const evs = core.planReminders(items, st, { mode: 'each', today: '2026-09-29' });
  eq(evs.length, 4);
  const { events } = checkICS(core.buildICS(evs, { now }));
  eq(events.length, 4);
  data.sites.slice(0, 4).forEach((s, i) => {
    ok(events[i].includes(`RRULE:FREQ=DAILY;INTERVAL=${s.recheckDays}`), `${s.id} interval`);
    ok(events[i].includes(`DTSTART;VALUE=DATE:${addDays('2026-09-29', s.recheckDays).replace(/-/g, '')}`));
  });
});
test('ics: overdue reminders move to tomorrow; nothing done means no events', () => {
  const items = data.sites;
  const st = { [data.sites[0].id]: { status: 'done', date: '2025-01-01' } };
  const evs = core.planReminders(items, st, { mode: 'each', today: '2026-09-29' });
  eq(evs[0].date, '2026-09-30');
  eq(core.planReminders(items, {}, { mode: 'single', today: '2026-09-29' }).length, 0);
});
test('ics: items with no re-check interval are left out', () => {
  const noRecheck = data.levers.filter((l) => !l.recheckDays);
  if (!noRecheck.length) return;
  const st = { [noRecheck[0].id]: { status: 'done', date: '2026-09-29' } };
  eq(core.planReminders(data.levers, st, { mode: 'each', today: '2026-09-29' }).length, 0);
});

/* ---------------- share ---------------- */

test('share headline and card text never include anything but the count', () => {
  eq(core.shareHeadline(14), 'I just removed myself from 14 people-search sites');
  eq(core.shareHeadline(1), 'I just got myself off a people-search site');
  ok(core.shareHeadline(0).length > 0);
  eq(cardLines(14).num, '14');
  eq(cardLines(0).num, '');
});

/* ---------------- data integrity ---------------- */

const CONF = new Set(['high', 'medium', 'low']);
const PAID = /deleteme|joindeleteme|incogni|optery|kanary|onerep|aura\.com|privacybee|easyoptouts|removaly|brandyourself|reputationdefender|idx\.us|kanary/i;

function allSources(it) {
  return Array.isArray(it.source) ? it.source : [it.source];
}

const groups = {
  levers: data.levers,
  sites: data.sites,
  brands: data.brands,
  stats: data.stats,
  paidPrice: [data.paidPrice],
  gone: data.gone,
  laws: data.lawStates.map((c) => data.laws[c]),
  requestTargets: data.requestTargets,
};

for (const [gname, items] of Object.entries(groups)) {
  test(`data: ${gname} have https sources, checked and confidence`, () => {
    ok(items.length > 0, `${gname} is empty`);
    for (const it of items) {
      const srcs = allSources(it);
      ok(srcs.length > 0 && srcs.every((u) => typeof u === 'string' && u.startsWith('https://')), `${gname}/${it.id} source must be https`);
      ok(['2026-09', '2026-12'].includes(it.checked), `${gname}/${it.id} checked`);
      ok(CONF.has(it.confidence), `${gname}/${it.id} confidence`);
      for (const u of srcs) ok(!PAID.test(u), `${gname}/${it.id} cites a paid removal service: ${u}`);
    }
  });
}

test('data: no duplicate ids across levers, sites, brands and stats', () => {
  const seen = new Set();
  for (const it of [...data.levers, ...data.sites, ...data.brands, ...data.stats, ...data.gone, data.paidPrice]) {
    ok(it.id && /^[a-z0-9-]+$/.test(it.id), `bad id ${it.id}`);
    ok(!seen.has(it.id), `duplicate id ${it.id}`);
    seen.add(it.id);
  }
});
test('data: request targets have unique ids', () => {
  const ids = data.requestTargets.map((t) => t.id);
  eq(new Set(ids).size, ids.length);
});
test('data: every site and lever is complete', () => {
  for (const s of data.sites) {
    ok(s.optOutUrl.startsWith('https://'), `${s.id} optOutUrl`);
    ok(!PAID.test(s.optOutUrl), `${s.id} optOutUrl`);
    ok(s.steps.length >= 2, `${s.id} steps`);
    ok(s.shows.length >= 1, `${s.id} shows`);
    ok([1, 2, 3].includes(s.difficulty), `${s.id} difficulty`);
    ok(Number.isInteger(s.recheckDays) && s.recheckDays > 0, `${s.id} recheckDays`);
    for (const k of ['name', 'domain', 'needs', 'time', 'comesBackShort', 'kind']) ok(typeof s[k] === 'string' && s[k], `${s.id} ${k}`);
  }
  for (const l of data.levers) {
    ok(l.url.startsWith('https://'), `${l.id} url`);
    ok(l.steps.length >= 2, `${l.id} steps`);
    ok(l.recheckDays === null || (Number.isInteger(l.recheckDays) && l.recheckDays > 0), `${l.id} recheckDays`);
    for (const k of ['name', 'who', 'cost', 'time', 'why', 'urlLabel']) ok(typeof l[k] === 'string' && l[k], `${l.id} ${k}`);
  }
});
test('data: anything called free really says Free only where cost is zero', () => {
  for (const l of data.levers) if (/^free/i.test(l.cost)) ok(!/\$\d/.test(l.cost), `${l.id} says free but lists a price`);
});
test('data: laws are well formed', () => {
  for (const code of data.lawStates) {
    const law = data.laws[code];
    eq(law.id, code);
    ok(/^[A-Z]{2}$/.test(code));
    ok(law.cites.length >= 1 && law.paragraphs.length >= 1 && law.summary);
  }
  const sorted = [...data.lawStates].sort((a, b) => data.laws[a].state.localeCompare(data.laws[b].state));
  eq(data.lawStates.join(), sorted.join(), 'lawStates should be alphabetical by state name');
});

test('data: a law only shows up once it is in force', () => {
  for (const code of ['LA', 'OK']) {
    ok(!data.lawStatesOn('2026-12-31').includes(code), code);
    ok(data.lawStatesOn('2027-01-01').includes(code), code);
  }
  eq(data.lawStatesOn('2027-01-01').length, data.lawStates.length);
  eq(data.lawStatesOn('2026-12-31').length, data.lawStates.length - 2);
});

/* ---------------- repo hygiene ---------------- */

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const textFiles = walk(root).filter((p) => ['.html', '.js', '.mjs', '.css', '.md', '.txt', '.xml', '.svg', ''].includes(extname(p)));

test('no em dashes anywhere', () => {
  for (const f of textFiles) {
    const txt = readFileSync(f, 'utf8');
    ok(!txt.includes(String.fromCharCode(0x2014)), `em dash in ${f.slice(root.length)}`);
  }
});
test('no notes files or tool mentions', () => {
  // Words are split so this file doesn't trip its own check.
  const words = ['cla' + 'ude', 'anthr' + 'opic', 'chat' + 'gpt', 'open' + 'ai', 'l' + 'lm', 'gener' + 'ated'];
  const banned = new RegExp(words.map((w) => `\\b${w}\\b`).join('|'), 'i');
  const bannedCase = new RegExp('\\b' + 'A' + 'I' + '\\b');
  for (const f of textFiles) {
    const txt = readFileSync(f, 'utf8');
    ok(!banned.test(txt), `banned word in ${f.slice(root.length)}: ${txt.match(banned)?.[0]}`);
    ok(!bannedCase.test(txt), `banned word in ${f.slice(root.length)}: ${txt.match(bannedCase)?.[0]}`);
  }
  for (const f of walk(root)) ok(!new RegExp(['cla' + 'ude\\.md', 'notes', 'package\\.json$'].join('|'), 'i').test(f), `unexpected file ${f}`);
});
test('no absolute site paths in the page (it lives under /unlisted/)', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  ok(!/(src|href)="\/(?!\/)/.test(html), 'index.html should use relative paths');
});

/* ---------------- report ---------------- */

for (const f of failures) console.log(f);
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
