import type { AcademicTerm, Curriculum, Grade, PlanDoc, StatusEdit, Student } from "@/types/plan";
import { gpaOf, summarize } from "./build";
import { setStatus } from "./doc";
import { scheduleTerms, termCourses } from "./schedule";

// คาดการณ์เกรด: ผู้ใช้ใส่เกรดที่คิดว่าจะได้ของวิชาที่กำลังเรียน/วางแผนไว้ → GPA เทอมนั้น + GPAX หลังจบเทอม
// เป็น "ถ้า" จนกว่าผู้ใช้กดบันทึก (saveGrades) จึงรับ predictions แยกจาก Student

/** เกรดที่คาดการณ์ ต่อเทอม ต่อรหัสวิชา (termCourses() นับรหัสซ้ำครั้งเดียว รหัสจึงเป็น key ได้) */
export type Predictions = Partial<Record<AcademicTerm, Record<string, Grade>>>;

/** ไม่มี I เพราะเป็นเกรดค้างชั่วคราว คาดการณ์ไปก็ไม่ได้ตัวเลข */
export const PREDICT_GRADES: Grade[] = ["A", "B+", "B", "C+", "C", "D+", "D", "F", "S", "U", "W"];

/** ไม่ได้หน่วยกิต: ตก / ไม่ผ่านแบบ S/U / ถอน */
const NO_CREDIT = new Set<Grade>(["F", "U", "W"]);

/** เทอมที่คาดการณ์ได้ = เทอมที่มีวิชากำลังเรียน/วางแผนไว้ (ชุดเดียวกับหน้าตารางเรียน) */
export const forecastTerms = scheduleTerms;

export type Forecast = {
  /** GPA ของเทอมที่เลือกจากเกรดที่ใส่ — null = ยังไม่มีวิชาที่นับ GPA (ยังไม่ใส่ หรือใส่แต่ S/U/W) */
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

  const guessed = upTo.flatMap((t) =>
    termCourses(student, t).flatMap((c) => {
      const grade = predictions[t]?.[c.code];
      return grade ? [{ term: t, grade, credits: c.credits }] : [];
    }),
  );
  const unfilled = upTo
    .map((t) => ({ term: t, count: termCourses(student, t).filter((c) => !predictions[t]?.[c.code]).length }))
    .filter((u) => u.count > 0);

  const earnedNow = summarize(student).earned;
  return {
    term: gpaOf(guessed.filter((g) => g.term === term)),
    gpaxNow: gpaOf(real)?.gpa ?? null,
    gpaxAfter: gpaOf([...real.filter((e) => e.term <= term), ...guessed])?.gpa ?? null,
    earnedNow,
    earnedAfter: earnedNow + guessed.filter((g) => !NO_CREDIT.has(g.grade)).reduce((s, g) => s + g.credits, 0),
    unfilled,
  };
}

/** เกรด → สถานะของกล่องในผัง ตามกติกาเดียวกับหน้าแก้สถานะ (GRADES_FOR): F/U = ตก · W = ถอน · ที่เหลือ = ผ่าน */
const statusOf = (g: Grade): StatusEdit["status"] => (g === "F" || g === "U" ? "failed" : g === "W" ? "withdrawn" : "passed");

/**
 * บันทึกเกรดที่ใส่ของเทอมหนึ่งลงแผน: ตั้งสถานะ + เกรดของกล่องในผังที่เทอมนั้น (ผ่าน setStatus ทางเดียวกับหน้าผัง)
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
  for (const c of termCourses(student, term)) {
    const grade = grades[c.code];
    if (!grade) continue;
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
