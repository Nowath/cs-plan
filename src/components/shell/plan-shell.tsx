"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalculatorIcon, CalendarDaysIcon, ChevronRightIcon, MenuIcon, WorkflowIcon } from "lucide-react";
import { Logo } from "@/components/logo";
import { Onboarding } from "@/components/planner/onboarding";
import { PlanFileActions, PlanSettingsButton } from "@/components/planner/plan-toolbar";
import { YearList } from "@/components/planner/year-list";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { curriculumFor, templateFor } from "@/data";
import { usePlan } from "@/hooks/use-plan";
import { applyEdits, placedTerm, summarize, yearProgress } from "@/lib/plan/build";
import { termCourses } from "@/lib/plan/schedule";
import { withSplits } from "@/lib/plan/split";
import { isStorageAvailable } from "@/lib/plan/store";
import { termLabelTh, toPlan } from "@/lib/plan/terms";
import { cn } from "@/lib/utils";
import type { Curriculum, PlanDoc, Student } from "@/types/plan";

// โครง 3 แผงตามต้นแบบ Iconly Roadmap (ดูหัว globals.css): แถบไอคอน · แผงข้อมูลแผน · พื้นที่หลัก
// จอเล็ก (ผู้ใช้สั่ง): แถบไอคอน + แผงข้อมูลย้ายเข้า side drawer ทางซ้าย เนื้อหาหลักได้พื้นที่เต็มจอ
// ทุกหน้าที่ต้องใช้แผนผ่านตัวนี้ จะได้อ่าน localStorage และคำนวณ Student ที่เดียว
// ทั้งหมดทำงานฝั่ง browser เพราะแผนของแต่ละคนอยู่ใน localStorage ของเครื่องนั้น server ไม่เคยเห็นข้อมูลของใคร

export type PlanContext = {
  doc: PlanDoc;
  curriculum: Curriculum;
  template: NonNullable<ReturnType<typeof templateFor>>;
  /** base + edits ซ้อนกันแล้ว */
  student: Student;
};

const NAV = [
  { href: "/", label: "ผังวิชา", Icon: WorkflowIcon },
  { href: "/schedule", label: "ตารางเรียน", Icon: CalendarDaysIcon },
  { href: "/grades", label: "คาดการณ์เกรด", Icon: CalculatorIcon },
] as const;

export function PlanShell({ children }: { children: (ctx: PlanContext) => ReactNode }) {
  const doc = usePlan();
  if (doc === undefined) {
    return (
      <Frame panel={<PanelSkeleton />}>
        <main className={MAIN} aria-busy="true">
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-120 rounded-3xl" />
        </main>
      </Frame>
    );
  }
  if (doc === null) {
    // ยังไม่มีแผน: ไม่มีแผงข้อมูลให้แสดง ใช้พื้นที่หลักเต็มกว้างสำหรับหน้าเลือกแผน
    return (
      <Frame>
        <main className={cn(MAIN, "lg:py-12")}>
          <Onboarding />
          <Footer />
        </main>
      </Frame>
    );
  }
  return <Loaded doc={doc}>{children}</Loaded>;
}

const MAIN =
  "grid min-w-0 flex-1 content-start gap-6 px-4 py-6 sm:px-6 lg:overflow-y-auto lg:overscroll-contain lg:px-8 lg:py-8 scrollbar-none";

function Loaded({ doc, children }: { doc: PlanDoc; children: (ctx: PlanContext) => ReactNode }) {
  const template = templateFor(doc.base.curriculumId)!;
  // หลักสูตรของผู้ใช้คนนี้: ช่องเสรีที่แบ่งไว้กลายเป็นหลายช่อง ทุกหน้าใช้ตัวนี้
  const curriculum = useMemo(
    () => withSplits(curriculumFor(doc.base.curriculumId), doc.edits.splits),
    [doc.base.curriculumId, doc.edits.splits],
  );
  // doc เป็น object ใหม่ทุกครั้งที่บันทึก ตัวเดิมถ้าไม่เปลี่ยน → คำนวณใหม่เฉพาะตอนแผนเปลี่ยน
  const student = useMemo(() => applyEdits(doc.base, doc.edits, curriculum), [doc, curriculum]);
  const ctx = { doc, curriculum, template, student };
  return (
    <Frame panel={<PlanPanel ctx={ctx} />}>
      <main className={MAIN}>
        {children(ctx)}
        <Footer />
      </main>
    </Frame>
  );
}

/**
 * ผ้าใบ + กรอบแอปแบบ app shell: กรอบสูงเท่าจอพอดี หน้าเว็บเองไม่เลื่อน (ผู้ใช้สั่ง) — แต่ละแผงเลื่อนในตัวเอง
 * จอใหญ่: กรอบลอยมุมมนบนผ้าใบ แถบไอคอน | แผงข้อมูล | เนื้อหา เลื่อนแยกกัน
 * จอเล็ก: แถบบน (ปุ่มเมนู + ชื่อหน้า) + เนื้อหาเลื่อนในกล่องของมัน · เมนูกับแผงข้อมูลอยู่ใน drawer
 * panel ถูกวาดสองที่ (aside จอใหญ่ / drawer จอเล็ก) แต่ drawer mount เฉพาะตอนเปิด จึงไม่มีของซ้ำใน DOM ตามปกติ
 */
function Frame({ panel, children }: { panel?: ReactNode; children: ReactNode }) {
  return (
    <div className="h-dvh overflow-hidden bg-canvas lg:p-4">
      <div
        className={cn(
          // กว้างสุด = แถบไอคอน + แผงข้อมูล + ผังวิชาทั้งผัง (~1776px) พอดี — จอยาว (ultrawide/curve) จะเห็นผังครบไม่ต้องเลื่อน
          // แคบกว่านี้ (เดิม 1800) จอยาวเหลือขอบว่างข้างละเป็นพันพิกเซลแต่ผังยังต้องเลื่อน · ถ้าผังกว้างขึ้นให้ขยายตาม
          "mx-auto flex h-full max-w-[2256px] flex-col bg-background",
          "lg:flex-row lg:overflow-hidden lg:rounded-3xl lg:shadow-float",
        )}
      >
        <MobileBar panel={panel} />
        <Rail />
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain scrollbar-none lg:flex-row lg:overflow-hidden">
          {panel && (
            <aside
              aria-label="ข้อมูลแผนการเรียน"
              className="hidden shrink-0 border-r bg-card lg:block lg:w-85 lg:overflow-x-hidden lg:overflow-y-auto lg:overscroll-contain scrollbar-none"
            >
              {panel}
            </aside>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

/** แถบไอคอนซ้ายสุด — จอใหญ่เท่านั้น จอเล็กใช้ drawer ใน MobileBar */
function Rail() {
  const pathname = usePathname();
  return (
    <nav aria-label="เมนูหลัก" className="hidden w-19 shrink-0 flex-col items-center gap-3 border-r py-6 lg:flex">
      <Link href="/" title="OwlPlan" className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <Logo className="size-12" />
        <span className="sr-only">OwlPlan หน้าแรก</span>
      </Link>
      <ul className="mt-4 grid gap-3">
        {NAV.map(({ href, label, Icon }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              title={label}
              className={cn(NAV_ITEM, "size-12 justify-center rounded-full", pathname === href ? NAV_ON : NAV_OFF)}
            >
              <Icon className="size-5 shrink-0" />
              {/* แสดงแค่ไอคอนเหมือนต้นแบบ ชื่อยังอยู่ให้ screen reader */}
              <span className="sr-only">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <ThemeToggle className="mt-auto flex-col" />
    </nav>
  );
}

const NAV_ITEM =
  "flex items-center transition-colors duration-(--dur-fast) ease-(--ease-out) outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const NAV_ON = "bg-primary text-primary-foreground";
const NAV_OFF = "text-muted-foreground hover:bg-muted hover:text-foreground";

/**
 * จอเล็ก: แถบบนของกรอบ + side drawer ซ้าย (Sheet ของ Base UI ให้ focus trap / Escape / คืน focus มาให้)
 * drawer มีเมนู แผงข้อมูลแผน และธีม — ของที่จอใหญ่อยู่ในแถบไอคอนกับแผงซ้าย
 */
function MobileBar({ panel }: { panel?: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="flex h-16 shrink-0 items-center gap-1 border-b bg-card px-3 pt-[env(safe-area-inset-top)] box-content lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger render={<Button variant="ghost" size="icon" className="size-11" aria-label="เปิดเมนู" />}>
          <MenuIcon className="size-5" />
        </SheetTrigger>
        <SheetContent
          side="left"
          className="gap-0 overflow-y-auto overscroll-contain bg-card p-0 scrollbar-none data-[side=left]:w-85 data-[side=left]:max-w-[88vw]"
        >
          <div className="box-content flex h-16 shrink-0 items-center gap-3 px-4 pt-[env(safe-area-inset-top)]">
            <Logo className="size-9" />
            <SheetTitle>เมนู</SheetTitle>
          </div>
          <nav aria-label="เมนูหลัก" className="px-3 pb-2">
            <ul className="grid gap-1">
              {NAV.map(({ href, label, Icon }) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={pathname === href ? "page" : undefined}
                    // เปลี่ยนหน้าแล้วปิด drawer — ไม่งั้นต้องกดปิดเองอีกทีถึงเห็นหน้าที่เลือก
                    onClick={() => setOpen(false)}
                    className={cn(NAV_ITEM, "h-12 gap-3 rounded-xl px-3 font-medium", pathname === href ? NAV_ON : NAV_OFF)}
                  >
                    <Icon className="size-5 shrink-0" />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {panel && <div className="border-t">{panel}</div>}
          <div className="mt-auto flex items-center justify-between gap-3 border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <span className="text-sm text-muted-foreground">ธีม</span>
            <ThemeToggle />
          </div>
        </SheetContent>
      </Sheet>
      {/* ชื่อเว็บ ไม่ใช่ชื่อหน้า — หัวข้อของหน้าอยู่ใต้แถบนี้อยู่แล้ว ใส่ซ้ำจะอ่านสองรอบ */}
      <Logo className="size-9" />
      <p className="ml-2.5 font-heading text-lg leading-tight font-semibold">OwlPlan</p>
    </header>
  );
}

function PlanPanel({ ctx }: { ctx: PlanContext }) {
  const { doc, curriculum, template, student } = ctx;
  const stats = useMemo(() => summarize(student), [student]);
  const progress = useMemo(() => yearProgress(curriculum, student), [curriculum, student]);
  const yy = String(doc.base.entryYear).slice(-2);
  const milestone = curriculum.slots.find((s) => s.id === template.milestone.slotId);
  // "ตอนนี้" = ชั้นปีของเทอมที่กำลังเรียนล่าสุด กติกาเดียวกับคอลัมน์ "ตอนนี้" ในผัง
  const nowAcademic = student.enrollments.filter((e) => e.status === "enrolled").map((e) => e.term).sort().at(-1);
  const nowYear = nowAcademic ? (toPlan(nowAcademic, doc.base.entryYear)?.year ?? null) : null;
  const edited = new Date(doc.updatedAt).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long" });

  const earnedPct = Math.min(100, Math.round((stats.earned / curriculum.totalCredits) * 100));
  const nowCourses = nowAcademic ? termCourses(student, nowAcademic).filter((c) => c.status === "enrolled") : [];

  return (
    // ปุ่มไฟล์ติดล่างแผง (sticky) — แผงยาวกว่าจอเมื่อไหร่ก็ยังกดส่งออกได้โดยไม่ต้องเลื่อนหา
    <div className="flex min-h-full flex-col">
      <div className="grid flex-1 content-start gap-7 px-4 py-6 sm:px-6 lg:px-7 lg:py-8">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-muted-foreground">วิทยาการคอมพิวเตอร์ จุฬาฯ</p>
          <PlanSettingsButton doc={doc} />
        </div>

        <div className="grid gap-2">
          {/* leading-tight ไม่ใช่แน่นกว่านี้: บรรทัดที่สองมีสระบน/วรรณยุกต์ซ้อน (เดี่ยว) จะชนบรรทัดแรก */}
          <h1 className="font-heading text-4xl leading-tight font-semibold text-balance">
            แผนเรียน
            <br />
            {/* ตัวตัดคำไทยของเบราว์เซอร์ตัด "สหกิจ" กลางคำ → ให้ตัดได้แค่ที่ช่องว่างระหว่างคำ */}
            {template.shortLabel.split(" ").map((w, i) => (
              <span key={i} className="whitespace-nowrap">
                {i > 0 && " "}
                {w}
              </span>
            ))}
          </h1>
          <p className="text-sm text-muted-foreground">
            รหัส {yy} · แก้ล่าสุด{edited}
          </p>
        </div>

        {/* การ์ดหลักใบเดียวที่เป็นสีเน้น: ภาพรวมทั้งหลักสูตร ส่วนที่เหลือของแผงเป็นพื้นเรียบ */}
        <dl className="grid gap-4 rounded-3xl bg-primary p-5 text-primary-foreground shadow-float">
          <div className="flex items-center gap-4">
            <ProgressRing pct={earnedPct} />
            <div className="grid min-w-0 gap-0.5">
              <dt className="text-sm text-primary-foreground/80">
                {stats.lastGradedTerm ? `GPAX ถึง ${stats.lastGradedTerm}` : "GPAX"}
              </dt>
              <dd className="font-heading text-4xl leading-tight font-semibold tabular-nums">
                {stats.gpax != null ? stats.gpax.toFixed(2) : "–"}
              </dd>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 border-t border-primary-foreground/20 pt-4 text-sm">
            <div className="grid min-w-0 gap-0.5">
              <dt className="text-primary-foreground/80">หน่วยกิตผ่าน</dt>
              <dd className="font-medium tabular-nums">
                {stats.earned}/{curriculum.totalCredits}
              </dd>
            </div>
            {milestone && (
              <div className="grid min-w-0 gap-0.5">
                <dt className="text-primary-foreground/80">{template.milestone.label}</dt>
                <dd className="font-medium">{termLabelTh(placedTerm(milestone, student))}</dd>
              </div>
            )}
          </div>
        </dl>

        {!isStorageAvailable() && (
          <p role="alert" className="rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm text-pretty">
            เบราว์เซอร์นี้ไม่ให้บันทึกข้อมูลลงเครื่อง (อาจเป็นโหมดส่วนตัว) แผนจะหายเมื่อปิดหน้า กดส่งออก .json เก็บไว้ก่อนปิด
          </p>
        )}

        <section className="grid gap-4" aria-labelledby="panel-years">
          <h2 id="panel-years" className="font-heading font-medium">ความคืบหน้ารายปี</h2>
          <YearList items={progress} entryYear={doc.base.entryYear} nowYear={nowYear} />
        </section>

        {nowAcademic && nowCourses.length > 0 && (
          <section className="grid gap-3 rounded-2xl border p-4" aria-labelledby="panel-now">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="panel-now" className="font-heading font-medium">
                เทอมนี้ <span className="text-sm font-normal text-muted-foreground tabular-nums">{nowAcademic}</span>
              </h2>
              <Link
                href="/schedule"
                className="inline-flex items-center gap-0.5 rounded-md text-sm text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                ตารางเรียน
                <ChevronRightIcon className="size-4" aria-hidden />
              </Link>
            </div>
            <ul className="grid gap-1.5 text-sm">
              {nowCourses.map((c) => (
                <li key={c.code} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate">{c.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{c.credits} นก.</span>
                </li>
              ))}
            </ul>
            <p className="border-t pt-3 text-sm text-muted-foreground">
              {nowCourses.length} วิชา · {nowCourses.reduce((n, c) => n + c.credits, 0)} หน่วยกิต
            </p>
          </section>
        )}
      </div>

      {/* scroll-cue: เงาขึ้นด้านบนแถบตอนยังมีเนื้อหาซ่อนอยู่ข้างใต้ — แผงซ่อนแถบเลื่อน จอเตี้ย (เช่นจอยาว 1080) เนื้อหาเลยมานิดเดียวจนดูเหมือนถูกตัด */}
      <div className="sticky bottom-0 border-t bg-card px-4 py-4 scroll-cue sm:px-6 lg:px-7">
        <PlanFileActions doc={doc} />
      </div>
    </div>
  );
}

/** วงแหวน % หน่วยกิตที่ผ่านทั้งหลักสูตร — วาดบนการ์ดสีหลัก จึงใช้สี primary-foreground ทั้งราง (จาง) และเส้น */
function ProgressRing({ pct }: { pct: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative size-20 shrink-0" role="img" aria-label={`ผ่านแล้ว ${pct}% ของหลักสูตร`}>
      <svg viewBox="0 0 76 76" className="size-full -rotate-90" aria-hidden>
        <circle cx="38" cy="38" r={r} fill="none" strokeWidth="8" className="stroke-primary-foreground/20" />
        <circle
          cx="38"
          cy="38"
          r={r}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          className="stroke-primary-foreground"
        />
      </svg>
      <span aria-hidden className="absolute inset-0 grid place-items-center font-heading text-lg font-semibold tabular-nums">
        {pct}%
      </span>
    </div>
  );
}

function Footer() {
  return (
    <footer className="text-sm text-pretty text-muted-foreground">
      แผนการเรียนถอดจากผัง course dependency ของภาค · รายวิชาและเวลาเรียนจาก CuGetReg · ข้อมูลของคุณเก็บในเบราว์เซอร์นี้เท่านั้น ·
      การนับหมวดของวิชาที่เติมเองยังต้องเช็กกับภาค
    </footer>
  );
}

// เงาของแผงข้อมูล ก่อนอ่านแผนจากเครื่อง ขนาดใกล้ของจริงกันหน้ากระโดด
function PanelSkeleton() {
  return (
    <div className="grid gap-6 px-4 py-6 sm:px-6 lg:px-7 lg:py-8" aria-busy="true">
      <Skeleton className="h-5 w-48" />
      <div className="grid gap-2">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-4 w-44" />
      </div>
      <Skeleton className="h-44 rounded-3xl" />
      <div className="grid gap-4">
        <Skeleton className="h-5 w-36" />
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-14 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
