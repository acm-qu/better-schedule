// Writes the schedule out as an RFC 5545 calendar file — the format Outlook,
// Google Calendar and Apple Calendar all import — as one weekly repeating event
// per class, running from its first meeting of the term to its last.
import { formatTime } from "./parser";

// Qatar University keeps Asia/Qatar time, which is UTC+3 the whole year, so the
// file carries a single fixed-offset zone instead of a daylight-saving table.
// Classes then land on the right hour even when the device importing them is
// set to somewhere else.
const TZID = "Asia/Qatar";
const TZ_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 86400000;
const BYDAY = { Sunday: "SU", Monday: "MO", Tuesday: "TU", Wednesday: "WE", Thursday: "TH", Friday: "FR", Saturday: "SA" };
const BYDAY_BY_INDEX = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
// How long the events repeat for when the pasted text never named a term.
const TERM_WEEKS = 16;

const VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  "TZID:" + TZID,
  "X-LIC-LOCATION:" + TZID,
  "BEGIN:STANDARD",
  "DTSTART:19700101T000000",
  "TZOFFSETFROM:+0300",
  "TZOFFSETTO:+0300",
  "TZNAME:+03",
  "END:STANDARD",
  "END:VTIMEZONE"
];

const encoder = new TextEncoder();
const pad = n => String(n).padStart(2, "0");
const toUTCDate = s => new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));
const toYmd = d => String(d.getUTCFullYear()) + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate());
const stampUTC = d => toYmd(d) + "T" + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + "Z";

// "03:30PM" -> "153000", the wall-clock half of a local date-time.
function toHms(t) {
  const m = String(formatTime(t, true)).match(/^(\d{2}):(\d{2})$/);
  return m ? m[1] + m[2] + "00" : null;
}

// Commas, semicolons and backslashes separate the parts of a property value, so
// a course name holding one has to escape it. The backslash goes first or it
// would escape the escapes that follow.
const esc = s => String(s).replace(/\\/g, "\\\\").replace(/[;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

// Content lines are capped at 75 octets and continue on a line starting with a
// space. Arabic course names are multi-byte, so the count walks code points and
// measures their UTF-8 length rather than slicing the string by character.
function fold(line) {
  const out = [];
  let cur = "", len = 0;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (len + n > 74) { out.push(cur); cur = " "; len = 1; }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join("\r\n");
}

// FNV-1a. Only needs to be stable across runs, so that re-importing an edited
// schedule updates the events already in the calendar instead of doubling them.
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

// Everything that has to match for two days to be one repeating event: same
// class, same hours, same room, same term. Ramadan moves Sun/Tue/Thu on a
// different table from Mon/Wed, and the timing in the key is what keeps those
// two halves as separate events instead of merging them into one wrong one.
const groupKey = c => [c.code, c.name, c.type, c.timing && c.timing[0], c.timing && c.timing[1], c.building, c.room, c.startDate, c.endDate].join("|");

function groupMeetings(sched) {
  const groups = new Map();
  for (const day of Object.keys(sched.days)) {
    for (const c of sched.days[day]) {
      if (!c.timing || !(c.margin >= 0 && c.height > 0)) continue;
      const key = groupKey(c);
      const g = groups.get(key);
      if (g) g.days.push(day);
      else groups.set(key, { key, course: c, days: [day] });
    }
  }
  return [...groups.values()];
}

// The widest term any class named, which stands in for the ones whose own dates
// never made it into the pasted text. With nothing to go on at all the events
// run a standard semester from today, which beats repeating forever.
function termRange(sched) {
  let lo = null, hi = null;
  const all = Object.keys(sched.days).flatMap(d => sched.days[d]).concat(sched.unscheduled);
  for (const c of all) {
    if (c.startDate && (!lo || c.startDate < lo)) lo = c.startDate;
    if (c.endDate && (!hi || c.endDate > hi)) hi = c.endDate;
  }
  const now = new Date();
  if (!lo) lo = toYmd(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
  if (!hi || hi < lo) hi = toYmd(new Date(toUTCDate(lo).getTime() + TERM_WEEKS * 7 * DAY_MS));
  return [lo, hi];
}

function vevent(g, term, dtstamp) {
  const c = g.course;
  const from = toHms(c.timing[0]), to = toHms(c.timing[1]);
  const start = c.startDate || term[0];
  const end = c.endDate && c.endDate >= start ? c.endDate : term[1];
  const codes = g.days.map(d => BYDAY[d]).filter(Boolean);
  if (!from || !to || to <= from || !codes.length || end < start) return null;

  // A weekly rule repeats from its own first occurrence, so the term start is
  // walked forward to the first day the class actually meets on.
  const wanted = new Set(codes);
  let first = toUTCDate(start);
  for (let i = 0; i < 7 && !wanted.has(BYDAY_BY_INDEX[first.getUTCDay()]); i++) first = new Date(first.getTime() + DAY_MS);
  const firstDay = toYmd(first);
  if (firstDay > end) return null;

  // UNTIL is given in UTC whenever DTSTART carries a zone, so the last local day
  // runs to 23:59:59 and is then pushed back by the +03:00 offset.
  const until = stampUTC(new Date(toUTCDate(end).getTime() + DAY_MS - 1000 - TZ_OFFSET_MS));
  // The lecture-and-lab rows myQU prints together lose their course name, so the
  // title falls back through the code and the class type rather than reading
  // "undefined" in the calendar.
  const title = [c.code, c.name].filter(Boolean).join(" · ") || c.typeLabel || "Class";
  const place = c.buildingName && c.building ? c.buildingName + " (" + c.building + ")" : (c.buildingName || c.building || "");
  const where = [place, c.room && "Room " + c.room].filter(Boolean).join(", ");
  const notes = [c.type || c.typeLabel, "Added by Better.Schedule"].filter(Boolean).join("\n");

  return [
    "BEGIN:VEVENT",
    "UID:bs-" + codes.join("").toLowerCase() + "-" + hash(g.key) + "@better.schedule",
    "DTSTAMP:" + dtstamp,
    "DTSTART;TZID=" + TZID + ":" + firstDay + "T" + from,
    "DTEND;TZID=" + TZID + ":" + firstDay + "T" + to,
    "RRULE:FREQ=WEEKLY;BYDAY=" + codes.join(",") + ";UNTIL=" + until,
    "SUMMARY:" + esc(title),
    where && "LOCATION:" + esc(where),
    "DESCRIPTION:" + esc(notes),
    "END:VEVENT"
  ].filter(Boolean);
}

export function buildIcs(sched, title) {
  const term = termRange(sched);
  const dtstamp = stampUTC(new Date());
  const events = groupMeetings(sched).flatMap(g => vevent(g, term, dtstamp) || []);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ACM QU//Better.Schedule//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:" + esc(title || "Schedule"),
    "X-WR-TIMEZONE:" + TZID,
    ...VTIMEZONE,
    ...events,
    "END:VCALENDAR"
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function exportScheduleAsIcs({ sched, title }) {
  const url = URL.createObjectURL(new Blob([buildIcs(sched, title)], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = (title || "schedule").replace(/\s+/g, "-").toLowerCase() + ".ics";
  // Firefox only follows a blob download from an anchor that is in the document.
  document.body.appendChild(a);
  a.click();
  a.remove();
  // The click only queues the download. Chrome holds its own reference by then,
  // but revoking in the same tick is a race other browsers have been known to
  // lose, so the blob is left alive until the save has certainly started.
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
