import type { Curriculum, Slot } from "@/types/plan";

// แบ่งช่องเลือกเสรีเป็นหลายวิชา (3 หน่วยกิต → 2+1 หรือ 1+1+1)
// หลักสูตรเป็นของทั้งรุ่นแก้ไม่ได้ จึงแตกช่องตอนประกอบหลักสูตรของผู้ใช้แต่ละคน ส่วนอื่นของเว็บเห็นเป็นช่องธรรมดา

/** Gen Ed/วิชาเลือกเอกไม่ให้แบ่ง: หน่วยกิตต่อวิชาของหมวดนั้นมีกติกาของมันเอง มีแค่เสรีที่ลงวิชาอะไรก็ได้ */
export const isSplittable = (slot: Slot) => slot.category === "free" && !slot.code;

/** ส่วนแรกใช้ id เดิมของช่อง วิชา/เกรดที่เติมไว้ก่อนแบ่งจึงอยู่ต่อได้ */
export const partId = (rootId: string, index: number) => (index === 0 ? rootId : `${rootId}.${index + 1}`);

const sum = (parts: number[]) => parts.reduce((a, b) => a + b, 0);

export const validParts = (parts: unknown): parts is number[] =>
  Array.isArray(parts) && parts.length >= 2 && parts.length <= 6 &&
  parts.every((p) => Number.isInteger(p) && p >= 1 && p <= 6);

/** หลักสูตรหลังแบ่งช่อง · การแบ่งที่ผลรวมไม่ตรงหน่วยกิตของช่องถูกข้าม (ไฟล์แก้มือ) */
export function withSplits(curriculum: Curriculum, splits: Record<string, number[]> | undefined): Curriculum {
  if (!splits || !Object.keys(splits).length) return curriculum;
  return {
    ...curriculum,
    slots: curriculum.slots.flatMap((slot) => {
      const parts = Object.hasOwn(splits, slot.id) ? splits[slot.id] : undefined;
      if (!parts || !isSplittable(slot) || !validParts(parts) || sum(parts) !== slot.credits) return [slot];
      return parts.map((credits, i) => ({
        ...slot,
        id: partId(slot.id, i),
        name: `${slot.name}-${i + 1}`,
        credits,
        split: { rootId: slot.id, parts },
      }));
    }),
  };
}

/** วิธีแบ่งทั้งหมดที่ได้อย่างน้อย 2 วิชา เรียงจากแบ่งน้อยไปมาก: 3 → [2,1], [1,1,1] */
export function splitOptions(total: number): number[][] {
  const walk = (rest: number, max: number): number[][] =>
    rest === 0
      ? [[]]
      : Array.from({ length: Math.min(rest, max) }, (_, i) => Math.min(rest, max) - i).flatMap((n) =>
          walk(rest - n, n).map((tail) => [n, ...tail]),
        );
  return walk(total, total).filter(validParts).sort((a, b) => a.length - b.length);
}

/** ย้ายส่วนที่หน่วยกิตตรงกับวิชาที่อยู่ในช่องแล้วมาไว้ส่วนแรก (ส่วนแรกรับวิชาเดิมต่อ) */
export function partsFor(parts: number[], credits: number | undefined): number[] {
  const at = credits === undefined ? -1 : parts.indexOf(credits);
  return at <= 0 ? parts : [parts[at], ...parts.filter((_, i) => i !== at)];
}
