"use client";

import { useState } from "react";
import { ClockIcon, TriangleAlertIcon } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ExamTime } from "@/lib/cugetreg";
import { EXAM_LABEL, EXAM_SHORT } from "@/lib/plan/labels";
import { toMinutes, type ExamGroup, type ExamItem, type ExamKind } from "@/lib/plan/schedule";
import { cn } from "@/lib/utils";

// ตารางสอบเป็นการ์ดสีต่อวิชา (ผู้ใช้ไม่เอาแบบตาราง) เรียงตามวันสอบ สีเดียวกับวิชาในตารางเรียน
// จอกว้างเห็นกลางภาคกับปลายภาคพร้อมกัน · มือถือเป็นแท็บสลับ · รูป PNG อยู่ที่ exam-image.tsx หน้าตาเดียวกัน

export type ExamCourse = {
  name: string;
  credits: number;
  /** null = ยังไม่ได้เลือกตอนเรียน */
  section: string | null;
  teachers: string[];
  /** ตัวแปร CSS เช่น "var(--tt-3)" */
  color: string;
};

// ---------- ข้อความบนการ์ด (ใช้ร่วมกับรูป PNG) ----------

const part = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("th-TH", opts);

export const examDateParts = (iso: string) => ({
  day: part(iso, { day: "numeric" }),
  month: part(iso, { month: "short", year: "2-digit" }),
  weekday: part(iso, { weekday: "long" }),
});

export function examTimeText(e: ExamTime): string {
  if (!e.start || !e.end) return "ไม่ระบุเวลา";
  const min = toMinutes(e.end) - toMinutes(e.start);
  const length = [min >= 60 && `${Math.floor(min / 60)} ชม.`, min % 60 && `${min % 60} นาที`].filter(Boolean).join(" ");
  return `${e.start}–${e.end}${min > 0 ? ` (${length})` : ""}`;
}

export const examMetaText = (code: string, c: ExamCourse) =>
  [code, `${c.credits} หน่วยกิต`, c.section && `ตอน ${c.section}`].filter(Boolean).join(" · ");

export function examClashText(item: ExamItem, courseOf: (code: string) => ExamCourse): string | null {
  const names = (certain: boolean) =>
    item.clashes.filter((c) => c.certain === certain).map((c) => courseOf(c.code).name).join(", ");
  const sure = names(true);
  const maybe = names(false);
  return [sure && `ชนกับ ${sure}`, maybe && `อาจชนกับ ${maybe}`].filter(Boolean).join(" · ") || null;
}

// ---------- หน้าจอ ----------

export function ExamCards({
  groups,
  courseOf,
}: {
  groups: ExamGroup[];
  courseOf: (code: string) => ExamCourse;
}) {
  const [tab, setTab] = useState<ExamKind>("midterm");

  return (
    <div className="grid gap-4">
      <ToggleGroup
        variant="outline"
        spacing={0}
        aria-label="เลือกช่วงสอบ"
        className="w-full md:hidden"
        value={[tab]}
        // กดแท็บที่เลือกอยู่ซ้ำจะได้ค่าว่าง ต้องมีแท็บหนึ่งเสมอ
        onValueChange={(v) => v[0] && setTab(v[0] as ExamKind)}
      >
        {groups.map((g) => (
          <ToggleGroupItem key={g.kind} value={g.kind} className="h-11 flex-1">
            {EXAM_SHORT[g.kind]} ({g.items.length})
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {/* lg มีแผงข้อมูลแผนกินที่ด้านซ้าย พื้นที่หลักแคบกว่า md จึงกลับไปเรียงลง */}
      <div className="grid items-start gap-6 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {groups.map((g) => (
          <section
            key={g.kind}
            aria-label={EXAM_LABEL[g.kind]}
            className={cn("min-w-0 content-start gap-3 md:grid", g.kind === tab ? "grid" : "hidden")}
          >
            <h3 className="hidden font-heading text-lg font-medium md:block">{EXAM_LABEL[g.kind]}</h3>
            {g.items.length > 0 ? (
              <ul className="grid gap-3">
                {g.items.map((item) => (
                  <ExamCard key={item.code} item={item} course={courseOf(item.code)} clash={examClashText(item, courseOf)} />
                ))}
              </ul>
            ) : (
              <p className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
                ยังไม่มีวัน{EXAM_LABEL[g.kind]}ใน CuGetReg
              </p>
            )}
            {g.items.length > 0 && g.missing.length > 0 && (
              <p className="text-sm text-pretty text-muted-foreground">
                ไม่มีวันสอบใน CuGetReg: {g.missing.map((c) => `${c} ${courseOf(c).name}`).join(", ")}
              </p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

function ExamCard({ item, course, clash }: { item: ExamItem; course: ExamCourse; clash: string | null }) {
  const date = examDateParts(item.exam.date);
  const certain = item.clashes.some((c) => c.certain);
  return (
    <li
      style={{ "--tt": course.color } as React.CSSProperties}
      className={cn(
        "tt-card grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-4 rounded-2xl p-4",
        clash && "outline-2 -outline-offset-2 outline-destructive",
        clash && !certain && "outline-dashed",
      )}
    >
      <div className="grid justify-items-center text-center">
        <span className="text-sm">{date.weekday.replace(/^วัน/, "")}</span>
        <span className="font-heading text-3xl leading-tight font-medium tabular-nums">{date.day}</span>
        <span className="text-sm">{date.month}</span>
      </div>
      <div className="grid min-w-0 gap-1">
        <h4 className="leading-snug font-semibold">{course.name}</h4>
        <p className="text-sm tabular-nums">{examMetaText(item.code, course)}</p>
        <p className="flex items-center gap-1.5 text-sm font-medium tabular-nums">
          <ClockIcon className="size-4 shrink-0" aria-hidden />
          {examTimeText(item.exam)}
        </p>
        {course.teachers.length > 0 && <p className="text-sm text-pretty">ผู้สอน {course.teachers.join(", ")}</p>}
        {clash && (
          <p className="flex gap-1.5 text-sm font-medium text-destructive">
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            {clash}
          </p>
        )}
      </div>
    </li>
  );
}
