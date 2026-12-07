// Run with `bun test`. Edge cases for the myBanner "Schedule details" paste.
import { expect, test } from "bun:test";
import { DEMO_BANNER, DEMO_QU, getBannerCourseData, getCourseData, isBannerText } from "./parser";

const WEEK_ROWS = "S\nM\nT\nW\nT\nF\nS";
const course = (header, ...meetings) =>
  [header, "Registered", ...meetings.flatMap(([dayLine, row]) => [dayLine, WEEK_ROWS, "   " + row]), "Instructor: Doe, Jane (Primary)", "CRN: 10000"].join("\n");
const hdr = (name, code) => `${name} | ${code} | Class Begin: 01/17/2027 | Class End: 05/06/2027`;
const days = d => `01/17/2027 -- 05/06/2027   ${d}`;
const parse = text => (isBannerText(text) ? getBannerCourseData : getCourseData)(text);
const onGrid = s => Object.values(s.days).flat();
const find = (s, name) => onGrid(s).find(c => c.name === name);

test("format detection picks the right reader", () => {
  expect(isBannerText(DEMO_BANNER)).toBe(true);
  expect(isBannerText(DEMO_QU)).toBe(false);
  expect(onGrid(parse(DEMO_BANNER)).length).toBe(15);
  expect(onGrid(parse(DEMO_QU)).length).toBe(12);
});

test("no time, no room, no instructor goes to the untimed list", () => {
  const text = [
    hdr("Senior Project", "Mathematics 499 Section L01"),
    "Registered",
    "01/17/2027 -- 05/06/2027",
    WEEK_ROWS,
    "   Type: Senior Project Location: None Building: None Room: None",
    "No specified Instructor",
    "CRN: 20001"
  ].join("\n");
  const s = parse(text);
  expect(onGrid(s).length).toBe(0);
  expect(s.unscheduled.length).toBe(1);
  const [c] = s.unscheduled;
  expect(c).toMatchObject({ name: "Senior Project", code: "Mathematics 499", typeLabel: "Senior Project", startDate: "20270117", endDate: "20270506" });
  expect(c.room).toBeUndefined();
  expect(c.building).toBeUndefined();
  expect(c.buildingName).toBeUndefined();
});

test("days but TBA time keeps its days on the untimed list", () => {
  const s = parse(course(hdr("Seminar", "Statistics 490 Section L01"), [days("Sunday,Tuesday"), "Type: Class Location: All Building: BCR- Corridor Room: TBA"]));
  expect(s.unscheduled[0].days).toEqual(["Sunday", "Tuesday"]);
  expect(s.unscheduled[0].room).toBeUndefined();
});

test("timed class with no room still lands on the grid", () => {
  const s = parse(course(hdr("Online Class", "Mathematics 101 Section L01"), [days("Monday,Wednesday"), "09:30 AM - 10:45 AM Type: Class Location: All Building: None Room: None"]));
  const c = find(s, "Online Class");
  expect(c.timing).toEqual(["09:30AM", "10:45AM"]);
  expect(c.room).toBeUndefined();
  expect(s.days.Monday.length).toBe(1);
});

test("5-letter subjects and 4-character course numbers", () => {
  const text = [
    course(hdr("Data Structures", "CMPSC 2010 Section L51"), [days("Sunday,Tuesday,Thursday"), "08:00 AM - 08:50 AM Type: Class Location: All Building: H07- College of Engineering Room: C108"]),
    course(hdr("General Chemistry Lab", "Chemistry 101L Section B01"), [days("Monday"), "01:00 PM - 03:50 PM Type: Lab Location: All Building: C01- Women's Science Bldg Room: B120"]),
    course(hdr("Precalculus", "Mathematics P100 Section L02"), [days("Wednesday"), "11:00 AM - 11:50 AM Type: Class Location: All Building: BCR- Corridor Room: I110"])
  ].join("\n");
  const s = parse(text);
  expect(find(s, "Data Structures")).toMatchObject({ code: "CMPSC 2010", section: "L51", building: "H07" });
  expect(find(s, "General Chemistry Lab")).toMatchObject({ code: "Chemistry 101L", kind: "Lab", building: "C01", buildingName: "Women's Science Bldg" });
  expect(find(s, "Precalculus")).toMatchObject({ code: "Mathematics P100", section: "L02" });
});

test("Saturday and Friday classes add their columns, others stay hidden", () => {
  const s = parse(course(hdr("Weekend Workshop", "Mathematics 300 Section S01"), [days("Saturday"), "09:00 AM - 11:50 AM Type: Class Location: All Building: BCR- Corridor Room: H210"]));
  expect(Object.keys(s.days)).toEqual(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Saturday"]);
  expect(s.days.Saturday[0].name).toBe("Weekend Workshop");
  const f = parse(course(hdr("Friday Lab", "Physics 101L Section B01"), [days("Friday"), "02:00 PM - 04:50 PM Type: Lab Location: All Building: BCR- Corridor Room: H210"]));
  expect(Object.keys(f.days)).toContain("Friday");
});

test("a course with two meeting times keeps both", () => {
  const s = parse(course(hdr("Physics I", "Physics 101 Section L01"),
    [days("Sunday,Tuesday"), "10:00 AM - 10:50 AM Type: Class Location: All Building: BCR- Corridor Room: H210"],
    [days("Thursday"), "01:00 PM - 03:50 PM Type: Lab Location: All Building: C01- Women's Science Bldg Room: B120"]));
  expect(s.days.Sunday.map(c => c.timing)).toEqual([["10:00AM", "10:50AM"]]);
  expect(s.days.Tuesday.length).toBe(1);
  expect(s.days.Thursday[0]).toMatchObject({ timing: ["01:00PM", "03:50PM"], kind: "Lab", room: "B120", code: "Physics 101" });
});

test("Arabic names, 'Section' in the name, CRLF and page chrome around the list", () => {
  const text = [
    "Schedule Details",
    course(hdr("Legal Culture الثقافة القانونية", "Law 100 Section L02"), [days("Monday,Wednesday"), "03:30 PM - 04:45 PM Type: Class Location: All Building: I09- College of Law Room: A110"]),
    course(hdr("Conic Sections", "Mathematics 210 Section L01"), [days("Sunday"), "12:00 PM - 12:50 PM Type: Class Location: All Building: BCR- Corridor Room: I111"]),
    "Total Hours | Registered: 6 | Billing: 6 | CEU: 0 | Min: 0 | Max: 21"
  ].join("\r\n");
  const s = parse(text);
  expect(find(s, "Legal Culture الثقافة القانونية")).toMatchObject({ code: "Law 100", room: "A110" });
  expect(find(s, "Conic Sections")).toMatchObject({ code: "Mathematics 210", timing: ["12:00PM", "12:50PM"] });
  expect(onGrid(s).length).toBe(3);
  expect(s.unscheduled.length).toBe(0);
});

test("the Message: detail line is not mistaken for a meeting", () => {
  const text = [
    hdr("Abstract Algebra", "Mathematics 233 Section L01"),
    "Registered",
    "Message: **Web Registered** | Hours: 3 | Level: Undergraduate | Campus: Male Designated Area | Schedule Type: Lecture | Instructional Method: English | Grade Mode: Standard Letter",
    days("Sunday,Tuesday,Thursday"),
    WEEK_ROWS,
    "   11:00 AM - 11:50 AM Type: Class Location: Male Designated Area Building: BCR- Corridor Room: I110",
    "Instructor: Al-Qassem, Hussain (Primary)",
    "CRN: 26401"
  ].join("\n");
  const s = parse(text);
  expect(s.unscheduled.length).toBe(0);
  expect(onGrid(s).length).toBe(3);
  expect(s.days.Sunday[0]).toMatchObject({ timing: ["11:00AM", "11:50AM"], typeLabel: "Lecture", room: "I110" });
});
