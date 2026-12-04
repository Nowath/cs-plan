import type { AcademicTerm, Curriculum, Enrollment, Grade, PlanDoc, StatusEdit, Student } from "@/types/plan";
import { gpaOf, summarize } from "./build";
import { setStatus } from "./doc";
import { scheduleTerms, termCourses, type TermCourse } from "./schedule";

// คาดการณ์เกรด: ผู้ใช้ใส่เกรดที่คิดว่าจะได้ของวิชาที่กำลังเรียน/วางแผนไว้ → GPA เทอมนั้น + GPAX หลังจบเทอม
// เป็น "ถ้า" จนกว่าผู้ใช้กดบันทึก (saveGrades) จึงรับ predictions แยกจาก Student
// วิชาของเทอมนั้นที่มีเกรดจริงแล้วอยู่ในลิสต์ด้วย เกรดตั้งต้น = เกรดจริง (ผู้ใช้เลือกแบบนี้)
// GPA เทอมจึงครบทุกวิชาและตรงกับหัวคอลัมน์ในผัง · เปลี่ยนเกรดของวิชานั้น = "ถ้า" ที่แทนเกรดจริง ไม่นับซ้ำ

/** เกรดที่คาดการณ์ ต่อเทอม ต่อรหัสวิชา (termCourses() นับรหัสซ้ำครั้งเดียว รหัสจึงเป็น key ได้) */
export type Predictions = Partial<Record<AcademicTerm, Record<string, Grade>>>;

/** ไม่มี I เพราะเป็นเกรดค้างชั่วคราว คาดการณ์ไปก็ไม่ได้ตัวเลข */
export const PREDICT_GRADES: Grade[] = ["A", "B+", "B", "C+", "C", "D+", "D", "F", "S", "U", "W"];

/** ไม่ได้หน่วยกิต: ตก / ไม่ผ่านแบบ S/U / ถอน */
const NO_CREDIT = new Set<Grade>(["F", "U", "W"]);

/** เทอมที่คาดการณ์ได้ = เทอมที่มีวิชากำลังเรียน/วางแผนไว้ (ชุดเดียวกับหน้าตารางเรียน) */
export const forecastTerms = scheduleTerms;

export type ForecastCourse = Omit<TermCourse, "status"> & {
  status: Enrollment["status"];
  /** เกรดจริงที่มีอยู่แล้ว — ใช้เป็นเกรดตั้งต้นในหน้าคาดการณ์ */
  real?: Grade;
};

/** วิชาของเทอมนั้นในหน้าคาดการณ์: กำลังเรียน/วางแผนไว้ + ที่มีเกรดจริงแล้ว (ผ่าน/ตก/ถอน) */
export function forecastCourses(student: Student, term: AcademicTerm): ForecastCourse[] {
  const out = new Map<string, ForecastCourse>(termCourses(student, term).map((c) => [c.code, c]));
  for (const e of student.enrollments) {
    if (e.term !== term || !e.grade || e.status === "planned" || e.status === "enrolled" || out.has(e.code)) continue;
    out.set(e.code, {
      code: e.code,
      name: e.name,
      credits: e.credits,
      status: e.status,
      real: e.grade,
      ...(e.fillsSlot && { slotId: e.fillsSlot }),
    });
  }
  return [...out.values()].sort((a, b) => a.code.localeCompare(b.code));
}

/** เกรดที่ใช้คำนวณ: ที่ผู้ใช้ใส่ ถ้าไม่ได้ใส่ก็เกรดจริง */
export const gradeFor = (predictions: Predictions, term: AcademicTerm, c: ForecastCourse): Grade | undefined =>
  predictions[term]?.[c.code] ?? c.real;

const earned = (grade: Grade | undefined, credits: number) => (grade && !NO_CREDIT.has(grade) ? credits : 0);

export type Forecast = {
  /** GPA ของเทอมที่เลือก (เกรดจริง + ที่ใส่) — null = ยังไม่มีวิชาที่นับ GPA (ยังไม่ใส่ หรือใส่แต่ S/U/W) */
  term: { gpa: number; credits: number } | null;
  /** GPAX จากเกรดจริงอย่างเดียว */
  gpaxNow: number | null;
  /** GPAX เมื่อจบเทอมที่เลือก: เกรดจริง + เกรดที่ใส่ของทุกเทอมจนถึงเทอมนี้ */
  gpaxAfter: number | null;
  earnedNow: number;
  earnedAfter: number;
  /** เทอมจนถึงเทอมที่เลือกที่ยังใส่เกรดไม่ครบ — GPAX ข้างบนยังไม่รวมวิชาพวกนี้ ต้องบอกผู้ใช้ */
  unfilled: { term: AcademicTerm; count: number }[];
};

export function forecast(student: Student, predictions: Predictions, term: AcademicTerm): Forecast {
  // เกรดจริง = record ที่จบเทอมแล้ว (กำลังเรียน/วางแผนยังไม่มีเกรดจริง)
  const real = student.enrollments.filter((e) => e.grade && e.status !== "enrolled" && e.status !== "planned");
  const upTo = forecastTerms(student).filter((t) => t <= term);

  const rows = upTo.flatMap((t) =>
    forecastCourses(student, t).map((c) => ({ term: t, course: c, grade: gradeFor(predictions, t, c), credits: c.credits })),
  );
  const graded = rows.filter((r) => r.grade);
  // record จริงที่อยู่ในลิสต์แล้วถูกแทนด้วยแถวในลิสต์ (เกรดเดิมหรือที่เปลี่ยน) ไม่นับซ้ำ
  const inList = new Set(rows.filter((r) => r.course.real).map((r) => `${r.term}|${r.course.code}`));
  const realRest = real.filter((e) => e.term <= term && !inList.has(`${e.term}|${e.code}`));

  const earnedNow = summarize(student).earned;
  return {
    term: gpaOf(graded.filter((g) => g.term === term)),
    gpaxNow: gpaOf(real)?.gpa ?? null,
    gpaxAfter: gpaOf([...realRest, ...graded])?.gpa ?? null,
    earnedNow,
    // คิดเป็นส่วนต่างจากเกรดจริง: earnedNow นับวิชาที่มีเกรดจริงไปแล้ว ห้ามบวกซ้ำ
    earnedAfter: earnedNow + graded.reduce((s, g) => s + earned(g.grade, g.credits) - earned(g.course.real, g.credits), 0),
    unfilled: upTo
      .map((t) => ({ term: t, count: rows.filter((r) => r.term === t && !r.grade).length }))
      .filter((u) => u.count > 0),
  };
}

/** เกรด → สถานะของกล่องในผัง ตามกติกาเดียวกับหน้าแก้สถานะ (GRADES_FOR): F/U = ตก · W = ถอน · ที่เหลือ = ผ่าน */
const statusOf = (g: Grade): StatusEdit["status"] => (g === "F" || g === "U" ? "failed" : g === "W" ? "withdrawn" : "passed");

/**
 * บันทึกเกรดที่ใส่ของเทอมหนึ่งลงแผน: ตั้งสถานะ + เกรดของกล่องในผังที่เทอมนั้น (ผ่าน setStatus ทางเดียวกับหน้าผัง)
 * วิชาที่มีเกรดจริงอยู่แล้วและเลือกเกรดใหม่ = แก้เกรดนั้น
 * วิชาที่ไม่ผูกกล่อง (ไม่มี slotId) บันทึกไม่ได้ คืนรายชื่อให้บอกผู้ใช้
 */
export function saveGrades(
  doc: PlanDoc,
  curriculum: Curriculum,
  student: Student,
  term: AcademicTerm,
  grades: Record<string, Grade>,
): { doc: PlanDoc; saved: string[]; skipped: string[] } {
  const saved: string[] = [];
  const skipped: string[] = [];
  let next = doc;
  for (const c of forecastCourses(student, term)) {
    const grade = grades[c.code];
    if (!grade || grade === c.real) continue; // เกรดเดิม ไม่ต้องเขียนทับ
    if (!c.slotId) {
      skipped.push(c.code);
      continue;
    }
    const status = statusOf(grade);
    // ถอน: setStatus/applyEdits ใส่ W ให้เอง ไม่ต้องส่งเกรด
    next = setStatus(next, curriculum, c.slotId, { status, term, ...(status !== "withdrawn" && { grade }) });
    saved.push(c.code);
  }
  return { doc: next, saved, skipped };
}
