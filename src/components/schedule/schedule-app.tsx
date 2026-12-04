"use client";

import { useMemo, useRef, useState } from "react";
import { DownloadIcon, InfoIcon, RotateCwIcon, TriangleAlertIcon } from "lucide-react";
import { NoActiveTerms, TermSelect } from "@/components/planner/term-select";
import { PlanShell, type PlanContext } from "@/components/shell/plan-shell";
import { Button } from "@/components/ui/button";
import { useDelayedFlag } from "@/hooks/use-delayed-flag";
import { useSchedules } from "@/hooks/use-schedules";
import { exportChartPng } from "@/lib/export-png";
import { sectionKey, setSection } from "@/lib/plan/doc";
import {
  buildTimetable,
  defaultScheduleTerm,
  examClashes,
  resolveSection,
  scheduleTerms,
  scheduleCourses,
} from "@/lib/plan/schedule";
import { savePlan } from "@/lib/plan/store";
import { termLabelTh, toPlan } from "@/lib/plan/terms";
import type { AcademicTerm } from "@/types/plan";
import { CourseCard } from "./course-card";
import { DownloadDialog } from "./download-dialog";
import { Timetable, TimetableSkeleton } from "./timetable";
import { TimetableImage } from "./timetable-image";

// หน้าตารางเรียน (/schedule): วิชาที่กำลังเรียน/วางแผนไว้ในเทอมหนึ่ง → เลือกตอนเรียน → ตารางรายสัปดาห์ + ตรวจเวลาเรียน/สอบชน
// เวลาเรียนดึงจาก CuGetReg ตอนเปิดหน้า ส่วนตอนเรียนที่เลือกเก็บในแผน (edits.sections) ส่งออกไปกับไฟล์ .json ได้

const TT_COLORS = 8;
const colorVar = (i: number) => `var(--tt-${(i % TT_COLORS) + 1})`;

export function ScheduleApp() {
  return <PlanShell>{(ctx) => <SchedulePage {...ctx} />}</PlanShell>;
}

function SchedulePage({ doc, student }: PlanContext) {
  const terms = useMemo(() => scheduleTerms(student), [student]);
  const [picked, setPicked] = useState<AcademicTerm | null>(null);
  // เทอมที่เลือกไว้หายไปจากแผน (แก้สถานะจากหน้าผัง) → กลับไปเทอมตั้งต้น
  const term = picked && terms.includes(picked) ? picked : defaultScheduleTerm(student);

  if (!term) return <NoActiveTerms title="ยังไม่มีวิชาให้จัดตาราง" />;

  return (
    <section className="grid gap-5" aria-labelledby="schedule-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h2 id="schedule-title" className="font-heading text-2xl font-medium">ตารางเรียน</h2>
          <p className="text-sm text-pretty text-muted-foreground">
            วิชาที่กำลังเรียนหรือวางแผนไว้ในเทอมนั้น เลือกตอนเรียนแล้วดูว่าเวลาเรียนหรือวันสอบชนกันไหม
          </p>
        </div>
        <TermSelect id="schedule-term" terms={terms} value={term} entryYear={doc.base.entryYear} onChange={setPicked} />
      </div>

      {/* key: เปลี่ยนเทอมแล้วล้าง ref/สถานะของการ์ดเทอมก่อน */}
      <TermSchedule key={term} doc={doc} student={student} term={term} />
    </section>
  );
}

function TermSchedule({ doc, student, term }: Pick<PlanContext, "doc" | "student"> & { term: AcademicTerm }) {
  const courses = useMemo(() => scheduleCourses(student, term), [student, term]);
  const codes = useMemo(() => courses.map((c) => c.code), [courses]);
  const { data, loading, error, retry } = useSchedules(term, codes);
  const slow = useDelayedFlag(loading);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  // การ์ดที่เพิ่งกดจากแถบในตาราง — focus จากโค้ดหลังคลิกเมาส์ไม่ขึ้น focus-visible จึงต้องมีกรอบบอกเองว่าเลื่อนมาที่ใบไหน
  const [active, setActive] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const imageRef = useRef<SVGSVGElement>(null);

  const colorOf = (code: string) => colorVar(Math.max(0, codes.indexOf(code)));
  const nameOf = (code: string) => courses.find((c) => c.code === code)?.name ?? code;

  const resolved = useMemo(
    () =>
      courses.map((c) => {
        const schedule = data?.courses[c.code];
        return { course: c, schedule, ...resolveSection(schedule ?? null, doc.edits.sections?.[sectionKey(term, c.code)]) };
      }),
    [courses, data, doc.edits.sections, term],
  );

  const timetable = useMemo(
    () => buildTimetable(resolved.map((r) => ({ code: r.course.code, section: r.section }))),
    [resolved],
  );
  const exams = useMemo(
    () => examClashes(resolved.flatMap((r) => (r.schedule ? [r.schedule] : []))),
    [resolved],
  );

  const credits = courses.reduce((s, c) => s + c.credits, 0);
  const ready = !!data && data.term !== null && !loading && !error;
  // วันสอบเชื่อได้เฉพาะเมื่อ CuGetReg มีข้อมูลของเทอมนี้เอง (ไม่ใช่ปีก่อนที่ใช้แทน)
  const examsReliable = !!data && data.term === term;
  const defaultEnd = useMemo(() => {
    if (!examsReliable) return "";
    const first = resolved.flatMap((r) => (r.schedule?.final ? [r.schedule.final.date] : [])).sort()[0];
    if (!first) return "";
    const [y, m, d] = first.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10); // วันก่อนสอบปลายภาควิชาแรก
  }, [examsReliable, resolved]);

  const savePng = async () => {
    if (!imageRef.current) throw new Error("ตารางยังไม่พร้อม ลองใหม่อีกครั้ง");
    const p = toPlan(term, doc.base.entryYear);
    await exportChartPng(imageRef.current, {
      filename: `owlplan-timetable-${term.replace("/", "-")}.png`,
      title: `ตารางเรียน · ${p ? `${termLabelTh(p)} · ` : ""}${term}`,
      subtitle: [
        `${courses.length} วิชา · ${credits} หน่วยกิต`,
        data?.term && data.term !== term ? `เวลาเรียนจาก ${data.term} (เทอมนี้ยังไม่ประกาศ)` : null,
        "OwlPlan",
      ].filter(Boolean).join(" · "),
    });
  };
  const unpicked = resolved.filter((r) => r.schedule && r.schedule.sections.length > 1 && !r.section);
  const missing = data ? resolved.filter((r) => !r.schedule) : [];

  const focusCard = (code: string) => {
    const el = cardRefs.current.get(code);
    setActive(code);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
    el?.focus({ preventScroll: true });
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {courses.length} วิชา · {credits} หน่วยกิต
        </p>
        <Button variant="outline" size="sm" disabled={!ready} onClick={() => setDownloading(true)}>
          <DownloadIcon />
          ดาวน์โหลด
        </Button>
      </div>
      {ready && (
        <>
          <DownloadDialog
            // key: วันสุดท้ายตั้งต้นเปลี่ยนตามข้อมูลวันสอบ ให้ฟอร์มเริ่มใหม่ทุกครั้งที่เปิด
            key={`${downloading}-${defaultEnd}`}
            open={downloading}
            onOpenChange={setDownloading}
            term={term}
            courses={resolved.map((r) => ({ code: r.course.code, name: r.course.name, section: r.section, schedule: r.schedule ?? null }))}
            examsReliable={examsReliable}
            defaultEnd={defaultEnd}
            onPng={savePng}
          />
          {/* รูปสำหรับ PNG วาดนอกจอเฉพาะตอนหน้าต่างดาวน์โหลดเปิด */}
          {downloading && (
            <div aria-hidden className="pointer-events-none fixed top-0 -left-[10000px]">
              <TimetableImage ref={imageRef} model={timetable} colorOf={colorOf} nameOf={nameOf} />
            </div>
          )}
        </>
      )}

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={retry}>
            <RotateCwIcon />
            ลองใหม่
          </Button>
        </div>
      ) : loading || !data ? (
        slow && <TimetableSkeleton />
      ) : data.term === null ? (
        <Notice>CuGetReg ยังไม่มีข้อมูลเวลาเรียนของเทอมนี้และปีก่อนหน้า จึงจัดตารางไม่ได้</Notice>
      ) : (
        <>
          <div className="grid gap-2">
            {data.term !== term && (
              <Notice>
                ตารางเทอม {term} ยังไม่ประกาศ ใช้เวลาเรียนและวันสอบของ {data.term} (เทอมเดียวกันของปีก่อน) แทน เวลาจริงอาจเปลี่ยน
              </Notice>
            )}
            {timetable.clashes.map(([a, b]) => (
              <Warning key={`t-${a}-${b}`}>เวลาเรียน {a} ชนกับ {b}</Warning>
            ))}
            {exams.map((x) => (
              <Warning key={`x-${x.kind}-${x.codes.join("-")}`}>
                สอบ{x.kind === "midterm" ? "กลางภาค" : "ปลายภาค"} {x.codes[0]} กับ {x.codes[1]} วันเดียวกัน
                {" "}({new Date(`${x.date}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" })})
                อาจชนกัน
              </Warning>
            ))}
            {unpicked.length > 0 && (
              <Notice>ยังไม่ได้เลือกตอนเรียน {unpicked.map((r) => r.course.code).join(", ")} — วิชาที่ยังไม่เลือกจะไม่อยู่ในตาราง</Notice>
            )}
            {timetable.unplaced.length > 0 && (
              <Notice>
                บางคาบไม่ระบุวันหรือเวลา ({[...new Set(timetable.unplaced.map((u) => u.code))].join(", ")}) จึงวางในตารางไม่ได้
              </Notice>
            )}
          </div>
          <Timetable
            model={timetable}
            colorOf={colorOf}
            nameOf={nameOf}
            current={courses.some((c) => c.status === "enrolled")}
            onPick={focusCard}
          />
          {missing.length > 0 && (
            <p className="text-sm text-muted-foreground">ไม่พบใน CuGetReg: {missing.map((r) => r.course.code).join(", ")}</p>
          )}
        </>
      )}

      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        {resolved.map((r) => (
          <CourseCard
            key={r.course.code}
            ref={(el) => {
              if (el) cardRefs.current.set(r.course.code, el);
              else cardRefs.current.delete(r.course.code);
            }}
            course={r.course}
            schedule={r.schedule}
            section={r.section}
            auto={r.auto}
            color={colorOf(r.course.code)}
            active={active === r.course.code}
            loading={slow}
            onSection={(no) => savePlan(setSection(doc, term, r.course.code, no))}
          />
        ))}
      </div>
    </>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-2xl bg-muted px-4 py-3 text-sm text-pretty">
      <InfoIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex gap-2 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-pretty">
      <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
