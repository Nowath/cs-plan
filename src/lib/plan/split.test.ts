import { describe, expect, test } from "bun:test";
import { curriculumFor, TEMPLATES } from "@/data";
import type { PlanDoc } from "@/types/plan";
import { applyEdits, buildChart, yearProgress } from "./build";
import { emptyDoc, parsePlanDoc, setFill, setMove, setSplit, setStatus, switchTemplate } from "./doc";
import { splitOptions, withSplits } from "./split";

const ID = "cs66-single-coop";
const cur = (doc: PlanDoc) => withSplits(curriculumFor(doc.base.curriculumId), doc.edits.splits);
const split = (doc: PlanDoc, parts: number[] | null) => setSplit(doc, cur(doc), "free-1", parts);
const course = (code: string, credits: number) => ({ code, name: `C${code}`, credits });
const chart = (doc: PlanDoc) =>
  buildChart(cur(doc), applyEdits(doc.base, doc.edits, cur(doc)), { edits: doc.edits, base: doc.base });

describe("แบ่งช่องเสรี", () => {
  test("ตัวเลือกการแบ่ง 3 หน่วยกิต", () => {
    expect(splitOptions(3)).toEqual([[2, 1], [1, 1, 1]]);
  });

  test("หน่วยกิตรวมเท่าเดิม และกล่องอื่นไม่ขยับ ไม่ทับกัน ทุกแผน", () => {
    for (const t of TEMPLATES) {
      const before = emptyDoc(t.curriculum.id, 2568);
      const after = split(before, [1, 1, 1]);
      const required = (d: PlanDoc) => yearProgress(cur(d), d.base).map((y) => y.required);
      expect(required(after)).toEqual(required(before));
      const nodes = chart(after).nodes;
      for (const n of chart(before).nodes) {
        expect(nodes.find((x) => x.id === n.id)).toMatchObject({ x: n.x, y: n.y });
      }
      expect(new Set(nodes.map((n) => `${n.x}:${n.y}`)).size).toBe(nodes.length);
    }
  });

  test("วิชาเดิมอยู่ต่อในส่วนที่หน่วยกิตตรงกัน แล้วเติมส่วนที่เหลือได้", () => {
    let doc = setFill(emptyDoc(ID, 2568), curriculumFor(ID), "free-1", course("0000001", 1));
    doc = split(doc, [2, 1]);
    expect(doc.edits.splits).toEqual({ "free-1": [1, 2] });
    doc = setFill(doc, cur(doc), "free-1.2", course("0000002", 2));
    doc = setStatus(doc, cur(doc), "free-1.2", { status: "passed", grade: "A", term: "2569/1" });
    const s = applyEdits(doc.base, doc.edits, cur(doc));
    expect(s.enrollments.map((e) => [e.fillsSlot, e.credits])).toEqual([["free-1", 1], ["free-1.2", 2]]);
  });

  test("ส่วนใหม่เริ่มที่เทอมของช่องที่ย้ายไปแล้ว", () => {
    const doc = split(setMove(emptyDoc(ID, 2568), curriculumFor(ID), "free-1", { year: 4, sem: 2 }), [2, 1]);
    expect(doc.edits.moves?.["free-1.2"]).toEqual({ year: 4, sem: 2 });
  });

  test("รวมกลับไม่ได้ถ้าส่วนที่จะหายยังมีวิชา ล้างแล้วรวมได้", () => {
    let doc = split(emptyDoc(ID, 2568), [2, 1]);
    doc = setFill(doc, cur(doc), "free-1.2", course("0000002", 1));
    expect(() => split(doc, null)).toThrow("0000002");
    doc = split(setFill(doc, cur(doc), "free-1.2", null), null);
    expect(doc.edits.splits).toEqual({});
    expect(cur(doc).slots.length).toBe(curriculumFor(ID).slots.length);
  });

  test("ส่งออก/นำเข้าและเปลี่ยนแผนแล้วยังอยู่ · ผลรวมผิดหรือรูปแบบผิดถูกปฏิเสธ", () => {
    let doc = split(emptyDoc(ID, 2568), [2, 1]);
    doc = setFill(doc, cur(doc), "free-1.2", course("0000002", 1));
    const r = parsePlanDoc(JSON.parse(JSON.stringify(doc)));
    expect(r.ok && r.doc.edits.splits).toEqual({ "free-1": [2, 1] });
    const other = TEMPLATES.find((t) => t.curriculum.id !== ID)!.curriculum;
    const moved = switchTemplate(doc, other);
    expect(moved.dropped).toBe(0);
    expect(moved.doc.edits.fills["free-1.2"]?.code).toBe("0000002");
    expect(() => split(doc, [2, 2])).toThrow();
    expect(parsePlanDoc({ ...doc, edits: { ...doc.edits, splits: { "free-1": [3, 0] } } }).ok).toBe(false);
  });
});

describe("แบ่งเองตามวิชาที่เลือก", () => {
  const fill = (doc: PlanDoc, id: string, credits: number | null, code = `000000${id.at(-1)}`) =>
    setFill(doc, cur(doc), id, credits === null ? null : course(code, credits));
  const parts = (doc: PlanDoc) => doc.edits.splits?.["free-1"];
  const empty = () => emptyDoc(ID, 2568);

  test("เติมทีละ 1 หน่วยกิต: 3 → 1+2 → 1+1+1 และกล่องที่เหลือบอกหน่วยกิต", () => {
    let doc = fill(empty(), "free-1", 1);
    expect(parts(doc)).toEqual([1, 2]);
    const left = chart(doc).nodes.find((n) => n.id === "free-1.2")!;
    expect(left.line2).toBe("เหลือ 2 หน่วยกิต");
    expect(left.info!.split).toMatchObject({ empty: false, room: 2 });
    doc = fill(doc, "free-1.2", 1);
    expect(parts(doc)).toEqual([1, 1, 1]);
    doc = fill(doc, "free-1.3", 1);
    expect(parts(doc)).toEqual([1, 1, 1]);
  });

  test("วิชาพอดีช่องไม่แบ่ง และคงโครงที่วางไว้ล่วงหน้า", () => {
    expect(parts(fill(empty(), "free-1", 3))).toBeUndefined();
    expect(parts(fill(split(empty(), [1, 1, 1]), "free-1.2", 1))).toEqual([1, 1, 1]);
  });

  test("วิชาใหญ่กว่ากล่องดึงจากกล่องว่าง · ไม่พอก็ลงได้แต่ผลรวมคงเดิม", () => {
    const all = fill(split(empty(), [2, 1]), "free-1.2", 3);
    expect(parts(all)).toBeUndefined();
    expect(all.edits.fills).toEqual({ "free-1": course("0000002", 3) });
    const over = fill(fill(empty(), "free-1", 2), "free-1.2", 3);
    expect(parts(over)).toEqual([2, 1]);
  });

  test("ล้างวิชาแล้วรวมกลับ กล่องหลังเลื่อน id พร้อมเกรดของมัน", () => {
    let doc = fill(fill(fill(empty(), "free-1", 1), "free-1.2", 1), "free-1.3", 1);
    doc = setStatus(doc, cur(doc), "free-1.3", { status: "passed", grade: "A", term: "2570/1" });
    doc = fill(doc, "free-1", null);
    expect(parts(doc)).toEqual([1, 1, 1]);
    doc = fill(doc, "free-1.2", null);
    expect(parts(doc)).toEqual([2, 1]);
    expect(doc.edits.fills["free-1.2"]?.code).toBe("0000003");
    expect(doc.edits.status).toEqual({ "free-1.2": { status: "passed", grade: "A", term: "2570/1" } });
    doc = fill(doc, "free-1.2", null);
    expect(parts(doc)).toBeUndefined();
    expect([doc.edits.fills, doc.edits.status]).toEqual([{}, {}]);
  });

  test("กล่องที่เหลืออยู่เทอมเดียวกับช่องที่ย้ายไปแล้ว", () => {
    const doc = fill(setMove(empty(), curriculumFor(ID), "free-1", { year: 4, sem: 2 }), "free-1", 2);
    expect(doc.edits.moves?.["free-1.2"]).toEqual({ year: 4, sem: 2 });
  });
});
