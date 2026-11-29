import { describe, expect, test } from "bun:test";
import { currentAcademicYear, yearNow } from "./terms";

describe("ปีการศึกษาปัจจุบัน", () => {
  test("ตั้งแต่ มิ.ย. เป็นปีการศึกษาใหม่ ก่อนหน้านั้นยังเป็นปีก่อน", () => {
    expect(currentAcademicYear(new Date(2026, 10, 29))).toBe(2569); // 29 พ.ย. 2569 = เทอม 1 ปี 2569
    expect(currentAcademicYear(new Date(2027, 1, 10))).toBe(2569); // ก.พ. 2570 ยังเป็นเทอม 2 ของปี 2569
    expect(currentAcademicYear(new Date(2027, 5, 1))).toBe(2570);
  });
  test("รหัส 68 ตอน พ.ย. 2569 อยู่ปี 2", () => {
    expect(yearNow(2568, new Date(2026, 10, 29))).toBe(2);
    expect(yearNow(2569, new Date(2026, 10, 29))).toBe(1);
  });
});

describe("เปลี่ยนปีที่เข้า", () => {
  test("เลื่อน record, สถานะ และตอนเรียนตามปีที่เข้า หรือคงปีการศึกษาเดิม", async () => {
    const { changeEntryYear, emptyDoc, sectionKey } = await import("./doc");
    const doc = emptyDoc("cs66-single-coop", 2569);
    doc.base.enrollments = [{ term: "2569/1", code: "2301107", name: "Calc I", credits: 3, status: "passed", grade: "A", fillsSlot: "2301107" }];
    doc.edits.status = { "2301265": { status: "enrolled", term: "2570/1" } };
    doc.edits.sections = { [sectionKey("2570/1", "2301265")]: "2" };

    const moved = changeEntryYear(doc, 2568, true);
    expect(moved.base.entryYear).toBe(2568);
    expect(moved.base.enrollments[0].term).toBe("2568/1");
    expect(moved.edits.status["2301265"].term).toBe("2569/1");
    expect(moved.edits.sections).toEqual({ "2569/1|2301265": "2" });

    const kept = changeEntryYear(doc, 2568, false);
    expect(kept.base.entryYear).toBe(2568);
    expect(kept.base.enrollments[0].term).toBe("2569/1");
  });
});
