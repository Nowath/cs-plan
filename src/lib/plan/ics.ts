import type { CourseSchedule, DayCode, ExamTime, SectionInfo } from "@/lib/cugetreg";
import type { AcademicTerm } from "@/types/plan";

// ส่งออกตารางเรียนเป็นไฟล์ปฏิทิน (.ics, RFC 5545) ให้นำเข้า Google/Apple Calendar ได้
// คาบเรียน = event ซ้ำทุกสัปดาห์ตั้งแต่วันเปิดเทอมถึงวันเรียนวันสุดท้าย · วันสอบ = event ครั้งเดียว
// แอปไม่รู้ปฏิทินการศึกษาของจุฬาฯ (วันเปิด/ปิดเทอม วันหยุด สัปดาห์สอบ) ผู้ใช้จึงต้องเป็นคนกำหนดช่วงวันเอง

export type IcsCourse = {
  code: string;
  name: string;
  /** ตอนเรียนที่เลือกแล้ว — null = ยังไม่เลือก ข้ามคาบเรียนของวิชานี้ */
  section: SectionInfo | null;
  /** ข้อมูลจาก CuGetReg (ใช้วันสอบ) — null = ไม่พบวิชา */
  schedule: CourseSchedule | null;
};

export type IcsResult = { ics: string; classes: number; exams: number };

const TZ = "Asia/Bangkok";
// เวลาไทยไม่มี daylight saving จึงประกาศ +07:00 คงที่ช่วงเดียวพอ — ปฏิทินบางตัวต้องมี VTIMEZONE ถึงจะอ่าน TZID ได้
const VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  `TZID:${TZ}`,
  "BEGIN:STANDARD",
  "DTSTART:19700101T000000",
  "TZOFFSETFROM:+0700",
  "TZOFFSETTO:+0700",
  "TZNAME:+07",
  "END:STANDARD",
  "END:VTIMEZONE",
];

const WEEKDAY: Record<DayCode, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

/** "YYYY-MM-DD" → Date เที่ยงคืน UTC (คิดวันแบบปฏิทินล้วน ไม่ให้เขตเวลาของเครื่องมาเลื่อนวัน) */
const parseDate = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
};
const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");
const hm = (t: string) => t.replace(":", "") + "00";

/** วันแรกตั้งแต่ from ที่ตรงกับวันในสัปดาห์นั้น */
function firstOnOrAfter(from: Date, day: DayCode): Date {
  const shift = (WEEKDAY[day] - from.getUTCDay() + 7) % 7;
  return new Date(from.getTime() + shift * 86_400_000);
}

/** ข้อความใน ics ต้อง escape \ ; , และขึ้นบรรทัดใหม่ */
const text = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** บรรทัดยาวเกิน 75 byte ต้องพับ (บรรทัดต่อขึ้นต้นด้วยช่องว่าง) — นับเป็น byte UTF-8 เพราะตัวไทยตัวละ 3 byte */
function fold(line: string): string {
  const enc = new TextEncoder();
  const parts: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    // บรรทัดแรกได้ 75 byte บรรทัดต่อได้ 74 เพราะช่องว่างนำหน้านับด้วย
    if (bytes + n > (parts.length === 0 ? 75 : 74)) {
      parts.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

const EXAM_LABEL = { midterm: "สอบกลางภาค", final: "สอบปลายภาค" } as const;

export function buildIcs(opts: {
  term: AcademicTerm;
  courses: IcsCourse[];
  /** วันเรียนวันแรก / วันเรียนวันสุดท้าย "YYYY-MM-DD" · null = เฉพาะวันสอบ ไม่ใส่คาบเรียน (ไม่ต้องรู้ช่วงเปิดเทอม) */
  range: { start: string; end: string } | null;
  /** ใส่วันสอบด้วยไหม — ปิดเมื่อวันสอบเป็นของปีก่อน (CuGetReg ยังไม่ประกาศเทอมนี้) */
  exams: boolean;
  now: Date;
}): IcsResult {
  const range = opts.range && { start: parseDate(opts.range.start), end: parseDate(opts.range.end) };
  if (range && range.end < range.start) throw new Error("วันสุดท้ายต้องไม่ก่อนวันเปิดเทอม");

  const stamp = opts.now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const uidBase = opts.term.replace("/", "-");
  // UID ไม่ขึ้นกับว่าส่งออกแบบไหน: นำเข้าตารางสอบหลังตารางเรียน วันสอบเดิมถูกอัปเดต ไม่ขึ้นซ้ำ
  // UNTIL ต้องเป็น UTC เมื่อ DTSTART มี TZID: สิ้นวันสุดท้ายตามเวลาไทย (23:59:59 +07) = 16:59:59Z
  const events: string[][] = [];
  let classes = 0;
  let exams = 0;

  for (const c of opts.courses) {
    if (range) c.section?.classes.forEach((cls, i) => {
      if (!cls.day || !cls.start || !cls.end) return; // ไม่มีวัน/เวลา วางในปฏิทินไม่ได้ (เหมือนในตาราง)
      const first = firstOnOrAfter(range.start, cls.day);
      if (first > range.end) return;
      const where = [cls.building, cls.room].filter(Boolean).join(" ");
      events.push([
        `UID:${uidBase}-${c.code}-${c.section!.sectionNo}-${i}@owlplan`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=${TZ}:${ymd(first)}T${hm(cls.start)}`,
        `DTEND;TZID=${TZ}:${ymd(first)}T${hm(cls.end)}`,
        `RRULE:FREQ=WEEKLY;UNTIL=${ymd(range.end)}T165959Z`,
        `SUMMARY:${text(`${c.name} (${cls.type})`)}`,
        ...(where ? [`LOCATION:${text(where)}`] : []),
        `DESCRIPTION:${text(`${c.code} ตอน ${c.section!.sectionNo}`)}`,
      ]);
      classes++;
    });

    if (!opts.exams || !c.schedule) continue;
    for (const kind of ["midterm", "final"] as const) {
      const exam: ExamTime | null = c.schedule[kind];
      if (!exam) continue;
      const day = parseDate(exam.date);
      // วันสอบไม่ระบุเวลา → event ทั้งวัน (DTEND แบบวันที่ = วันถัดไป ตามสเปก)
      const when = exam.start && exam.end
        ? [`DTSTART;TZID=${TZ}:${ymd(day)}T${hm(exam.start)}`, `DTEND;TZID=${TZ}:${ymd(day)}T${hm(exam.end)}`]
        : [`DTSTART;VALUE=DATE:${ymd(day)}`, `DTEND;VALUE=DATE:${ymd(new Date(day.getTime() + 86_400_000))}`];
      events.push([
        `UID:${uidBase}-${c.code}-${kind}@owlplan`,
        `DTSTAMP:${stamp}`,
        ...when,
        `SUMMARY:${text(`${EXAM_LABEL[kind]} ${c.name}`)}`,
        `DESCRIPTION:${text(c.code)}`,
      ]);
      exams++;
    }
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//OwlPlan//Timetable//TH",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${text(`${range ? "ตารางเรียน" : "ตารางสอบ"} ${opts.term}`)}`,
    `X-WR-TIMEZONE:${TZ}`,
    ...VTIMEZONE,
    ...events.flatMap((e) => ["BEGIN:VEVENT", ...e, "END:VEVENT"]),
    "END:VCALENDAR",
  ];
  return { ics: lines.map(fold).join("\r\n") + "\r\n", classes, exams };
}
