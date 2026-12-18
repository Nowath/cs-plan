import type { ClassTime, CourseSchedule, DayCode, ExamTime, SectionInfo } from "@/lib/cugetreg";
import type { AcademicTerm, Enrollment, Grade, Student } from "@/types/plan";

// ตรรกะหน้าตารางเรียน (pure function ทดสอบได้โดยไม่มีเบราว์เซอร์)
// ข้อมูลเวลาเรียนมาจาก CuGetReg ส่วนว่าเรียนวิชาไหน/ตอนไหนมาจากแผนของผู้ใช้

export const DAY_ORDER: DayCode[] = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

/** สถานะที่ถือว่า "จะเรียน/กำลังเรียน" ในเทอมนั้น */
const isActive = (e: Enrollment) => e.status === "planned" || e.status === "enrolled";
/** เรียนจบเทอมนั้นแล้ว (ผ่าน/ตก) — ยังอยู่ในตารางเรียน (ผู้ใช้สั่ง: ได้เกรดแล้วไม่ต้องลบออก)
 *  ถอนไม่นับ เพราะเลิกเข้าเรียนแล้ว อยู่ในตารางจะทำให้เข้าใจผิดว่ายังมีคาบ */
const isAttended = (e: Enrollment) => e.status === "passed" || e.status === "failed";

/** เทอมที่มีวิชากำลังเรียนหรือวางแผนไว้ เรียงตามเวลา (AcademicTerm เรียงแบบสตริงได้) — ใช้กับหน้าคาดการณ์เกรด */
export function activeTerms(student: Student): AcademicTerm[] {
  return [...new Set(student.enrollments.filter(isActive).map((e) => e.term))].sort();
}

/** เทอมในหน้าตารางเรียน: มีวิชากำลังเรียน/วางแผนไว้ หรือเรียนจบแล้ว — เทอมที่ได้เกรดครบแล้วยังเปิดดูตารางได้ */
export function scheduleTerms(student: Student): AcademicTerm[] {
  return [...new Set(student.enrollments.filter((e) => isActive(e) || isAttended(e)).map((e) => e.term))].sort();
}

/** เทอมเริ่มต้น: เทอมที่กำลังเรียนอยู่ล่าสุด ถ้าไม่มีก็เทอมแรกที่วางแผนไว้ */
export function defaultScheduleTerm(student: Student): AcademicTerm | null {
  const enrolled = student.enrollments.filter((e) => e.status === "enrolled").map((e) => e.term).sort();
  return enrolled.at(-1) ?? activeTerms(student)[0] ?? null;
}

export type TermCourse = {
  code: string;
  name: string;
  credits: number;
  status: "planned" | "enrolled";
  /** ช่องในผังที่วิชานี้เติม — ไม่มี = record ที่ไม่ผูกกล่อง (บันทึกเกรดกลับลงผังไม่ได้) */
  slotId?: string;
};

const toCourse = (e: Enrollment) => ({
  code: e.code,
  name: e.name,
  credits: e.credits,
  ...(e.fillsSlot && { slotId: e.fillsSlot }),
});

/** วิชาของเทอมนั้นที่กำลังเรียน/วางแผนไว้ — รหัสซ้ำนับครั้งเดียว (record ซ้ำจากการแก้หลายรอบไม่ควรโผล่สองแถบ) */
export function termCourses(student: Student, term: AcademicTerm): TermCourse[] {
  const seen = new Map<string, TermCourse>();
  for (const e of student.enrollments) {
    if (e.term !== term || !isActive(e) || seen.has(e.code)) continue;
    seen.set(e.code, { ...toCourse(e), status: e.status as TermCourse["status"] });
  }
  return [...seen.values()].sort((a, b) => a.code.localeCompare(b.code));
}

export type ScheduleCourse = Omit<TermCourse, "status"> & {
  status: TermCourse["status"] | "passed" | "failed";
  /** เกรดจริง ของวิชาที่เรียนจบเทอมนั้นแล้ว */
  grade?: Grade;
};

/** วิชาในหน้าตารางเรียน: กำลังเรียน/วางแผนไว้ + ที่เรียนจบเทอมนั้นแล้ว (ผ่าน/ตก) */
export function scheduleCourses(student: Student, term: AcademicTerm): ScheduleCourse[] {
  const out = new Map<string, ScheduleCourse>(termCourses(student, term).map((c) => [c.code, c]));
  for (const e of student.enrollments) {
    if (e.term !== term || !isAttended(e) || out.has(e.code)) continue;
    out.set(e.code, { ...toCourse(e), status: e.status as "passed" | "failed", ...(e.grade && { grade: e.grade }) });
  }
  return [...out.values()].sort((a, b) => a.code.localeCompare(b.code));
}

/**
 * ตอนเรียนที่ใช้: ที่ผู้ใช้เลือกไว้ (ถ้ายังมีอยู่จริงในเทอมนั้น) หรือถ้าวิชามีตอนเดียวก็ใช้ตอนนั้นเลย
 * ตอนที่เลือกไว้แต่หายไป (ตารางปีก่อน → ปีจริงเปลี่ยน) ถือว่ายังไม่เลือก ให้ผู้ใช้เลือกใหม่
 */
export function resolveSection(schedule: CourseSchedule | null, chosen: string | undefined): {
  section: SectionInfo | null;
  auto: boolean;
} {
  if (!schedule) return { section: null, auto: false };
  const picked = chosen ? schedule.sections.find((s) => s.sectionNo === chosen) : undefined;
  if (picked) return { section: picked, auto: false };
  if (schedule.sections.length === 1) return { section: schedule.sections[0], auto: true };
  return { section: null, auto: false };
}

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export type Block = {
  code: string;
  day: DayCode;
  start: number;
  end: number;
  cls: ClassTime;
  /** แถวย่อยในวันนั้น — คาบที่เวลาซ้อนกันวางคนละแถว จะได้เห็นทั้งคู่ */
  lane: number;
  /** รหัสวิชาอื่นที่เวลาชนกับคาบนี้ */
  clashWith: string[];
};

export type DayRow = { day: DayCode; lanes: number; blocks: Block[] };

export type Timetable = {
  rows: DayRow[];
  /** ช่วงเวลาที่แสดง (นาทีนับจากเที่ยงคืน) ปัดเป็นชั่วโมงเต็ม */
  from: number;
  to: number;
  /** คาบที่ไม่มีวัน/เวลา (เช่นนัดเวลาเอง) วางบนตารางไม่ได้ */
  unplaced: { code: string; cls: ClassTime }[];
  /** คู่วิชาที่เวลาเรียนชนกัน ไม่ซ้ำคู่ */
  clashes: [string, string][];
};

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start < b.end && b.start < a.end;

/** วางคาบเรียนลงตารางรายสัปดาห์: แยกวัน → ตรวจชน → จัดแถวย่อยแบบ greedy (คาบที่เริ่มก่อนได้แถวบนก่อน) */
export function buildTimetable(items: { code: string; section: SectionInfo | null }[]): Timetable {
  const byDay = new Map<DayCode, Block[]>();
  const unplaced: Timetable["unplaced"] = [];

  for (const { code, section } of items) {
    for (const cls of section?.classes ?? []) {
      if (!cls.day || !cls.start || !cls.end || toMinutes(cls.end) <= toMinutes(cls.start)) {
        unplaced.push({ code, cls });
        continue;
      }
      const list = byDay.get(cls.day) ?? [];
      list.push({ code, day: cls.day, start: toMinutes(cls.start), end: toMinutes(cls.end), cls, lane: 0, clashWith: [] });
      byDay.set(cls.day, list);
    }
  }

  const clashKeys = new Set<string>();
  const rows: DayRow[] = [];
  let from = 8 * 60;
  let to = 17 * 60;

  // จันทร์–ศุกร์แสดงเสมอให้ตารางมีรูปทรงเดิมทุกเทอม · เสาร์/อาทิตย์แสดงเมื่อมีคาบ
  for (const day of DAY_ORDER) {
    const blocks = (byDay.get(day) ?? []).sort((a, b) => a.start - b.start || a.end - b.end);
    if (!blocks.length && (day === "SA" || day === "SU")) continue;

    for (let i = 0; i < blocks.length; i++) {
      for (let j = i + 1; j < blocks.length; j++) {
        const a = blocks[i];
        const b = blocks[j];
        if (a.code === b.code || !overlaps(a, b)) continue;
        a.clashWith.push(b.code);
        b.clashWith.push(a.code);
        clashKeys.add([a.code, b.code].sort().join("|"));
      }
    }

    const laneEnds: number[] = [];
    for (const b of blocks) {
      let lane = laneEnds.findIndex((end) => end <= b.start);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = b.end;
      b.lane = lane;
      from = Math.min(from, b.start);
      to = Math.max(to, b.end);
    }
    rows.push({ day, lanes: Math.max(1, laneEnds.length), blocks });
  }

  return {
    rows,
    from: Math.floor(from / 60) * 60,
    to: Math.ceil(to / 60) * 60,
    unplaced,
    clashes: [...clashKeys].map((k) => k.split("|") as [string, string]),
  };
}

export type ExamKind = "midterm" | "final";
/** certain = รู้เวลาทั้งคู่และซ้อนกันจริง · false = วันเดียวกันแต่มีวิชาที่ไม่ระบุเวลา จึงแค่ "อาจชน" */
export type ExamClash = { kind: ExamKind; date: string; codes: [string, string]; certain: boolean };

/**
 * สอบชนกัน: วันเดียวกันและช่วงเวลาซ้อนกัน — ถ้าวิชาไหนไม่ระบุเวลา ถือว่าวันเดียวกันคือ "อาจชน" ให้ไปเช็กเอง
 * วันสอบเป็นของทั้งวิชา ไม่ขึ้นกับตอนเรียน
 */
export function examClashes(schedules: CourseSchedule[]): ExamClash[] {
  const out: ExamClash[] = [];
  for (const kind of ["midterm", "final"] as const) {
    const exams = schedules
      .map((s) => ({ code: s.courseNo, exam: s[kind] }))
      .filter((x): x is { code: string; exam: ExamTime } => !!x.exam);
    for (let i = 0; i < exams.length; i++) {
      for (let j = i + 1; j < exams.length; j++) {
        const a = exams[i].exam;
        const b = exams[j].exam;
        if (a.date !== b.date) continue;
        const timed = !!(a.start && a.end && b.start && b.end);
        if (timed && !overlaps(
          { start: toMinutes(a.start!), end: toMinutes(a.end!) },
          { start: toMinutes(b.start!), end: toMinutes(b.end!) },
        )) continue;
        out.push({ kind, date: a.date, codes: [exams[i].code, exams[j].code], certain: timed });
      }
    }
  }
  return out;
}

export type ExamItem = {
  code: string;
  exam: ExamTime;
  /** วิชาที่สอบชน/อาจชนกับวิชานี้ */
  clashes: { code: string; certain: boolean }[];
};
export type ExamGroup = {
  kind: ExamKind;
  /** เรียงตามวันและเวลาสอบ · ไม่ระบุเวลาอยู่ท้ายของวันนั้น */
  items: ExamItem[];
  /** วิชาที่ CuGetReg ไม่มีวันสอบของช่วงนี้ (ไม่มีสอบ หรือยังไม่ประกาศ — แยกไม่ออก) */
  missing: string[];
};

/** รายการสอบแยกกลางภาค/ปลายภาค ได้ครบสองช่วงเสมอ (หน้าเว็บต้องบอกได้ว่าช่วงไหนไม่มีวันสอบ) */
export function buildExamGroups(schedules: CourseSchedule[]): { groups: ExamGroup[]; clashes: ExamClash[] } {
  const clashes = examClashes(schedules);
  const groups = (["midterm", "final"] as const).map((kind): ExamGroup => {
    const items: ExamItem[] = [];
    const missing: string[] = [];
    for (const s of schedules) {
      const exam = s[kind];
      if (!exam) {
        missing.push(s.courseNo);
        continue;
      }
      items.push({
        code: s.courseNo,
        exam,
        clashes: clashes
          .filter((c) => c.kind === kind && c.codes.includes(s.courseNo))
          .map((c) => ({ code: c.codes[0] === s.courseNo ? c.codes[1] : c.codes[0], certain: c.certain })),
      });
    }
    const key = ({ code, exam }: ExamItem) => `${exam.date} ${exam.start ?? "99:99"} ${code}`;
    items.sort((a, b) => key(a).localeCompare(key(b)));
    return { kind, items, missing };
  });
  return { groups, clashes };
}
