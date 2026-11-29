import { describe, expect, test } from "bun:test";
import { curriculumFor } from "@/data";
import type { PlanDoc } from "@/types/plan";
import { applyEdits, buildChart } from "./build";
import { emptyDoc, parsePlanDoc, setFill, setMove, setStatus } from "./doc";

const curriculum = curriculumFor("cs66-single-coop");
const free = curriculum.slots.find((s) => s.id === "free-1")!;

function nodeOf(doc: PlanDoc, id: string) {
  const student = applyEdits(doc.base, doc.edits, curriculum);
  const model = buildChart(curriculum, student, { edits: doc.edits, base: doc.base });
  const n = model.nodes.find((x) => x.id === id && !x.ghost)!;
  return { node: n, column: model.columns[n.col] };
}

describe("ย้ายช่องว่างไปเทอมอื่น", () => {
  test("ช่องเสรีที่ยังไม่เติมวิชาย้ายได้ แล้ววิชาที่เติมทีหลังได้เทอมใหม่", () => {
    let doc = emptyDoc("cs66-single-coop", 2568);
    const to = { year: 4, sem: 2 } as const;
    expect(free.term).not.toEqual(to);
    doc = setMove(doc, curriculum, "free-1", to);
    expect(nodeOf(doc, "free-1").column.academic).toBe("2571/2");
    expect(nodeOf(doc, "free-1").node.info!.edited.move).toBe(true);

    doc = setFill(doc, curriculum, "free-1", { code: "2301170", name: "X", credits: 3 });
    const student = applyEdits(doc.base, doc.edits, curriculum);
    expect(student.enrollments.find((e) => e.fillsSlot === "free-1")?.term).toBe("2571/2");
  });

  test("ย้ายกลับตำแหน่งตามผัง = ลบการย้ายทิ้ง", () => {
    let doc = setMove(emptyDoc("cs66-single-coop", 2568), curriculum, "free-1", { year: 4, sem: 2 });
    doc = setMove(doc, curriculum, "free-1", free.term);
    expect(doc.edits.moves).toEqual({});
  });

  test("ส่งออก/นำเข้าแล้วการย้ายยังอยู่ และไฟล์ที่ไม่มี moves ยังนำเข้าได้", () => {
    const doc = setMove(emptyDoc("cs66-single-coop", 2568), curriculum, "free-1", { year: 4, sem: 2 });
    const r = parsePlanDoc(JSON.parse(JSON.stringify(doc)));
    expect(r.ok && r.doc.edits.moves).toEqual({ "free-1": { year: 4, sem: 2 } });
    const old = JSON.parse(JSON.stringify(emptyDoc("cs66-single-coop", 2568)));
    expect(parsePlanDoc(old).ok).toBe(true);
    old.edits.moves = { "free-1": { year: 9, sem: 1 } };
    expect(parsePlanDoc(old).ok).toBe(false);
  });
});

describe("สถานะ ยังไม่ลง ของช่องที่เติมจากเว็บ", () => {
  const course = { code: "0123104", name: "UNIV THAI READING", credits: 3 };

  test("ไฟล์ที่มีสถานะ none ค้าง: เลือกวิชาใหม่แล้วติด", () => {
    const doc = emptyDoc("cs66-single-coop", 2568);
    doc.edits.status["free-1"] = { status: "none", term: "2569/S" };
    const next = setFill(doc, curriculum, "free-1", course);
    expect(next.edits.status["free-1"]).toBeUndefined();
    expect(nodeOf(next, "free-1").node.info!.current?.code).toBe("0123104");
  });

  test("ตั้งยังไม่ลง = เอาวิชาออกจากช่อง ไม่ค้างสถานะ", () => {
    let doc = setFill(emptyDoc("cs66-single-coop", 2568), curriculum, "free-1", course);
    doc = setStatus(doc, curriculum, "free-1", { status: "none", term: "2569/1" });
    expect(doc.edits.fills["free-1"]).toBeUndefined();
    expect(doc.edits.status["free-1"]).toBeUndefined();
  });
});
