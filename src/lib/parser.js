// Ported from ElmikoTheNiceFella/better-schedule (constants.js + functions.js),
// extended with: building names, course codes, myBanner parsing, day-aware Ramadan,
// break computation, and time formatting.

import { COLLEGE_BUILDINGS, PRESETS } from "../app/content";

// Building code -> its college's primary colour. Derived from the presets rather
// than written out, so these can never drift from the college picker, which
// paints its chips with the same colors[0]. A college with no preset is skipped
// instead of yielding an undefined colour.
const COLORS = Object.fromEntries(
  Object.entries(COLLEGE_BUILDINGS).flatMap(([college, codes]) =>
    PRESETS[college] ? codes.map(code => [code, PRESETS[college].colors[0]]) : []
  )
);
const DAYS = { Sun: "Sunday", Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday" };
// QU teaches Sunday–Thursday, so those five columns are always drawn. Friday and
// Saturday are parsed all the same and kept only when a class actually falls on
// one, which is what the odd Saturday section needs to show up at all.
const CORE_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const WEEK = [...CORE_DAYS, "Friday", "Saturday"];
// Full names first: the alternation is ordered, so "Sunday" wins over "Sun".
const DAY_TOKEN = "Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sun|Mon|Tue|Wed|Thu|Fri|Sat";
// A comma-separated run of days ("Sun,Tue,Thu", "Monday,Wednesday"). The
// lookahead stops "Sun" from matching the start of a word like "Sunlight".
const DAY_LIST = new RegExp(`(?:${DAY_TOKEN})(?:\\s*,\\s*(?:${DAY_TOKEN}))*(?![A-Za-z])`);
const QU_DAY_LIST = new RegExp("^" + DAY_LIST.source);
// Course code line: 2–5 subject letters then the number, which may carry a
// letter of its own on either side ("MATH 335", "MATH P100", "CHEM 101L").
const CODE_LINE = /^[A-Z]{2,5}\s*[A-Z]?[0-9]{3}[A-Z]?\b/;
const TIME_RANGE = /(\d{1,2}:\d{2})\s*([AP]M)?\s*[-–—]\s*(\d{1,2}:\d{2})\s*([AP]M)?/i;
// What myBanner prints instead of a room when there is nothing to print.
const PLACEHOLDER = /^(TBA|TBD|N\/A|None|Not Assigned|Not Specified)?$/i;
// The term a class runs for, printed as "August 23, 2026" by myQU and as US
// month-first "08/23/2026" by myBanner. Nothing on the sheet uses it, but a
// calendar event has to know when to start repeating and when to stop.
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE_TOKEN = new RegExp(`(\\d{1,2})/(\\d{1,2})/(\\d{4})|(${MONTHS.join("|")})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})`, "gi");
const RAMADAN_HOURS = {
  STT: { "05:00PM": "08:00PM", "06:00PM": "09:00PM", "07:00PM": "10:00PM", "03:30PM": "08:00PM" },
  MW: { "05:00PM": "08:00PM", "06:30PM": "09:30PM", "03:30PM": "08:00PM" }
};

// The format is read off the text, not the tab, so either paste works on either
// tab. Same header test getBannerCourseData splits courses on: "| … Section".
export const isBannerText = text => /\|[^\n]*Section/.test(text);

export const DEMO_QU = `Legal Culture الثقافة القانونية Fall 2026 - 2026 - 1
LAWC 100/ Lecture/ L02 ( Standard Letter )
August 23, 2026 - December 03, 2026
Mon,Wed 03:30 PM - 04:45 PM
I09- College of Law A110
Number Theory Fall 2026 - 2026 - 1
MATH 335/ Lecture/ L01 ( Standard Letter )
August 23, 2026 - December 03, 2026
Sun,Tue,Thu 04:00 PM - 04:50 PM
BCR- Corridor I110
Philosophy of Sirah فقه السيرة Fall 2026 - 2026 - 1
DAWA 210/ Lecture/ L02 ( Standard Letter )
August 23, 2026 - December 03, 2026
Mon,Wed 05:00 PM - 06:20 PM
H08- Business & Econ. Bldg. E104
Social Protection Fall 2026 - 2026 - 1
SOWO 305/ Lecture/ L01 ( Standard Letter )
August 23, 2026 - December 03, 2026
Mon,Wed 09:30 AM - 10:45 AM
BCR- Corridor D222
Stochastic Processes Fall 2026 - 2026 - 1
STAT 312/ Lecture/ L01 ( Standard Letter )
August 23, 2026 - December 03, 2026
Sun,Tue,Thu 10:00 AM - 10:50 AM
BCR- Corridor H209`;

export const DEMO_BANNER = `Mathematical Statistics I | Statistics 221 Section L01 | Class Begin: 01/17/2027 | Class End: 05/06/2027
Planned
01/17/2027 -- 05/06/2027   Sunday,Tuesday,Thursday
S
M
T
W
T
F
S
   03:00 PM - 03:50 PM Type: Class Location: Male Designated Area Building: BCR- Corridor Room: H210
Instructor: Elfaki, Faiz (Primary)
CRN: 26250
Abstract Algebra | Mathematics 233 Section L01 | Class Begin: 01/17/2027 | Class End: 05/06/2027
Registered
01/17/2027 -- 05/06/2027   Sunday,Tuesday,Thursday
S
M
T
W
T
F
S
   11:00 AM - 11:50 AM Type: Class Location: Male Designated Area Building: BCR- Corridor Room: I110
Instructor: Al-Qassem, Hussain (Primary)
CRN: 26401
Applied Regression Analysis | Statistics 231 Section L01 | Class Begin: 01/17/2027 | Class End: 05/06/2027
Registered
01/17/2027 -- 05/06/2027   Monday,Wednesday
S
M
T
W
T
F
S
   12:30 PM - 01:45 PM Type: Class Location: Male Designated Area Building: BCR- Corridor Room: I217
Instructor: Pakyari, Reza (Primary)
CRN: 23087
Complex Analysis | Mathematics 324 Section L01 | Class Begin: 01/17/2027 | Class End: 05/06/2027
Registered
01/17/2027 -- 05/06/2027   Sunday,Tuesday,Thursday
S
M
T
W
T
F
S
   02:00 PM - 02:50 PM Type: Class Location: Male Designated Area Building: BCR- Corridor Room: I111
Instructor: Al-Qassem, Hussain (Primary)
CRN: 24130
Mathematical Modeling | Mathematics 471 Section L01 | Class Begin: 01/17/2027 | Class End: 05/06/2027
Waitlisted
01/17/2027 -- 05/06/2027   Monday,Wednesday
S
M
T
W
T
F
S
   08:00 AM - 09:15 AM Type: Class Location: All Building: H07- College of Engineering Room: C108
Instructor: Ben Haj Rhouma, Mohamed (Primary)
CRN: 24455
Scientific Computation and Programming | Mathematics 365 Section L01 | Class Begin: 01/17/2027 | Class End: 05/06/2027
Registered
01/17/2027 -- 05/06/2027   Monday,Wednesday
S
M
T
W
T
F
S
   03:30 PM - 04:45 PM Type: Class Location: Male Designated Area Building: BCR- Corridor Room: H209
Instructor: Mustafa, Muhammad (Primary)
CRN: 24980`;

/* ------------- MAIN (myQU) ------------- */

function indexOfSemester(string) {
  if (string.includes("Spring")) return string.indexOf("Spring");
  if (string.includes("Fall")) return string.indexOf("Fall");
  if (string.includes("Summer")) return string.indexOf("Summer");
  if (string.includes("Winter")) return string.indexOf("Winter");
}

function splitLectureAndLab(data) {
  const lines = data.split("\n");
  let newData = "";
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes("Lecture") && lines[i].includes("Lab")) {
      let line = lines[i].split("/");
      newData += line.join("/") + "\n";
      newData += lines[i + 4] + "\n" + lines[i + 5] + "\n";
      newData += lines[i - 1] + "\n";
      newData += line.join("/") + "\n";
      newData += lines[i + 2] + "\n" + lines[i + 3] + "\n";
      i += 5;
    } else {
      newData += lines[i] + "\n";
    }
  }
  return newData;
}

const emptyWeek = () => Object.fromEntries(WEEK.map(d => [d, []]));

// Sunday–Thursday always ship, even when empty; Friday and Saturday only ride
// along when something meets on them.
const trimWeek = (week) =>
  Object.fromEntries(WEEK.filter(d => CORE_DAYS.includes(d) || week[d].length).map(d => [d, week[d]]));

// Files a finished record: on the grid when it has both days and a usable time,
// and on the untimed list otherwise. Nothing with a code or a name is thrown
// away — a course without a meeting time (online, TBA, thesis, internship) is
// still part of the schedule, it just cannot be given a slot.
function fileCourse(course, courseDays, week, unscheduled) {
  if (!course.code && !course.name) return;
  course.color = COLORS[course.building] ? COLORS[course.building] : "#8e1837";
  const days = courseDays.filter(d => week[d]);
  if (course.timing && days.length) {
    const [margin, height] = marginHeightCalculator(course.timing);
    if (margin >= 0 && height > 0) {
      course.margin = margin;
      course.height = height;
      for (const day of days) week[day].push(course);
      return;
    }
  }
  course.margin = -1;
  course.height = -1;
  if (days.length) course.days = days;
  unscheduled.push(course);
}

export const getCourseData = (rawData, ramadan = false) => {
  const data = splitLectureAndLab(rawData);
  const regexes = {
    name: /Fall|Spring|Summer|Winter/,
    codeType: CODE_LINE,
    daysTiming: QU_DAY_LIST,
    roomBuilding: /^([A-Z][0-9]{2}|[A-Z]{3})-\s/
  };
  const week = emptyWeek();
  const unscheduled = [];
  let courseDays = [];
  let courseData = {};
  // Both the day list and the record reset here: a course whose day line never
  // parsed must not inherit the previous course's days.
  const flush = () => {
    fileCourse(courseData, courseDays, week, unscheduled);
    courseDays = [];
    courseData = {};
  };

  for (let line of data.split("\n")) {
    line = line.trim();
    if (line.length <= 0) continue;
    const range = parseDateRange(line);
    if (regexes.name.test(line)) {
      flush();
      courseData.name = line.substring(0, indexOfSemester(line)).trim();
    } else if (regexes.codeType.test(line)) {
      const parts = line.split("/").map(x => x.trim());
      courseData.code = parts[0];
      courseData.type = parts[1] ? parts[1] + (parts.length > 3 ? " | " + parts[2] : "") : "";
      courseData.kind = /lab/i.test(parts[1] || "") ? "Lab" : "Lecture";
      // The printed wording as-is ("Lecture", "Lab", "Senior Project"), which is
      // what an untimed course shows in place of the hours it does not have.
      courseData.typeLabel = parts[1] || courseData.kind;
    } else if (regexes.daysTiming.test(line)) {
      const dayText = line.match(regexes.daysTiming)[0];
      courseDays = dayText.split(",").map(x => dayName(x.trim())).filter(Boolean);
      // A "Sun,Tue TBA" row keeps its days and loses only the time.
      const timing = parseTiming(line.slice(dayText.length));
      if (timing) courseData.timing = ramadan ? ramadanTiming(timing) : timing;
    } else if (regexes.roomBuilding.test(line)) {
      const info = line.split(" ");
      courseData.building = info[0].substring(0, info[0].length - 1);
      courseData.room = info[info.length - 1];
      courseData.buildingName = info.slice(1, -1).join(" ").trim();
    } else if (range) {
      [courseData.startDate, courseData.endDate] = range;
    } else if (!courseData.timing && TIME_RANGE.test(line)) {
      const timing = parseTiming(line);
      if (timing) courseData.timing = ramadan ? ramadanTiming(timing) : timing;
    }
  }
  flush();
  return { days: trimWeek(week), unscheduled };
};

/* ------------- myBanner ------------- */

// The meeting row: "03:30 PM - 04:45 PM Type: Class ... Building: I09- ... Room: A110".
// A course with no set time still prints this row, minus the times and often
// with TBA where the room goes, so the time is the only part that has to exist.
function readMeetingRow(cur, line, ramadan) {
  const timing = parseTiming(line);
  if (timing) cur.timing = ramadan ? ramadanTiming(timing) : timing;
  // Multi-word types ("Senior Project", "Independent Study") run up to the next
  // labelled field, so the capture stops there rather than at the first word.
  const ty = line.match(/Type:\s*(.+?)\s*(?=Location:|Building:|Room:|$)/);
  const rawType = ty ? ty[1] : "";
  cur.kind = /lab/i.test(rawType) ? "Lab" : "Lecture";
  cur.type = cur.kind + (cur.section ? " | " + cur.section : "");
  // "Class" is myBanner's filler meeting type and says nothing a reader wants;
  // anything more specific is the real description and is kept verbatim.
  cur.typeLabel = !rawType || /^class$/i.test(rawType) ? cur.kind : rawType;
  const b = line.match(/Building:\s*(.*?)\s*Room:\s*(.*?)\s*$/);
  if (b) {
    const coded = b[1].match(/^([A-Z0-9]{2,4})-\s*(.*)$/);
    if (coded) { cur.building = coded[1]; cur.buildingName = coded[2]; }
    else if (!PLACEHOLDER.test(b[1])) cur.buildingName = b[1];
    if (!PLACEHOLDER.test(b[2])) cur.room = b[2];
  }
}

export const getBannerCourseData = (rawData, ramadan = false) => {
  const week = emptyWeek();
  const unscheduled = [];
  const lines = rawData.split("\n").map(l => l.trim()).filter(l => l.length);
  // head: the header fields, so a second meeting block can start a fresh record
  // from them. met: the current record already has its meeting row.
  let cur = null, head = null, days = [], met = false;
  const commit = () => {
    if (cur) fileCourse(cur, days, week, unscheduled);
    cur = null; days = []; met = false;
  };
  for (const line of lines) {
    // Both the header ("Class Begin: … | Class End: …") and the meeting row
    // ("08/23/2026 -- 12/03/2026   Monday,Wednesday") carry the term; the
    // meeting row is the more specific of the two, so it lands last and wins.
    const range = parseDateRange(line);
    if (line.includes("|") && /Section/.test(line)) {
      commit();
      const segs = line.split("|").map(s => s.trim());
      cur = { name: segs[0] };
      const m = (segs[1] || "").match(/^(.*?)\s+Section\s+(\S+)/);
      if (m) { cur.code = m[1]; cur.section = m[2]; }
      if (range) [cur.startDate, cur.endDate] = range;
      head = { ...cur };
    } else if (cur && /--/.test(line) && DAY_LIST.test(line)) {
      // One CRN can meet at several times (lecture + lab); each block gets its
      // own record instead of overwriting the one before it.
      if (met) { commit(); cur = { ...head }; }
      const dm = line.match(DAY_LIST);
      if (dm) days = dm[0].split(",").map(s => dayName(s.trim())).filter(Boolean);
      if (range) [cur.startDate, cur.endDate] = range;
    // Meeting rows never contain "|"; the "Message: … | Schedule Type: Lecture | …"
    // detail line does, and would otherwise pass for an untimed meeting.
    } else if (cur && !line.includes("|") && (TIME_RANGE.test(line) || /Type:|Building:|Room:/.test(line))) {
      readMeetingRow(cur, line, ramadan);
      met = true;
    }
  }
  commit();
  return { days: trimWeek(week), unscheduled };
};

/* ------------- HELPERS ------------- */

// "Sun" and "Sunday" both land on "Sunday"; anything else is not a day.
function dayName(token) {
  return DAYS[token] || DAYS[token.slice(0, 3)] || null;
}

const ymd = (y, m, d) => String(y) + String(m).padStart(2, "0") + String(d).padStart(2, "0");

// The first and last date on a line, as YYYYMMDD: "August 23, 2026 - December
// 03, 2026" and "Class Begin: 08/23/2026 | Class End: 12/03/2026" both give a
// term that way. A line carrying fewer than two dates is not a range.
function parseDateRange(text) {
  const found = [];
  for (const m of String(text).matchAll(DATE_TOKEN)) {
    found.push(m[1] ? ymd(m[3], m[1], m[2]) : ymd(m[6], MONTHS.indexOf(m[4].toLowerCase()) + 1, m[5]));
  }
  return found.length > 1 ? [found[0], found[found.length - 1]] : null;
}

// "03:30 PM - 04:45 PM" -> ["03:30PM", "04:45PM"]. A meridiem missing on one end
// is taken from the other, a 24h range is converted, and a row that carries no
// time at all (TBA, arranged, online) returns null instead of a broken range.
function parseTiming(text) {
  const m = String(text).match(TIME_RANGE);
  if (!m) return null;
  const norm = (time, suffix) => {
    const padded = time.padStart(5, "0");
    return suffix ? padded + suffix.toUpperCase() : toAmPM(padded);
  };
  return [norm(m[1], m[2] || m[4]), norm(m[3], m[4] || m[2])];
}

function marginHeightCalculator(timing) {
  if (!timing) return [-1, -1];
  const margin = timingToNum(timing[0]);
  const height = timingToNum(timing[1]) - margin;
  return [margin, height];
}

export function timingToNum(timing) {
  timing = toAmPM(timing);
  let hours = +timing.split(":")[0];
  let minutes = +timing.split(":")[1].substring(0, 2) / 60;
  if (timing.substring(timing.length - 2, timing.length) == "PM" && hours != 12) hours += 12;
  return hours + minutes;
}

export const toAmPM = (timing) => {
  if (timing.length > 5) return timing;
  let hours = +timing.substring(0, 2);
  let suffix = "AM";
  if (hours >= 12) {
    suffix = "PM";
    hours -= (hours > 12 ? 12 : 0);
  }
  return String(hours).padStart(2, '0') + timing.substring(2, timing.length) + suffix;
};

function convertTo24Hour(time) {
  let [, hours, minutes, period] = time.match(/(\d{2}):(\d{2})(AM|PM)/);
  hours = parseInt(hours);
  minutes = parseInt(minutes);
  if (period === "PM" && hours !== 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;
  return [hours, minutes];
}

function convertTo12Hour(hours, minutes) {
  let period = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  let formattedMinutes = String(minutes).padStart(2, "0");
  return `${hours}:${formattedMinutes}${period}`;
}

function calculateMinutesBetween(startTime, endTime) {
  let [startHours, startMins] = convertTo24Hour(startTime);
  let startMinutes = startHours * 60 + startMins;
  let [endHours, endMins] = convertTo24Hour(endTime);
  let endMinutes = endHours * 60 + endMins;
  return Math.abs(endMinutes - startMinutes);
}

const ramadanDuration = (mins) => mins > 75 ? 170 : mins;

export const ramadanTiming = (timing, day) => {
  if (!timing) return timing;
  const STT = ["Sunday", "Tuesday", "Thursday"];
  const key = STT.includes(day) ? "STT" : "MW";
  const duration = calculateMinutesBetween(timing[0], timing[1]);
  const isLab = duration > 75;
  if (RAMADAN_HOURS[key][timing[0]] && (isLab) == (timing[0] == "03:30PM")) {
    const startTime = RAMADAN_HOURS[key][timing[0]];
    let [hours, minutes] = convertTo24Hour(startTime);
    let totalMinutes = hours * 60 + minutes + ramadanDuration(duration);
    let newHours = Math.floor(totalMinutes / 60);
    let newMinutes = totalMinutes % 60;
    const endTime = convertTo12Hour(newHours, newMinutes);
    return [startTime, endTime];
  }
  return timing;
};

// Day-aware Ramadan remap (STT vs MW tables are decided per day, not globally).
// Untimed courses have nothing to remap and pass straight through.
export function applyRamadan(sched) {
  const days = {};
  for (const day of Object.keys(sched.days)) {
    days[day] = sched.days[day].map(c => {
      const timing = ramadanTiming(c.timing, day);
      const [margin, height] = marginHeightCalculator(timing);
      return { ...c, timing, margin, height };
    });
  }
  return { days, unscheduled: sched.unscheduled };
}

/* ------------- Breaks + formatting ------------- */

export function computeBreaks(schedule, minGapMins = 15) {
  const out = {};
  for (const day of Object.keys(schedule)) {
    const sorted = [...schedule[day]].filter(c => c.margin >= 0).sort((a, b) => a.margin - b.margin);
    out[day] = [];
    for (let i = 0; i < sorted.length - 1; i++) {
      const start = sorted[i].margin + sorted[i].height;
      const gap = sorted[i + 1].margin - start;
      const mins = Math.round(gap * 60);
      if (mins >= minGapMins) out[day].push({ margin: start, height: gap, mins });
    }
  }
  return out;
}

export function breakLabel(mins) {
  const h = Math.floor(mins / 60), m = mins % 60;
  const mm = m + (m === 1 ? " min" : " mins");
  if (h && m) return h + "h and " + mm + " break";
  if (h) return h + "h break";
  return mm + " break";
}

export function formatTime(t, fmt24) {
  const m = String(t).match(/(\d{1,2}):(\d{2})\s*([AP]M)/i);
  if (!m) return t;
  let h = +m[1];
  if (fmt24) {
    const p = m[3].toUpperCase();
    if (p === "PM" && h !== 12) h += 12;
    if (p === "AM" && h === 12) h = 0;
    return String(h).padStart(2, "0") + ":" + m[2];
  }
  return h + ":" + m[2] + " " + m[3].toUpperCase();
}

export function hourLabel(num, fmt24) {
  let h = num;
  if (fmt24) return String(h).padStart(2, "0") + ":00";
  let suffix = "AM";
  if (h >= 12) { suffix = "PM"; if (h > 12) h -= 12; }
  if (h === 0) h = 12;
  return h + " " + suffix;
}

export function detectSemester(text) {
  const m = text.match(/(Spring|Fall|Summer|Winter)\s+\d{4}/);
  if (m) return m[0];
  const d = text.match(/(\d{2})\/\d{2}\/(\d{4})/);
  if (d) {
    const mo = +d[1];
    const season = mo >= 8 ? "Fall" : mo >= 5 ? "Summer" : "Spring";
    return season + " " + d[2];
  }
  return null;
}
