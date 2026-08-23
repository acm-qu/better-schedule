// Layout engine for the exported sheet. The same geometry feeds the DOM
// preview and the 2x JPEG canvas so the two never drift apart.
import { breakLabel, computeBreaks, detectSemester, formatTime, hourLabel } from "./parser";

export const COL_W = 160; // fixed width of one day column
export const PAD_X = 26; // horizontal padding of the sheet surface
export const GUTTER = 46;
export const HEADER_H = 30;
export const A4_W = 794; // A4 portrait at 96dpi — the print target the sheet scales into

// The strip of untimed classes that hangs under the grid: lead-in space, its
// caption, then rows of cards.
const STRIP_LEAD = 26;
const STRIP_LABEL_H = 16;
const STRIP_ROW_GAP = 6;
export const STRIP_LABEL = "No specific timing";

export function countCourses(sched) {
  let count = sched.unscheduled.length;
  for (const d of Object.keys(sched.days)) count += sched.days[d].filter(c => c.margin >= 0 && c.height > 0).length;
  return count;
}

// Automatic text contrast: perceived luminance above 150 gets near-black ink.
export function inkFor(hex) {
  const h = String(hex).replace("#", "");
  if (h.length !== 6) return "#fbfafb";
  const r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? "#010000" : "#fbfafb";
}

// The rows of text a class shows, after the field toggles have had their say.
// Shared by the grid blocks and the untimed cards so the two read alike.
function describe(c, fields, fmt24) {
  const parts3 = [];
  if (fields.bcode && c.building) parts3.push(c.building);
  if (fields.bname && c.buildingName) parts3.push(c.buildingName);
  if (fields.room && c.room) parts3.push("Room " + c.room);
  let title;
  if (fields.code && fields.name) title = (c.code ? c.code + " · " : "") + c.name;
  else if (fields.name) title = c.name;
  else if (fields.code) title = c.code || c.name;
  else title = c.type || "";
  return {
    title,
    line2: fields.timing && c.timing ? formatTime(c.timing[0], fmt24) + " – " + formatTime(c.timing[1], fmt24) : false,
    line3: parts3.length ? parts3.join(" · ") : false,
    showLab: fields.icon && c.kind === "Lab",
    showLec: fields.icon && c.kind !== "Lab"
  };
}

export function buildSheetGeometry({ sched, text, pph, fmt24, fields, palette, custom, showBreaks, breakMinGap }) {
  const dayNames = Object.keys(sched.days);
  const untimed = sched.unscheduled;
  // A day column is always COL_W wide, so a Friday or Saturday class widens the
  // sheet instead of squeezing the days that were already there.
  const colW = COL_W;
  const innerW = GUTTER + colW * dayNames.length;
  const sheetW = innerW + PAD_X * 2;
  let mn = Infinity, mx = -Infinity;
  for (const d of dayNames) for (const c of sched.days[d]) if (c.margin >= 0 && c.height > 0) { mn = Math.min(mn, c.margin); mx = Math.max(mx, c.margin + c.height); }
  // A schedule of nothing but untimed courses gets no grid at all, only cards.
  const timed = mn !== Infinity;
  const g0 = timed ? Math.floor(mn) : 0, g1 = timed ? Math.ceil(mx) : 0;
  const gridH = timed ? HEADER_H + (g1 - g0) * pph + 1 : 0;

  const hourLines = [], seps = [], dayCols = [], blocks = [], breaks = [], cards = [];
  if (timed) {
    for (let h = g0; h <= g1; h++) {
      const y = HEADER_H + (h - g0) * pph;
      hourLines.push({ y, labelY: y - 6, label: hourLabel(h, fmt24) });
    }
    for (let i = 0; i <= dayNames.length; i++) seps.push({ x: GUTTER + i * colW, y0: HEADER_H, h: gridH - HEADER_H });
  }

  // First-seen order of name+type across the week decides the palette cycle;
  // untimed courses join the cycle at the end so their cards get a colour too.
  const orderIdx = {};
  let seen = 0;
  for (const d of dayNames) for (const c of sched.days[d]) { const k = c.name + c.type; if (!(k in orderIdx)) orderIdx[k] = seen++; }
  for (const c of untimed) { const k = c.name + c.type; if (!(k in orderIdx)) orderIdx[k] = seen++; }
  const colorFor = k => custom[k] || palette[orderIdx[k] % palette.length];

  dayNames.forEach((d, di) => {
    if (timed) dayCols.push({ x: GUTTER + di * colW, w: colW, name: d });
    for (const c of sched.days[d]) {
      if (!(c.margin >= 0 && c.height > 0)) continue;
      const k = c.name + c.type;
      const bg = colorFor(k);
      blocks.push({
        key: k,
        day: d,
        x: GUTTER + di * colW + 3,
        y: HEADER_H + (c.margin - g0) * pph + 1,
        w: colW - 6,
        h: c.height * pph - 2,
        bg,
        ink: inkFor(bg),
        ...describe(c, fields, fmt24)
      });
    }
  });

  // Courses with no meeting time have nowhere to sit on the grid, so they ride
  // below it as cards instead of dropping off the sheet entirely.
  let stripH = 0;
  if (untimed.length) {
    const perRow = Math.min(dayNames.length, untimed.length);
    const cardW = (innerW - GUTTER) / perRow;
    const drawn = untimed.map(c => {
      const d = describe(c, fields, fmt24);
      // The days survive even when the time does not ("Mon, Wed · Senior Project").
      // With no hours to print, the class type takes that slot: it is the one
      // thing left that still describes the meeting. It is not timing, so the
      // timing toggle does not hide it.
      const when = [];
      if (c.days && c.days.length) when.push(c.days.map(x => x.slice(0, 3)).join(", "));
      if (fields.timing && d.line2) when.push(d.line2);
      else if (c.typeLabel || c.kind) when.push(c.typeLabel || c.kind);
      return { ...d, line2: when.length ? when.join(" · ") : false, key: c.name + c.type };
    });
    const cardH = 12 + 15 + Math.max(...drawn.map(d => (d.line2 ? 14 : 0) + (d.line3 ? 14 : 0)));
    const top = gridH + STRIP_LEAD + STRIP_LABEL_H;
    drawn.forEach((d, i) => {
      const bg = colorFor(d.key);
      cards.push({
        ...d,
        day: null,
        x: GUTTER + (i % perRow) * cardW + 3,
        y: top + Math.floor(i / perRow) * (cardH + STRIP_ROW_GAP),
        w: cardW - 6,
        h: cardH,
        bg,
        ink: inkFor(bg)
      });
    });
    const rows = Math.ceil(untimed.length / perRow);
    stripH = STRIP_LEAD + STRIP_LABEL_H + rows * cardH + (rows - 1) * STRIP_ROW_GAP;
  }

  if (showBreaks) {
    const allBreaks = computeBreaks(sched.days, breakMinGap);
    dayNames.forEach((d, di) => {
      for (const b of allBreaks[d]) breaks.push({
        x: GUTTER + di * colW + 9,
        y: HEADER_H + (b.margin - g0) * pph + 5,
        w: colW - 18,
        h: b.height * pph - 10,
        label: breakLabel(b.mins)
      });
    });
  }

  const boardH = gridH + stripH;
  return {
    gridH,
    boardH,
    innerW,
    sheetW,
    sheetH: 30 + 26 + 14 + boardH + 24,
    sheetTitle: detectSemester(text) || "Schedule",
    hourLines,
    seps,
    dayCols,
    blocks,
    breaks,
    cards,
    cardsLabelY: gridH + STRIP_LEAD,
    orderIdx
  };
}
