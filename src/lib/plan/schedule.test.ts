import { describe, expect, test } from "bun:test";
import type { ClassTime, CourseSchedule, SectionInfo } from "@/lib/cugetreg";
import type { Student } from "@/types/plan";
import { emptyDoc, parsePlanDoc, setSection } from "./doc";
import {
  buildExamGroups,
  buildTimetable,
  defaultScheduleTerm,
  examClashes,
  resolveSection,
  activeTerms,
  scheduleCourses,
  scheduleTerms,
  termCourses,
} from "./schedule";

const cls = (day: ClassTime["day"], start: string | null, end: string | null, type = "LECT"): ClassTime => ({
  type, day, start, end, building: null, room: null, teachers: [],
});
const sec = (no: string, ...classes: ClassTime[]): SectionInfo => ({
  sectionNo: no, closed: false, seats: null, note: null, classes,
});
const course = (code: string, sections: SectionInfo[], exams: Partial<CourseSchedule> = {}): CourseSchedule => ({
  courseNo: code, abbrName: code, credit: 3, condition: null, midterm: null, final: null, sections, ...exams,
});

describe("buildTimetable", () => {
  test("คาบที่เวลาซ้อนกันได้คนละแถวย่อยและถูกนับว่าชน", () => {
    const t = buildTimetable([
      { code: "A", section: sec("1", cls("MO", "09:00", "12:00")) },
      { code: "B", section: sec("1", cls("MO", "11:00", "13:00")) },
      { code: "C", section: sec("1", cls("MO", "13:00", "15:00")) },
    ]);
    const mo = t.rows.find((r) => r.day === "MO")!;
    expect(mo.lanes).toBe(2);
    expect(mo.blocks.map((b) => [b.code, b.lane])).toEqual([["A", 0], ["B", 1], ["C", 0]]);
    expect(t.clashes).toEqual([["A", "B"]]);
    // ต่อกันพอดี (จบ 13:00 เริ่ม 13:00) ไม่ถือว่าชน
    expect(mo.blocks.find((b) => b.code === "C")!.clashWith).toEqual([]);
  });

  test("LECT กับ LAB ของวิชาเดียวกันที่ซ้อนกันไม่นับว่าชน", () => {
    const t = buildTimetable([
      { code: "A", section: sec("1", cls("TU", "09:00", "11:00"), cls("TU", "10:00", "12:00", "LAB")) },
    ]);
    expect(t.clashes).toEqual([]);
  });

  test("คาบไม่มีวัน/เวลาแยกไว้ ส่วนเสาร์อาทิตย์โผล่เมื่อมีคาบ และช่วงเวลาขยายตามคาบ", () => {
    const t = buildTimetable([
      { code: "A", section: sec("1", cls(null, null, null), cls("SA", "07:30", "18:15")) },
      { code: "B", section: null },
    ]);
    expect(t.unplaced.map((u) => u.code)).toEqual(["A"]);
    expect(t.rows.map((r) => r.day)).toEqual(["MO", "TU", "WE", "TH", "FR", "SA"]);
    expect([t.from, t.to]).toEqual([7 * 60, 19 * 60]);
  });
});

describe("resolveSection", () => {
  const s = course("A", [sec("1"), sec("2")]);
  test("ใช้ตอนที่เลือกไว้ถ้ายังมีอยู่", () => {
    expect(resolveSection(s, "2").section?.sectionNo).toBe("2");
  });
  test("ตอนที่เลือกไว้หายไปแล้ว = ยังไม่เลือก", () => {
    expect(resolveSection(s, "9")).toEqual({ section: null, auto: false });
  });
  test("วิชามีตอนเดียวใช้ตอนนั้นเลย", () => {
    expect(resolveSection(course("B", [sec("1")]), undefined)).toMatchObject({ auto: true });
  });
});

describe("examClashes", () => {
  test("วันเดียวกันเวลาซ้อน = ชน · วันเดียวกันคนละช่วง = ไม่ชน · ไม่ระบุเวลา = อาจชน", () => {
    const morning = { date: "2026-03-02", start: "08:30", end: "11:30" };
    const afternoon = { date: "2026-03-02", start: "13:00", end: "16:00" };
    const untimed = { date: "2026-05-01", start: null, end: null };
    const r = examClashes([
      course("A", [], { midterm: morning, final: untimed }),
      course("B", [], { midterm: { ...morning, start: "09:00" }, final: untimed }),
      course("C", [], { midterm: afternoon }),
    ]);
    expect(r).toEqual([
      { kind: "midterm", date: "2026-03-02", codes: ["A", "B"], certain: true },
      { kind: "final", date: "2026-05-01", codes: ["A", "B"], certain: false },
    ]);
  });
});

describe("ตารางสอบ", () => {
  test("เรียงตามวันเวลา บอกวิชาที่ชน และแยกวิชาที่ไม่มีวันสอบ", () => {
    const { groups: [mid, fin] } = buildExamGroups([
      course("A", [], { midterm: { date: "2026-03-03", start: "08:30", end: "11:30" } }),
      course("C", [], { midterm: { date: "2026-03-02", start: "11:00", end: "18:30" } }),
      course("B", [], { midterm: { date: "2026-03-02", start: "08:30", end: "11:30" } }),
      course("E", [], { final: { date: "2026-05-01", start: null, end: null } }),
      course("F", [], { final: { date: "2026-05-01", start: "09:00", end: "12:00" } }),
    ]);
    expect(mid.items.map((i) => [i.code, i.clashes])).toEqual([
      ["B", [{ code: "C", certain: true }]],
      ["C", [{ code: "B", certain: true }]],
      ["A", []],
    ]);
    expect(mid.missing).toEqual(["E", "F"]);
    expect(fin.items.map((i) => [i.code, i.clashes])).toEqual([
      ["F", [{ code: "E", certain: false }]],
      ["E", [{ code: "F", certain: false }]],
    ]);
  });
});

describe("วิชาของเทอม", () => {
  const student: Student = {
    entryYear: 2568,
    curriculumId: "cs66-single-coop",
    slotMoves: [],
    enrollments: [
      { term: "2568/1", code: "2301107", name: "Calc I", credits: 3, status: "passed", grade: "A" },
      { term: "2569/1", code: "2301265", name: "DSA", credits: 4, status: "enrolled" },
      { term: "2569/1", code: "2301265", name: "DSA", credits: 4, status: "planned" },
      { term: "2569/1", code: "2301274", name: "Comp Sys", credits: 3, status: "withdrawn", grade: "W" },
      { term: "2569/2", code: "2301375", name: "Database", credits: 3, status: "planned" },
    ],
  };
  test("termCourses นับเฉพาะกำลังเรียน/วางแผน และรหัสซ้ำนับครั้งเดียว", () => {
    expect(activeTerms(student)).toEqual(["2569/1", "2569/2"]);
    expect(termCourses(student, "2569/1").map((c) => c.code)).toEqual(["2301265"]);
  });
  test("ตารางเรียนเก็บวิชาที่ได้เกรดแล้ว (ผ่าน/ตก) แต่ไม่เอาวิชาที่ถอน", () => {
    expect(scheduleTerms(student)).toEqual(["2568/1", "2569/1", "2569/2"]);
    expect(scheduleCourses(student, "2568/1")).toEqual([
      { code: "2301107", name: "Calc I", credits: 3, status: "passed", grade: "A" },
    ]);
    expect(scheduleCourses(student, "2569/1").map((c) => c.code)).toEqual(["2301265"]); // Comp Sys ถอนแล้ว
  });
  test("เทอมเริ่มต้นคือเทอมที่กำลังเรียน", () => {
    expect(defaultScheduleTerm(student)).toBe("2569/1");
  });
});

describe("ตอนเรียนใน PlanDoc", () => {
  test("ตั้ง/ล้างได้ และผ่านการตรวจไฟล์นำเข้า", () => {
    let doc = emptyDoc("cs66-single-coop", 2568);
    doc = setSection(doc, "2569/1", "2301265", "2");
    expect(doc.edits.sections).toEqual({ "2569/1|2301265": "2" });
    const parsed = parsePlanDoc(JSON.parse(JSON.stringify(doc)));
    expect(parsed.ok && parsed.doc.edits.sections).toEqual({ "2569/1|2301265": "2" });
    doc = setSection(doc, "2569/1", "2301265", null);
    expect(doc.edits.sections).toEqual({});
  });
  test("ไฟล์เก่าที่ไม่มี sections ยังนำเข้าได้ · key ผิดรูปแบบถูกปฏิเสธ", () => {
    const doc = emptyDoc("cs66-single-coop", 2568);
    const old = { ...doc, edits: { fills: {}, status: {} } };
    expect(parsePlanDoc(old).ok).toBe(true);
    const bad = { ...doc, edits: { ...doc.edits, sections: { "2301265": "1" } } };
    expect(parsePlanDoc(bad).ok).toBe(false);
  });
});
