import { describe, expect, test } from "bun:test";
import type { ClassTime, CourseSchedule, SectionInfo } from "@/lib/cugetreg";
import { buildIcs, type IcsCourse } from "./ics";

const cls = (over: Partial<ClassTime>): ClassTime => ({
  type: "LECT", day: "MO", start: "10:00", end: "11:00", building: "MATH", room: "608", teachers: [], ...over,
});
const section = (classes: ClassTime[]): SectionInfo => ({ sectionNo: "5", closed: false, seats: null, note: null, classes });
const schedule = (over: Partial<CourseSchedule> = {}): CourseSchedule => ({
  courseNo: "2301265", abbrName: "DSA", credit: 4, condition: null, midterm: null, final: null, sections: [], ...over,
});
const course = (over: Partial<IcsCourse> = {}): IcsCourse => ({
  code: "2301265", name: "DSA", section: section([cls({})]), schedule: schedule(), ...over,
});
const NOW = new Date("2026-12-04T07:00:00Z");
// 2026-08-12 เป็นวันพุธ
const base = { term: "2569/1" as const, range: { start: "2026-08-12", end: "2026-11-27" }, exams: true, now: NOW };
/** คลี่บรรทัดที่พับแล้วกลับเป็นบรรทัดเดียว */
const unfold = (ics: string) => ics.replace(/\r\n /g, "");

describe("ไฟล์ปฏิทิน .ics", () => {
  test("คาบเรียนเริ่มที่วันแรกของสัปดาห์ที่ตรงกับวันเรียน และซ้ำทุกสัปดาห์ถึงสิ้นวันสุดท้ายตามเวลาไทย", () => {
    const { ics, classes } = buildIcs({ ...base, courses: [course({})] });
    expect(classes).toBe(1);
    expect(ics).toContain("DTSTART;TZID=Asia/Bangkok:20260817T100000"); // จันทร์แรกหลังพุธ 12 ส.ค.
    expect(ics).toContain("DTEND;TZID=Asia/Bangkok:20260817T110000");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;UNTIL=20261127T165959Z");
    expect(ics).toContain("LOCATION:MATH 608");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  test("วันเปิดเทอมตรงกับวันเรียนพอดี ใช้วันนั้นเลย", () => {
    const { ics } = buildIcs({ ...base, courses: [course({ section: section([cls({ day: "WE" })]) })] });
    expect(ics).toContain("DTSTART;TZID=Asia/Bangkok:20260812T100000");
  });

  test("วิชาที่ยังไม่เลือกตอน และคาบที่ไม่มีวัน/เวลา ไม่อยู่ในปฏิทิน", () => {
    const { classes } = buildIcs({
      ...base,
      exams: false,
      courses: [course({ section: null }), course({ code: "0299006", section: section([cls({ day: null, start: null, end: null })]) })],
    });
    expect(classes).toBe(0);
  });

  test("วันสอบมีเวลา = event ตามเวลา · ไม่มีเวลา = ทั้งวัน · ปิด exams แล้วไม่มีวันสอบ", () => {
    const sch = schedule({
      midterm: { date: "2026-09-21", start: "08:30", end: "11:30" },
      final: { date: "2026-11-30", start: null, end: null },
    });
    const on = buildIcs({ ...base, courses: [course({ schedule: sch })] });
    expect(on.exams).toBe(2);
    expect(on.ics).toContain("DTSTART;TZID=Asia/Bangkok:20260921T083000");
    expect(on.ics).toContain("DTSTART;VALUE=DATE:20261130");
    expect(on.ics).toContain("DTEND;VALUE=DATE:20261201");
    expect(unfold(on.ics)).toContain("SUMMARY:สอบกลางภาค DSA");
    expect(buildIcs({ ...base, exams: false, courses: [course({ schedule: sch })] }).exams).toBe(0);
  });

  test("escape อักขระพิเศษ และพับบรรทัดไม่เกิน 75 byte โดยไม่ตัดกลางตัวอักษรไทย", () => {
    const name = "วิชาที่ชื่อยาวมาก, มีจุลภาค; และอัฒภาค ".repeat(3);
    const { ics } = buildIcs({ ...base, courses: [course({ name })] });
    const enc = new TextEncoder();
    for (const line of ics.split("\r\n")) expect(enc.encode(line).length).toBeLessThanOrEqual(75);
    expect(unfold(ics)).toContain("วิชาที่ชื่อยาวมาก\\, มีจุลภาค\\; และอัฒภาค");
    expect(ics).not.toContain("�");
  });

  test("ไม่มีช่วงวันเรียน = เฉพาะวันสอบ และ UID เดียวกับไฟล์ตารางเรียน", () => {
    const courses = [course({ schedule: schedule({ midterm: { date: "2026-09-21", start: "08:30", end: "11:30" } }) })];
    const only = buildIcs({ ...base, range: null, courses });
    expect([only.classes, only.exams]).toEqual([0, 1]);
    expect(unfold(only.ics)).toContain("X-WR-CALNAME:ตารางสอบ 2569/1");
    const uid = "UID:2569-1-2301265-midterm@owlplan";
    expect(only.ics).toContain(uid);
    expect(buildIcs({ ...base, courses }).ics).toContain(uid);
  });

  test("วันสุดท้ายก่อนวันเปิดเทอม = ผิด", () => {
    expect(() => buildIcs({ ...base, range: { start: "2026-11-27", end: "2026-08-12" }, courses: [] })).toThrow();
  });
});
