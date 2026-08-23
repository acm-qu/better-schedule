export type TDay = "Sunday" | "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday";

export interface ICourse {
  name:string;
  code?:string;
  type:string;
  kind:"Lab" | "Lecture";
  /** The type as printed ("Lecture", "Lab", "Senior Project"). Display only —
   *  `kind` stays coarse for the icon, `type` stays the palette key. */
  typeLabel?:string;
  section?:string;
  /** Absent on a course with no meeting time (online, TBA, thesis). */
  timing?:[string, string];
  /** Only on untimed courses, and only when the days were printed anyway. */
  days?:TDay[];
  building?:string;
  buildingName?:string;
  room?:string;
  /** -1 / -1 marks a course that cannot be placed on the grid. */
  margin:number;
  height:number;
  color?:string;
}

export interface TSchedule {
  /** Sunday–Thursday always; Friday/Saturday only when a class falls on them. */
  days:Partial<Record<TDay, ICourse[]>>;
  unscheduled:ICourse[];
}

export interface ITheme {
  readonly pageBg:string;
  readonly ink:string;
  readonly body:string;
  readonly muted:string;
  readonly hair:string;
  readonly inputBg:string;
  readonly popBg:string;
  readonly navBg:string;
  readonly sheetBg:string;
  readonly sheetInk:string;
  readonly sheetMuted:string;
  readonly hairFaint:string;
  readonly edge:string;
}

export interface IPreset {
  readonly colors:readonly string[];
  readonly accent:string;
}

export type TFontKey = "ACM" | "University" | "Code";

export interface IFontStyle {
  readonly key:TFontKey;
  readonly fonts:readonly { readonly label:string; readonly fam:string; readonly plus?:boolean }[];
}
