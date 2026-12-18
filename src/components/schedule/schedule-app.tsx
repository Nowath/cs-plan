"use client";

import { useMemo, useRef, useState } from "react";
import { CalendarIcon, CircleCheckIcon, DownloadIcon, InfoIcon, Loader2Icon, RotateCwIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { NoActiveTerms, TermSelect } from "@/components/planner/term-select";
import { PlanShell, type PlanContext } from "@/components/shell/plan-shell";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useDelayedFlag } from "@/hooks/use-delayed-flag";
import { useSchedules } from "@/hooks/use-schedules";
import { downloadBlob } from "@/lib/download";
import { exportChartPng } from "@/lib/export-png";
import { sectionKey, setSection } from "@/lib/plan/doc";
import { buildIcs } from "@/lib/plan/ics";
import { EXAM_LABEL } from "@/lib/plan/labels";
import {
  buildExamGroups,
  buildTimetable,
  defaultScheduleTerm,
  resolveSection,
  scheduleTerms,
  scheduleCourses,
} from "@/lib/plan/schedule";
import { savePlan } from "@/lib/plan/store";
import { termLabelTh, toPlan } from "@/lib/plan/terms";
import type { AcademicTerm } from "@/types/plan";
import { CourseCard } from "./course-card";
import { ExamCards, type ExamCourse } from "./exam-cards";
import { ExamImage } from "./exam-image";
import { DownloadDialog } from "./download-dialog";
import { Timetable, TimetableSkeleton } from "./timetable";
import { TimetableImage } from "./timetable-image";

// หน้าตารางเรียน (/schedule): วิชาที่กำลังเรียน/วางแผนไว้ในเทอมหนึ่ง → เลือกตอนเรียน → ตารางรายสัปดาห์ + ตรวจเวลาเรียน/สอบชน
// เวลาเรียนดึงจาก CuGetReg ตอนเปิดหน้า ส่วนตอนเรียนที่เลือกเก็บในแผน (edits.sections) ส่งออกไปกับไฟล์ .json ได้

const TT_COLORS = 8;
const colorVar = (i: number) => `var(--tt-${(i % TT_COLORS) + 1})`;

/** มุมมองในหน้าเดียวกัน: ข้อมูลเรียนกับสอบมาจาก request เดียวกัน */
type View = "class" | "exam";

export function ScheduleApp() {
  return <PlanShell>{(ctx) => <SchedulePage {...ctx} />}</PlanShell>;
}

function SchedulePage({ doc, student }: PlanContext) {
  const terms = useMemo(() => scheduleTerms(student), [student]);
  const [picked, setPicked] = useState<AcademicTerm | null>(null);
  const [view, setView] = useState<View>("class");
  // เทอมที่เลือกไว้หายไปจากแผน (แก้สถานะจากหน้าผัง) → กลับไปเทอมตั้งต้น
  const term = picked && terms.includes(picked) ? picked : defaultScheduleTerm(student);

  if (!term) return <NoActiveTerms title="ยังไม่มีวิชาให้จัดตาราง" />;

  return (
    <section className="grid gap-5" aria-labelledby="schedule-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h2 id="schedule-title" className="font-heading text-2xl font-medium">
            {view === "class" ? "ตารางเรียน" : "ตารางสอบ"}
          </h2>
          <p className="text-sm text-pretty text-muted-foreground">
            {view === "class"
              ? "วิชาที่กำลังเรียนหรือวางแผนไว้ในเทอมนั้น เลือกตอนเรียนแล้วดูว่าเวลาเรียนหรือวันสอบชนกันไหม"
              : "วันสอบกลางภาคและปลายภาคของทุกวิชาในเทอมนั้น วิชาที่สอบชนกันมีกรอบแดงและบอกว่าชนกับวิชาไหน"}
          </p>
        </div>
        <TermSelect id="schedule-term" terms={terms} value={term} entryYear={doc.base.entryYear} onChange={setPicked} />
      </div>

      {/* key: เปลี่ยนเทอมแล้วล้าง ref/สถานะของการ์ดเทอมก่อน */}
      <TermSchedule key={term} doc={doc} student={student} term={term} view={view} onView={setView} />
    </section>
  );
}

function TermSchedule({
  doc,
  student,
  term,
  view,
  onView,
}: Pick<PlanContext, "doc" | "student"> & { term: AcademicTerm; view: View; onView: (v: View) => void }) {
  const courses = useMemo(() => scheduleCourses(student, term), [student, term]);
  const codes = useMemo(() => courses.map((c) => c.code), [courses]);
  const { data, loading, error, retry } = useSchedules(term, codes);
  const slow = useDelayedFlag(loading);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  // การ์ดที่เพิ่งกดจากแถบในตาราง — focus จากโค้ดหลังคลิกเมาส์ไม่ขึ้น focus-visible จึงต้องมีกรอบบอกเองว่าเลื่อนมาที่ใบไหน
  const [active, setActive] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const imageRef = useRef<SVGSVGElement>(null);
  const examRef = useRef<SVGSVGElement>(null);
  const [savingExam, setSavingExam] = useState(false);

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
    () => buildExamGroups(resolved.flatMap((r) => (r.schedule ? [r.schedule] : []))),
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

  const p = toPlan(term, doc.base.entryYear);
  const imageTitle = (what: string) => `${what} · ${p ? `${termLabelTh(p)} · ` : ""}${term}`;

  const saveExamPng = async () => {
    if (!examRef.current) return;
    setSavingExam(true);
    try {
      await exportChartPng(examRef.current, {
        filename: `owlplan-exams-${term.replace("/", "-")}.png`,
        title: imageTitle("ตารางสอบ"),
        // รูปถูกส่งต่อแยกจากหน้าเว็บ ต้องบอกในรูปเองว่าเป็นวันสอบของปีก่อน
        subtitle: [
          data?.term && data.term !== term ? `วันสอบของ ${data.term} (เทอมนี้ยังไม่ประกาศ)` : null,
          "OwlPlan",
        ].filter(Boolean).join(" · "),
      });
    } catch (e) {
      toast.error((e as Error).message || "บันทึกรูปไม่สำเร็จ");
    } finally {
      setSavingExam(false);
    }
  };

  const icsCourses = resolved.map((r) => ({
    code: r.course.code,
    name: r.course.name,
    section: r.section,
    schedule: r.schedule ?? null,
  }));
  const saveExamIcs = () => {
    const { ics, exams: count } = buildIcs({ term, courses: icsCourses, range: null, exams: true, now: new Date() });
    downloadBlob(new Blob([ics], { type: "text/calendar;charset=utf-8" }), `owlplan-exams-${term.replace("/", "-")}.ics`);
    toast.success(`ส่งออกวันสอบ ${count} รายการ`);
  };

  const savePng = async () => {
    if (!imageRef.current) throw new Error("ตารางยังไม่พร้อม ลองใหม่อีกครั้ง");
    await exportChartPng(imageRef.current, {
      filename: `owlplan-timetable-${term.replace("/", "-")}.png`,
      title: imageTitle("ตารางเรียน"),
      subtitle: [
        `${courses.length} วิชา · ${credits} หน่วยกิต`,
        data?.term && data.term !== term ? `เวลาเรียนจาก ${data.term} (เทอมนี้ยังไม่ประกาศ)` : null,
        "OwlPlan",
      ].filter(Boolean).join(" · "),
    });
  };
  const unpicked = resolved.filter((r) => r.schedule && r.schedule.sections.length > 1 && !r.section);
  const hasExams = exams.groups.some((g) => g.items.length > 0);
  const examCourse = (code: string): ExamCourse => {
    const r = resolved.find((x) => x.course.code === code);
    return {
      name: r?.course.name ?? code,
      credits: r?.course.credits ?? 0,
      section: r?.section?.sectionNo ?? null,
      teachers: [...new Set(r?.section?.classes.flatMap((c) => c.teachers) ?? [])],
      color: colorOf(code),
    };
  };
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
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ToggleGroup
            variant="outline"
            spacing={0}
            aria-label="เลือกตาราง"
            value={[view]}
            // กดอันที่เลือกอยู่ซ้ำจะได้ค่าว่าง — ต้องมีมุมมองหนึ่งเสมอ
            onValueChange={(v) => v[0] && onView(v[0] as View)}
          >
            <ToggleGroupItem value="class" className="px-3!">ตารางเรียน</ToggleGroupItem>
            <ToggleGroupItem value="exam" className="px-3!">ตารางสอบ</ToggleGroupItem>
          </ToggleGroup>
          <p className="text-sm text-muted-foreground">
            {courses.length} วิชา · {credits} หน่วยกิต
          </p>
        </div>
        {view === "class" ? (
          <Button variant="outline" size="sm" disabled={!ready} onClick={() => setDownloading(true)}>
            <DownloadIcon />
            ดาวน์โหลด
          </Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!ready || !hasExams || savingExam}
              aria-busy={savingExam}
              onClick={saveExamPng}
            >
              {savingExam ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />}
              บันทึกเป็น PNG
            </Button>
            {/* วันสอบของปีก่อนห้ามลงปฏิทิน: ในปฏิทินไม่มีอะไรบอกว่าเป็นวันที่ใช้แทน */}
            <Button variant="outline" size="sm" disabled={!ready || !hasExams || !examsReliable} onClick={saveExamIcs}>
              <CalendarIcon />
              ปฏิทิน (.ics)
            </Button>
          </div>
        )}
      </div>
      {ready && (
        <>
          <DownloadDialog
            // key: วันสุดท้ายตั้งต้นเปลี่ยนตามข้อมูลวันสอบ ให้ฟอร์มเริ่มใหม่ทุกครั้งที่เปิด
            key={`${downloading}-${defaultEnd}`}
            open={downloading}
            onOpenChange={setDownloading}
            term={term}
            courses={icsCourses}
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
                {view === "exam" && " จึงยังส่งออกเป็นปฏิทินไม่ได้"}
              </Notice>
            )}
            {view === "class" && timetable.clashes.map(([a, b]) => (
              <Warning key={`t-${a}-${b}`}>เวลาเรียน {a} ชนกับ {b}</Warning>
            ))}
            {exams.clashes.map((x) => (
              <Warning key={`x-${x.kind}-${x.codes.join("-")}`}>
                {EXAM_LABEL[x.kind]} {x.codes[0]} {x.certain ? "ชนกับ" : "กับ"} {x.codes[1]}
                {" "}({new Date(`${x.date}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" })})
                {!x.certain && " วันเดียวกันแต่ไม่ระบุเวลาครบ อาจชนกัน"}
              </Warning>
            ))}
            {view === "exam" && hasExams && exams.clashes.length === 0 && (
              <p className="flex gap-2 rounded-2xl bg-muted px-4 py-3 text-sm text-pretty">
                <CircleCheckIcon className="mt-0.5 size-4 shrink-0 text-pass" aria-hidden />
                <span>ไม่พบวิชาที่สอบชนกัน</span>
              </p>
            )}
            {view === "class" && unpicked.length > 0 && (
              <Notice>ยังไม่ได้เลือกตอนเรียน {unpicked.map((r) => r.course.code).join(", ")} — วิชาที่ยังไม่เลือกจะไม่อยู่ในตาราง</Notice>
            )}
            {view === "class" && timetable.unplaced.length > 0 && (
              <Notice>
                บางคาบไม่ระบุวันหรือเวลา ({[...new Set(timetable.unplaced.map((u) => u.code))].join(", ")}) จึงวางในตารางไม่ได้
              </Notice>
            )}
          </div>
          {view === "class" ? (
            <Timetable
              model={timetable}
              colorOf={colorOf}
              nameOf={nameOf}
              current={courses.some((c) => c.status === "enrolled")}
              onPick={focusCard}
            />
          ) : (
            <>
              <ExamCards groups={exams.groups} courseOf={examCourse} />
              {/* รูปสำหรับ PNG วาดนอกจอ: มีครบสองช่วงเสมอ แม้มือถือเปิดแท็บเดียวอยู่ */}
              {hasExams && (
                <div aria-hidden className="pointer-events-none fixed top-0 -left-[10000px]">
                  <ExamImage ref={examRef} groups={exams.groups} courseOf={examCourse} />
                </div>
              )}
            </>
          )}
          {missing.length > 0 && (
            <p className="text-sm text-muted-foreground">ไม่พบใน CuGetReg: {missing.map((r) => r.course.code).join(", ")}</p>
          )}
        </>
      )}

      {/* การ์ดเลือกตอนเรียนเป็นของตารางเรียน · มุมมองสอบมีรายละเอียดวิชาในการ์ดสอบแล้ว */}
      {view === "class" && (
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
      )}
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
