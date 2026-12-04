import type { Ref } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ClassTime, CourseSchedule, ExamTime, SectionInfo } from "@/lib/cugetreg";
import { DAY_SHORT, STATUS_LABEL } from "@/lib/plan/labels";
import type { ScheduleCourse } from "@/lib/plan/schedule";
import { cn } from "@/lib/utils";

// การ์ดวิชาในเทอม: เลือกตอนเรียน + ดูคาบ/ห้อง/อาจารย์/วันสอบ — แถบสีด้านซ้ายตรงกับแถบในตารางเรียน

const NO_SECTION = "none";

// ป้ายสถานะ: สีเดียวกับป้ายบนกล่องในผัง (กำลังเรียน = น้ำเงินทึบ, วางแผน = เส้นประ, ผ่าน = เขียว, ตก = แดง)
const BADGE: Record<ScheduleCourse["status"], string> = {
  enrolled: "bg-now text-on-status",
  planned: "border border-dashed border-now text-now",
  passed: "bg-pass text-on-status",
  failed: "border border-destructive text-destructive",
};

const classLine = (c: ClassTime) =>
  [
    c.day ? DAY_SHORT[c.day] : "ไม่ระบุวัน",
    c.start && c.end ? `${c.start}–${c.end}` : null,
    c.type,
    [c.building, c.room].filter(Boolean).join(" ") || null,
  ].filter(Boolean).join(" · ");

/** ตัวเลือกตอนเรียน: เวลาสั้นๆ ให้เทียบได้โดยไม่ต้องเปิดดูทีละตอน */
const sectionLabel = (s: SectionInfo) => {
  const times = s.classes
    .map((c) => (c.day && c.start ? `${DAY_SHORT[c.day]} ${c.start}` : null))
    .filter(Boolean)
    .join(", ");
  const full = s.closed || (s.seats && s.seats.current >= s.seats.max);
  return `ตอน ${s.sectionNo}${times ? ` · ${times}` : ""}${full ? " (เต็ม/ปิด)" : ""}`;
};

const examDate = (e: ExamTime) =>
  new Date(`${e.date}T00:00:00`).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short" }) +
  (e.start && e.end ? ` ${e.start}–${e.end}` : "");

export function CourseCard({
  course,
  schedule,
  section,
  auto,
  color,
  active,
  loading,
  onSection,
  ref,
}: {
  course: ScheduleCourse;
  /** undefined = ยังโหลดอยู่ · null = ไม่พบใน CuGetReg เทอมนี้ */
  schedule: CourseSchedule | null | undefined;
  section: SectionInfo | null;
  /** ใช้ตอนเดียวที่มีอัตโนมัติ ผู้ใช้ไม่ได้เลือกเอง */
  auto: boolean;
  color: string;
  /** เพิ่งกดแถบของวิชานี้ในตาราง */
  active: boolean;
  loading: boolean;
  onSection: (sectionNo: string | null) => void;
  ref?: Ref<HTMLElement>;
}) {
  // ลำดับตัวเลือกต้องมาจาก array — object เรียง key ที่เป็นตัวเลข ("1", "2") ไว้หน้า "none" เสมอ
  const options: [string, string][] = [
    [NO_SECTION, "ยังไม่เลือกตอนเรียน"],
    ...(schedule?.sections ?? []).map((s): [string, string] => [s.sectionNo, sectionLabel(s)]),
  ];
  const items = Object.fromEntries(options);
  const needsPick = !!schedule && schedule.sections.length > 1 && !section;

  return (
    <article
      ref={ref}
      tabIndex={-1}
      // สีวิชาผ่าน --tt: รหัสวิชาและกรอบตอน active ใช้สีเดียวกับแถบในตาราง จะได้จับคู่การ์ดกับแถบด้วยสายตา
      style={{ "--tt": color } as React.CSSProperties}
      className={cn(
        "grid content-start gap-3 rounded-2xl border bg-card p-4 outline-none",
        "scroll-my-6 focus-visible:ring-3 focus-visible:ring-ring/50",
        needsPick && "border-warn/50",
        active && "ring-2 ring-(--tt)",
      )}
    >

      <header className="grid gap-0.5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 leading-snug font-medium">
            <span className="font-chart font-semibold text-(--tt)">{course.code}</span> {course.name}
          </h3>
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-xs",
              BADGE[course.status],
            )}
          >
            {STATUS_LABEL[course.status]}
            {course.grade && ` · ${course.grade}`}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">{course.credits} หน่วยกิต</p>
      </header>

      {loading ? (
        <div className="grid gap-2" aria-busy="true">
          <Skeleton className="h-9" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : schedule === undefined ? null /* ยังโหลดอยู่แต่ไม่ถึง 200ms — ไม่ใช่ "ไม่พบ" */ : schedule === null ? (
        <p className="text-sm text-pretty text-muted-foreground">
          ไม่พบวิชานี้ใน CuGetReg เทอมนี้ (อาจไม่เปิดสอน หรือรหัสเปลี่ยน) จึงวางลงตารางไม่ได้
        </p>
      ) : (
        <>
          {schedule.sections.length > 1 ? (
            <Select
              items={items}
              value={section && !auto ? section.sectionNo : NO_SECTION}
              onValueChange={(v) => onSection(!v || v === NO_SECTION ? null : (v as string))}
            >
              <SelectTrigger className="w-full" aria-label={`ตอนเรียนของ ${course.code}`} aria-invalid={needsPick}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map(([value, label]) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-sm text-muted-foreground">มีตอนเดียว (ตอน {schedule.sections[0]?.sectionNo ?? "–"})</p>
          )}

          {section && (
            <div className="grid gap-1.5 text-sm">
              <ul className="grid gap-0.5">
                {section.classes.map((c, i) => (
                  <li key={i} className="tabular-nums">{classLine(c)}</li>
                ))}
              </ul>
              {(section.seats || section.classes.some((c) => c.teachers.length)) && (
                <p className="text-muted-foreground">
                  {section.seats && `ที่นั่ง ${section.seats.current}/${section.seats.max}`}
                  {section.seats && section.classes.some((c) => c.teachers.length) && " · "}
                  {[...new Set(section.classes.flatMap((c) => c.teachers))].join(", ")}
                </p>
              )}
              {section.note && <p className="text-muted-foreground">หมายเหตุ: {section.note}</p>}
            </div>
          )}

          {(schedule.midterm || schedule.final) && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-t pt-3 text-sm">
              {schedule.midterm && (
                <>
                  <dt className="text-muted-foreground">กลางภาค</dt>
                  <dd className="tabular-nums">{examDate(schedule.midterm)}</dd>
                </>
              )}
              {schedule.final && (
                <>
                  <dt className="text-muted-foreground">ปลายภาค</dt>
                  <dd className="tabular-nums">{examDate(schedule.final)}</dd>
                </>
              )}
            </dl>
          )}
        </>
      )}
    </article>
  );
}
