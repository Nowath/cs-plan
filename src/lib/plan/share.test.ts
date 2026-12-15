import { describe, expect, test } from "bun:test";
import { TEMPLATES } from "@/data";
import { emptyDoc, setStatus } from "./doc";
import { planShareUrl, readSharedPlan, SHARE_PATH } from "./share";

const cur = TEMPLATES[0].curriculum;
const slot = cur.slots.find((s) => s.code)!.id;

describe("แชร์แผนผ่านลิงก์", () => {
  test("เข้ารหัสแล้วอ่านกลับได้แผนเดิม", async () => {
    const doc = setStatus(emptyDoc(cur.id, 2567), cur, slot, { status: "passed", grade: "B+", term: "2567/1" });
    const url = await planShareUrl(doc, "https://example.com");
    expect(url.startsWith(`https://example.com${SHARE_PATH}#p1=`)).toBe(true);
    const res = await readSharedPlan(new URL(url).hash);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.doc.edits.status[slot]).toEqual(doc.edits.status[slot]);
  });

  test("ลิงก์ที่ไม่มีแผน", async () => {
    expect((await readSharedPlan("")).ok).toBe(false);
    expect((await readSharedPlan("#other=1")).ok).toBe(false);
  });

  test("ลิงก์ที่ถูกตัดหรือแก้ อ่านไม่ได้แต่ไม่พัง", async () => {
    const url = await planShareUrl(emptyDoc(cur.id, 2567), "https://example.com");
    const hash = new URL(url).hash;
    expect((await readSharedPlan(hash.slice(0, -6))).ok).toBe(false);
    expect((await readSharedPlan("#p1=!!!not-base64")).ok).toBe(false);
  });

  test("ข้อมูลที่คลายได้แต่ไม่ใช่แผน ถูก parsePlanDoc ปัด", async () => {
    const fake = { ...emptyDoc(cur.id, 2567), base: { entryYear: 1, curriculumId: "x", enrollments: [], slotMoves: [] } };
    const res = await readSharedPlan(new URL(await planShareUrl(fake, "https://e.com")).hash);
    expect(res.ok).toBe(false);
  });
});
