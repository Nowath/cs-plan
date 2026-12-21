import { describe, expect, test } from "bun:test";
import { curriculumFor } from "@/data";
import type { PlanDoc, StatusEdit } from "@/types/plan";
import { applyEdits, gpaOf, summarize } from "./build";
import { changeEntryYear, emptyDoc, parsePlanDoc, setFill, setStatus, switchTemplate } from "./doc";
import { forecast } from "./forecast";

const curriculum = curriculumFor("cs66-single-coop");
const CALC = "2301107";
const studentOf = (doc: PlanDoc) => applyEdits(doc.base, doc.edits, curriculum);
const set = (doc: PlanDoc, edit: StatusEdit | null, slot = CALC) => setStatus(doc, curriculum, slot, edit);
const calc = (doc: PlanDoc) =>
  studentOf(doc).enrollments.filter((e) => e.fillsSlot === CALC).map((e) => `${e.term} ${e.status} ${e.grade ?? "-"}`).sort();

/** Programming A (4) + Calculus I F (3) ในเทอม 2568/1 → GPAX 16/7 */
const failed = () =>
  set(
    set(emptyDoc("cs66-single-coop", 2568), { status: "passed", grade: "A", term: "2568/1" }, "2301173"),
    { status: "failed", grade: "F", term: "2568/1" },
  );
const retaking = () => set(failed(), { status: "enrolled", term: "2568/2" });

describe("ประวัติตก/ถอนตอนลงใหม่", () => {
  test("F ยังนับใน GPAX และในการคาดการณ์", () => {
    const s = studentOf(retaking());
    expect(summarize(s).gpax).toBe(2.29);
    const f = forecast(s, { "2568/2": { [CALC]: "B" } }, "2568/2");
    expect(f.gpaxNow).toBe(2.29);
    expect(f.gpaxAfter).toBe(2.5); // (16+0+9)/10
    expect(f.earnedAfter).toBe(7);
  });

  test("ตก → ถอน → ผ่าน เก็บครบทุกครั้ง", () => {
    let doc = set(retaking(), { status: "withdrawn", term: "2568/2" });
    doc = set(doc, { status: "passed", grade: "B", term: "2569/1" });
    expect(calc(doc)).toEqual(["2568/1 failed F", "2568/2 withdrawn W", "2569/1 passed B"]);
  });

  test("แก้ที่กรอกผิดไม่ทิ้ง F ค้าง: เทอมเดิม / เปลี่ยนแค่เทอม / ย้อนไปแก้หลังลงใหม่", () => {
    expect(calc(set(failed(), { status: "passed", grade: "C", term: "2568/1" }))).toEqual(["2568/1 passed C"]);
    expect(calc(set(failed(), { status: "failed", grade: "F", term: "2568/2" }))).toEqual(["2568/2 failed F"]);
    expect(calc(set(retaking(), { status: "passed", grade: "C", term: "2568/1" }))).toEqual(["2568/1 passed C"]);
  });

  test("ล้างเทอมที่ลงใหม่เหลือ F · ล้าง F ได้ · คืนค่าเดิมทิ้งทั้งหมด", () => {
    const cleared = set(retaking(), { status: "none", term: "2568/2" });
    expect(calc(cleared)).toEqual(["2568/1 failed F"]);
    const gone = set(cleared, { status: "none", term: "2568/1" });
    expect(calc(gone)).toEqual([]);
    expect(calc(set(gone, { status: "enrolled", term: "2568/2" }))).toEqual(["2568/2 enrolled -"]);
    expect(calc(set(retaking(), null))).toEqual([]);
  });

  test("ทับ record ของ base ในเทอมเดียวกัน ไม่นับซ้ำ", () => {
    let doc = emptyDoc("cs66-single-coop", 2568);
    doc.base.enrollments = [{ term: "2568/1", code: CALC, name: "Calc", credits: 3, status: "failed", grade: "F", fillsSlot: CALC }];
    doc = set(doc, { status: "withdrawn", term: "2568/1" });
    doc = set(doc, { status: "enrolled", term: "2568/2" });
    expect(calc(doc)).toEqual(["2568/1 withdrawn W", "2568/2 enrolled -"]);
  });

  test("ช่องว่างที่เติมวิชา: F เก็บรหัสและหน่วยกิตของวิชานั้น", () => {
    let doc = setFill(emptyDoc("cs66-single-coop", 2568), curriculum, "gen-1", { code: "0123104", name: "THAI", credits: 2 });
    doc = set(doc, { status: "failed", grade: "F", term: "2569/1" }, "gen-1");
    doc = set(doc, { status: "planned", term: "2569/2" }, "gen-1");
    expect(studentOf(doc).enrollments.find((e) => e.status === "failed")).toMatchObject({ code: "0123104", credits: 2 });
  });

  test("ตามไปตอนส่งออก/นำเข้า เปลี่ยนปีที่เข้า และเปลี่ยนแผน", () => {
    const doc = retaking();
    const parsed = parsePlanDoc(JSON.parse(JSON.stringify(doc)));
    expect(parsed.ok && calc(parsed.doc)).toEqual(calc(doc));
    expect(calc(changeEntryYear(doc, 2569, true))).toEqual(["2569/1 failed F", "2569/2 enrolled -"]);
    expect(calc(switchTemplate(doc, curriculumFor("cs66-single-intern")).doc)).toEqual(calc(doc));
    const bad = { ...doc, edits: { ...doc.edits, history: [{ term: "x" }] } };
    expect(parsePlanDoc(bad).ok).toBe(false);
  });
});

test("gpaOf ปัดครึ่งขึ้นถูกทุกผลหาร (48.5/20 = 2.425 → 2.43)", () => {
  expect(gpaOf([{ grade: "B+", credits: 1 }, { grade: "B", credits: 9 }, { grade: "C", credits: 8 }, { grade: "D", credits: 2 }])?.gpa).toBe(2.43);
});
