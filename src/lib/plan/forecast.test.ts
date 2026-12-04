import { describe, expect, test } from "bun:test";
import type { Enrollment, Student } from "@/types/plan";
import { forecast, forecastCourses } from "./forecast";

const e = (term: Enrollment["term"], code: string, credits: number, status: Enrollment["status"], grade?: Enrollment["grade"]): Enrollment =>
  ({ term, code, name: code, credits, status, grade });

const student: Student = {
  curriculumId: "cs66-single-coop",
  entryYear: 2568,
  slotMoves: [],
  enrollments: [
    e("2568/1", "1000001", 3, "passed", "A"),
    e("2568/1", "1000002", 3, "passed", "C"), // GPAX ตอนนี้ (12+6)/6 = 3.00
    e("2569/1", "2000001", 3, "enrolled"),
    e("2569/1", "2000002", 1, "enrolled"),
    e("2569/2", "3000001", 2, "planned"),
  ],
};

describe("forecast", () => {
  test("GPA เทอมและ GPAX หลังจบเทอมรวมเกรดจริง + เกรดที่ใส่", () => {
    const f = forecast(student, { "2569/1": { "2000001": "B", "2000002": "A" } }, "2569/1");
    expect(f.term).toEqual({ gpa: 3.25, credits: 4 }); // (9+4)/4
    expect(f.gpaxNow).toBe(3);
    expect(f.gpaxAfter).toBe(3.1); // (18+13)/10
    expect(f.earnedNow).toBe(6);
    expect(f.earnedAfter).toBe(10);
    expect(f.unfilled).toEqual([]);
  });

  test("S/U/W ไม่นับ GPA · F/U/W ไม่ได้หน่วยกิต", () => {
    const f = forecast(student, { "2569/1": { "2000001": "W", "2000002": "S" } }, "2569/1");
    expect(f.term).toBeNull();
    expect(f.gpaxAfter).toBe(3);
    expect(f.earnedAfter).toBe(7); // S ได้ 1 หน่วยกิต W ไม่ได้
  });

  test("เทอมหลังรวมเกรดที่ใส่ของเทอมก่อน และบอกเทอมที่ยังใส่ไม่ครบ", () => {
    const f = forecast(student, { "2569/1": { "2000001": "F" }, "2569/2": { "3000001": "A" } }, "2569/2");
    expect(f.term).toEqual({ gpa: 4, credits: 2 });
    expect(f.gpaxAfter).toBe(2.36); // (18+0+8)/11 — F นับหน่วยกิตใน GPA ด้วย
    expect(f.unfilled).toEqual([{ term: "2569/1", count: 1 }]);
  });
});

describe("วิชาที่มีเกรดจริงแล้วในเทอมเดียวกัน", () => {
  // เทอม 2569/1 มีวิชาหนึ่งได้เกรดจริงแล้ว (A 4 หน่วยกิต) อีกสองวิชายังกำลังเรียน
  const mixed: Student = {
    ...student,
    enrollments: [...student.enrollments, e("2569/1", "2000003", 4, "passed", "A")],
  };

  test("อยู่ในลิสต์พร้อมเกรดจริง และวิชาที่ตก/ถอนแล้วก็อยู่", () => {
    const withW: Student = { ...mixed, enrollments: [...mixed.enrollments, e("2569/1", "2000004", 3, "withdrawn", "W")] };
    const list = forecastCourses(withW, "2569/1");
    expect(list.map((c) => c.code)).toEqual(["2000001", "2000002", "2000003", "2000004"]);
    expect(list.find((c) => c.code === "2000003")).toMatchObject({ status: "passed", real: "A" });
  });

  test("GPA เทอมรวมเกรดจริงของเทอมนั้น และ GPAX/หน่วยกิตไม่นับซ้ำ", () => {
    const f = forecast(mixed, { "2569/1": { "2000001": "B", "2000002": "A" } }, "2569/1");
    expect(f.term).toEqual({ gpa: 3.63, credits: 8 }); // (9+4+16)/8
    expect(f.gpaxNow).toBe(3.4); // (18+16)/10
    expect(f.gpaxAfter).toBe(3.36); // (18+9+4+16)/14
    expect(f.earnedNow).toBe(10);
    expect(f.earnedAfter).toBe(14);
    expect(f.unfilled).toEqual([]);
  });

  test("ยังไม่ใส่เกรดวิชาอื่น GPA เทอม = เกรดจริงอย่างเดียว · เปลี่ยนเกรดจริงเป็น F = แทนที่ ไม่บวกเพิ่ม", () => {
    expect(forecast(mixed, {}, "2569/1").term).toEqual({ gpa: 4, credits: 4 });
    const f = forecast(mixed, { "2569/1": { "2000003": "F" } }, "2569/1");
    expect(f.term).toEqual({ gpa: 0, credits: 4 });
    expect(f.gpaxAfter).toBe(1.8); // (18+0)/10
    expect(f.earnedAfter).toBe(6); // เสียหน่วยกิตของวิชาที่เปลี่ยนเป็น F
  });
});

describe("saveGrades", () => {
  test("ตั้งสถานะ+เกรดของกล่องในเทอมนั้น และข้ามวิชาที่ไม่ผูกกล่อง", async () => {
    const { emptyDoc } = await import("./doc");
    const { applyEdits } = await import("./build");
    const { curriculumFor } = await import("@/data");
    const { saveGrades } = await import("./forecast");
    const curriculum = curriculumFor("cs66-single-coop");
    const base = emptyDoc("cs66-single-coop", 2568);
    base.base.enrollments = [
      { term: "2569/1", code: "2301265", name: "DSA", credits: 4, status: "enrolled", fillsSlot: "2301265" },
      { term: "2569/1", code: "2301274", name: "Comp Sys", credits: 3, status: "enrolled", fillsSlot: "2301274" },
      { term: "2569/1", code: "9999999", name: "นอกผัง", credits: 3, status: "enrolled" },
    ];
    const r = saveGrades(base, curriculum, applyEdits(base.base, base.edits, curriculum), "2569/1", {
      "2301265": "B+", "2301274": "W", "9999999": "A",
    });
    expect(r.saved).toEqual(["2301265", "2301274"]);
    expect(r.skipped).toEqual(["9999999"]);
    const after = applyEdits(r.doc.base, r.doc.edits, curriculum).enrollments;
    expect(after.find((e) => e.code === "2301265")).toMatchObject({ status: "passed", grade: "B+", term: "2569/1" });
    expect(after.find((e) => e.code === "2301274")).toMatchObject({ status: "withdrawn", grade: "W" });
  });

  test("วิชาที่มีเกรดจริง: เกรดเดิมไม่เขียนทับ · เกรดใหม่แก้เกรด", async () => {
    const { emptyDoc } = await import("./doc");
    const { applyEdits } = await import("./build");
    const { curriculumFor } = await import("@/data");
    const { saveGrades } = await import("./forecast");
    const curriculum = curriculumFor("cs66-single-coop");
    const base = emptyDoc("cs66-single-coop", 2568);
    base.base.enrollments = [
      { term: "2569/1", code: "2301265", name: "DSA", credits: 4, status: "passed", grade: "A", fillsSlot: "2301265" },
      { term: "2569/1", code: "2301274", name: "Comp Sys", credits: 3, status: "passed", grade: "B", fillsSlot: "2301274" },
      { term: "2569/1", code: "2301230", name: "Discrete", credits: 2, status: "enrolled", fillsSlot: "2301230" },
    ];
    const r = saveGrades(base, curriculum, applyEdits(base.base, base.edits, curriculum), "2569/1", {
      "2301265": "A", "2301274": "C+",
    });
    expect(r.saved).toEqual(["2301274"]);
    const after = applyEdits(r.doc.base, r.doc.edits, curriculum).enrollments;
    expect(after.find((e) => e.code === "2301274")).toMatchObject({ status: "passed", grade: "C+" });
  });
});
