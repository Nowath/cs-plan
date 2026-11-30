import type { AcademicTerm, Curriculum, PlanDoc } from "@/types/plan";
import type { SlotInfo } from "./build";
import { setStatus } from "./doc";

// ตั้งสถานะทั้งคอลัมน์ (ทั้งเทอม) ในผังทีเดียว — กดหัวคอลัมน์แทนการแตะกล่องทีละกล่อง
// ทำทีละกล่องผ่าน setStatus() ตัวเดียวกับแผงแก้กล่อง กติกาการแทน record จึงเหมือนกันทุกอย่าง

/** "none" = ล้างกำลังเรียน/วางแผน · "all" = ล้างทุกสถานะของเทอมนี้รวมเกรด (วิชาที่เติมช่องว่างไว้ยังอยู่) */
export type TermTarget = "enrolled" | "planned" | "none" | "all";

export type TermStatusPlan = {
  /** กล่องที่จะเปลี่ยน */
  change: SlotInfo[];
  /** ผ่านแล้ว (มีเกรด) — ไม่ทับ เพราะการตั้งทั้งเทอมไม่ควรลบเกรดจริงทิ้งโดยไม่ตั้งใจ · "all" ไม่มีกลุ่มนี้ (ล้างเกรดด้วย) */
  graded: SlotInfo[];
  /** ช่องว่างที่ยังไม่เติมวิชา — ตั้งสถานะไม่ได้ (ไม่รู้ว่าลงวิชาอะไร) */
  empty: SlotInfo[];
};

/**
 * แยกกล่องในคอลัมน์ว่าจะเปลี่ยนอะไรบ้าง
 * ตก/ถอนตั้งเป็นกำลังเรียน/วางแผนได้ (= ลงใหม่) ประวัติตก/ถอนยังอยู่ตามกติกาของ applyEdits
 * "none" ล้างเฉพาะสถานะกำลังเรียน/วางแผนไว้ในเทอมนี้ ไม่แตะประวัติ และวิชาที่เติมช่องว่างไว้ยังอยู่ในช่อง
 */
export function planTermStatus(slots: SlotInfo[], term: AcademicTerm, target: TermTarget): TermStatusPlan {
  const plan: TermStatusPlan = { change: [], graded: [], empty: [] };
  for (const s of slots) {
    const cur = s.current;
    // ช่องที่ล้างสถานะไว้แต่ยังมีวิชา (held) ตั้งสถานะได้ตามปกติ
    if (!s.code && !cur && !s.held) plan.empty.push(s);
    else if (target === "all") {
      // ล้างหมดทั้งเทอม (ผู้ใช้สั่ง): ทุก record ของเทอมนี้ รวมผ่านแล้ว/ตก/ถอน — หน้าต่างยืนยันต้องเตือนว่าเกรดหาย
      if (cur && cur.term === term) plan.change.push(s);
    } else if (cur?.status === "passed") plan.graded.push(s);
    else if (target === "none") {
      if ((cur?.status === "enrolled" || cur?.status === "planned") && cur.term === term) plan.change.push(s);
    } else if (cur?.status !== target || cur.term !== term) plan.change.push(s);
  }
  return plan;
}

export function applyTermStatus(
  doc: PlanDoc,
  curriculum: Curriculum,
  slots: SlotInfo[],
  term: AcademicTerm,
  target: TermTarget,
): { doc: PlanDoc; changed: number } {
  const { change } = planTermStatus(slots, term, target);
  let next = doc;
  const status = target === "all" ? "none" : target;
  for (const s of change) next = setStatus(next, curriculum, s.slotId, { status, term });
  return { doc: next, changed: change.length };
}
