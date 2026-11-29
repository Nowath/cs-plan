import { describe, expect, test } from "bun:test";
import { curriculumFor } from "@/data";
import { applyEdits, buildChart } from "./build";
import { emptyDoc } from "./doc";
import { applyTermStatus, planTermStatus } from "./term-status";

const curriculum = curriculumFor("cs66-single-coop");

function chartOf(doc: ReturnType<typeof emptyDoc>) {
  const student = applyEdits(doc.base, doc.edits, curriculum);
  return buildChart(curriculum, student, { edits: doc.edits, base: doc.base });
}

describe("ตั้งสถานะทั้งเทอม", () => {
  test("ปี 1 เทอม 1: ตั้งกำลังเรียนทุกกล่อง ยกเว้นที่ผ่านแล้วและช่องว่าง", () => {
    const doc = emptyDoc("cs66-single-coop", 2568);
    doc.base.enrollments = [
      { term: "2568/1", code: "2301107", name: "Calc I", credits: 3, status: "passed", grade: "A", fillsSlot: "2301107" },
    ];
    const model = chartOf(doc);
    const i = model.columns.findIndex((c) => c.academic === "2568/1");
    const slots = model.nodes.filter((n) => n.col === i && !n.ghost && n.info).map((n) => n.info!);

    const plan = planTermStatus(slots, "2568/1", "enrolled");
    expect(plan.graded.map((s) => s.slotId)).toEqual(["2301107"]);
    expect(plan.change.length).toBeGreaterThan(0);
    expect(plan.change.some((s) => s.slotId === "2301107")).toBe(false);

    const r = applyTermStatus(doc, curriculum, slots, "2568/1", "enrolled");
    expect(r.changed).toBe(plan.change.length);
    const after = applyEdits(r.doc.base, r.doc.edits, curriculum).enrollments;
    for (const s of plan.change) {
      expect(after.find((e) => e.fillsSlot === s.slotId)).toMatchObject({ status: "enrolled", term: "2568/1" });
    }
    expect(after.find((e) => e.fillsSlot === "2301107")).toMatchObject({ status: "passed", grade: "A" });

    // ล้างกลับ: เปลี่ยนเฉพาะกล่องที่เพิ่งตั้งเป็นกำลังเรียน
    const model2 = chartOf(r.doc);
    const slots2 = model2.nodes.filter((n) => n.col === i && !n.ghost && n.info).map((n) => n.info!);
    expect(planTermStatus(slots2, "2568/1", "none").change.length).toBe(plan.change.length);
  });
});
