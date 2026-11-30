import { describe, expect, test } from "bun:test";
import { curriculumFor } from "@/data";
import { applyEdits, buildChart } from "./build";
import { emptyDoc, setFill } from "./doc";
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

  test("ล้างสถานะทั้งเทอม: วิชาที่เติมช่องว่างไว้ยังอยู่ ไม่ต้องค้นใหม่", () => {
    let doc = setFill(emptyDoc("cs66-single-coop", 2568), curriculum, "free-1", {
      code: "0123104",
      name: "UNIV THAI READING",
      credits: 3,
    });
    const academic = applyEdits(doc.base, doc.edits, curriculum).enrollments.find((e) => e.fillsSlot === "free-1")!.term;
    const slotsIn = (d: typeof doc) => {
      const model = chartOf(d);
      const i = model.columns.findIndex((c) => c.academic === academic);
      return model.nodes.filter((n) => n.col === i && !n.ghost && n.info).map((n) => n.info!);
    };
    expect(planTermStatus(slotsIn(doc), academic, "none").change.map((s) => s.slotId)).toContain("free-1");
    doc = applyTermStatus(doc, curriculum, slotsIn(doc), academic, "none").doc;

    const after = slotsIn(doc).find((s) => s.slotId === "free-1")!;
    expect(after.current).toBeNull();
    expect(after.held?.code).toBe("0123104");
    // ตั้งทั้งเทอมเป็นวางแผนอีกรอบ ช่องนี้ไม่ถูกนับเป็นช่องว่าง
    const again = planTermStatus(slotsIn(doc), academic, "planned");
    expect(again.empty.some((s) => s.slotId === "free-1")).toBe(false);
    expect(again.change.some((s) => s.slotId === "free-1")).toBe(true);
  });

  test("ล้างหมด: เอาเกรดของเทอมนี้ออกด้วย แต่ไม่แตะเทอมอื่น และวิชาที่เติมไว้ยังอยู่", () => {
    let doc = emptyDoc("cs66-single-coop", 2568);
    doc.base.enrollments = [
      { term: "2568/1", code: "2301107", name: "Calc I", credits: 3, status: "passed", grade: "A", fillsSlot: "2301107" },
      { term: "2568/2", code: "2301108", name: "Calc II", credits: 3, status: "passed", grade: "B", fillsSlot: "2301108" },
    ];
    doc = setFill(doc, curriculum, "free-1", { code: "0123104", name: "UNIV THAI READING", credits: 3 });
    const free = applyEdits(doc.base, doc.edits, curriculum).enrollments.find((e) => e.fillsSlot === "free-1")!;
    // ให้ช่องเสรีมีเกรดในเทอม 2568/1 ด้วย
    doc = { ...doc, edits: { ...doc.edits, status: { "free-1": { status: "passed", grade: "A", term: "2568/1" } } } };
    expect(free.code).toBe("0123104");

    const model = chartOf(doc);
    const i = model.columns.findIndex((c) => c.academic === "2568/1");
    const slots = model.nodes.filter((n) => n.col === i && !n.ghost && n.info).map((n) => n.info!);
    const plan = planTermStatus(slots, "2568/1", "all");
    expect(plan.graded).toEqual([]);
    expect(plan.change.map((s) => s.slotId).sort()).toEqual(["2301107", "free-1"]);

    const r = applyTermStatus(doc, curriculum, slots, "2568/1", "all").doc;
    const after = applyEdits(r.base, r.edits, curriculum);
    expect(after.enrollments.some((e) => e.term === "2568/1")).toBe(false);
    expect(after.enrollments.find((e) => e.fillsSlot === "2301108")).toMatchObject({ status: "passed", grade: "B" });

    const freeInfo = chartOf(r).nodes.find((n) => n.id === "free-1" && !n.ghost)!.info!;
    expect(freeInfo.current).toBeNull();
    expect(freeInfo.held?.code).toBe("0123104");
  });
});

