"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownIcon, ArrowUpIcon, InfoIcon, RotateCcwIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";
import { NoActiveTerms, TermSelect } from "@/components/planner/term-select";
import { PlanShell, type PlanContext } from "@/components/shell/plan-shell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  forecast,
  forecastCourses,
  forecastTerms,
  gradeFor,
  PREDICT_GRADES,
  saveGrades,
  type Predictions,
} from "@/lib/plan/forecast";
import { STATUS_LABEL } from "@/lib/plan/labels";
import { defaultScheduleTerm } from "@/lib/plan/schedule";
import { savePlan } from "@/lib/plan/store";
import { cn } from "@/lib/utils";
import type { AcademicTerm, Grade } from "@/types/plan";

// หน้าคาดการณ์เกรด (/grades): เลือกเทอม → ใส่เกรดที่คิดว่าจะได้ทีละวิชา → GPA เทอม + GPAX หลังจบเทอม
// เกรดที่ใส่เป็น "ถ้า" อยู่ใน state ของหน้า จนกว่าจะกด "บันทึกลงผังวิชา" (ยืนยันก่อน เพราะเปลี่ยนสถานะหลายกล่องพร้อมกัน)
// เก็บทุกเทอมไว้ใน state เดียว: GPAX ของเทอมหลังต้องรวมเกรดที่ใส่ไว้ของเทอมก่อนด้วย
// วิชาที่มีเกรดจริงแล้วในเทอมนั้นอยู่ในลิสต์ เลือกเกรดจริงไว้ให้ (ผู้ใช้เลือก) ไม่งั้น GPA เทอมไม่ครบและไม่ตรงกับผัง

export function GradesApp() {
  return <PlanShell>{(ctx) => <GradesPage {...ctx} />}</PlanShell>;
}

const fmt = (n: number | null | undefined) => (n == null ? "–" : n.toFixed(2));

function GradesPage({ doc, curriculum, student }: PlanContext) {
  const terms = useMemo(() => forecastTerms(student), [student]);
  const [picked, setPicked] = useState<AcademicTerm | null>(null);
  const [predictions, setPredictions] = useState<Predictions>({});
  const [confirming, setConfirming] = useState(false);
  const router = useRouter();
  const term = picked && terms.includes(picked) ? picked : defaultScheduleTerm(student);

  const courses = useMemo(() => (term ? forecastCourses(student, term) : []), [student, term]);
  const result = useMemo(() => (term ? forecast(student, predictions, term) : null), [student, predictions, term]);

  if (!term || !result) return <NoActiveTerms title="ยังไม่มีวิชาให้คาดการณ์เกรด" />;

  const chosen = predictions[term] ?? {};
  const setGrade = (code: string, grade: Grade | null) =>
    setPredictions((p) => {
      const next = { ...p[term] };
      if (grade) next[code] = grade;
      else delete next[code];
      return { ...p, [term]: next };
    });
  const termCredits = courses.reduce((sum, c) => sum + c.credits, 0);
  const earlier = result.unfilled.filter((u) => u.term !== term);
  const filled = courses.filter((c) => gradeFor(predictions, term, c));
  // ที่จะบันทึก = เกรดที่ใส่ต่างจากของเดิม (วิชาที่มีเกรดจริงแล้วเลือกเกรดเดิมไว้ ไม่ใช่การเปลี่ยน)
  const changed = courses.filter((c) => chosen[c.code] && chosen[c.code] !== c.real);

  const save = () => {
    // AlertDialogAction เป็นแค่ Button ไม่ปิด dialog เอง
    setConfirming(false);
    try {
      const r = saveGrades(doc, curriculum, student, term, chosen);
      savePlan(r.doc);
      // บันทึกแล้วล้างของเทอมนี้: วิชาเปลี่ยนเป็นผ่าน/ตก/ถอน ไม่ใช่ "ถ้า" อีกต่อไป
      setPredictions((p) => ({ ...p, [term]: {} }));
      toast.success(`บันทึกเกรด ${r.saved.length} วิชาลงผังวิชาแล้ว`, {
        description: r.skipped.length ? `ไม่ได้บันทึก ${r.skipped.join(", ")} เพราะไม่ได้อยู่ในกล่องของผัง` : undefined,
        action: { label: "ดูผังวิชา", onClick: () => router.push("/") },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    }
  };

  const delta = result.gpaxAfter != null && result.gpaxNow != null ? result.gpaxAfter - result.gpaxNow : null;

  return (
    <section className="grid gap-6" aria-labelledby="grades-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h2 id="grades-title" className="font-heading text-2xl font-medium">คาดการณ์เกรด</h2>
          <p className="text-sm text-pretty text-muted-foreground">
            ใส่เกรดที่คิดว่าจะได้ แล้วดู GPA เทอมนั้นกับ GPAX หลังจบเทอม ได้เกรดจริงแล้วกดบันทึกลงผังวิชาได้
          </p>
        </div>
        <TermSelect id="grades-term" terms={terms} value={term} entryYear={doc.base.entryYear} onChange={setPicked} />
      </div>

      {/* ผลอยู่บนรายการวิชา: เปลี่ยนเกรดแล้วเห็นตัวเลขขยับทันทีโดยไม่ต้องเลื่อนกลับขึ้นไป (aria-live บอกผู้ใช้ screen reader) */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-live="polite">
        <Result
          label={`GPA เทอม ${term}`}
          value={fmt(result.term?.gpa)}
          // บอกทั้งสองตัวเลข: ผู้ใช้เห็นหน่วยกิตน้อยกว่าที่ลงแล้วเข้าใจว่าเว็บดึงหน่วยกิตมาผิด
          note={
            <>
              {result.term ? `คิดจาก ${result.term.credits} ใน ${termCredits} หน่วยกิตที่ลง` : "ยังไม่มีเกรดที่นำมาคิด GPA"}
              <span className="block">ไม่นำวิชาที่ได้ S/U/W มาคิด</span>
            </>
          }
          accent
          // จอเล็ก: GPA เทอมเต็มแถว อีกสองใบอยู่คู่กัน ไม่งั้นผลสามใบกินทั้งจอก่อนถึงรายการวิชา
          className="col-span-2 sm:col-span-1"
        />
        <Result
          label="GPAX หลังจบเทอมนี้"
          value={fmt(result.gpaxAfter)}
          note={
            <span className="inline-flex items-center gap-1">
              ตอนนี้ {fmt(result.gpaxNow)}
              {delta != null && Math.abs(delta) >= 0.005 && (
                <span className={cn("inline-flex items-center font-medium", delta > 0 ? "text-pass" : "text-destructive")}>
                  {delta > 0 ? <ArrowUpIcon className="size-3.5" aria-hidden /> : <ArrowDownIcon className="size-3.5" aria-hidden />}
                  <span className="sr-only">{delta > 0 ? "เพิ่มขึ้น" : "ลดลง"}</span>
                  {Math.abs(delta).toFixed(2)}
                </span>
              )}
            </span>
          }
        />
        <Result
          label="หน่วยกิตสะสม"
          value={`${result.earnedAfter}`}
          unit={`/${curriculum.totalCredits}`}
          note={`ตอนนี้ ${result.earnedNow} หน่วยกิต`}
        />
      </dl>

      {earlier.length > 0 && (
        <p className="flex gap-2 rounded-2xl bg-muted px-4 py-3 text-sm text-pretty">
          <InfoIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>
            GPAX นี้ยังไม่รวม {earlier.map((u) => `${u.term} (${u.count} วิชา)`).join(", ")} ที่ยังไม่ได้ใส่เกรด
            — เลือกเทอมนั้นแล้วใส่เกรดก่อนจะได้ตัวเลขที่ครบ
          </span>
        </p>
      )}

      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-medium">
            {courses.length} วิชา · ใส่แล้ว {filled.length}
          </h3>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              // ล้าง = กลับไปเกรดจริง/ยังไม่ใส่ จึงกดได้เมื่อมีเกรดที่ใส่เองอยู่
              disabled={Object.keys(chosen).length === 0}
              onClick={() => setPredictions((p) => ({ ...p, [term]: {} }))}
            >
              <RotateCcwIcon />
              ล้าง
            </Button>
            {/* ใส่บางวิชาก็บันทึกได้ วิชาที่ไม่ได้ใส่คงสถานะเดิม */}
            <Button size="sm" disabled={changed.length === 0} onClick={() => setConfirming(true)}>
              <SaveIcon />
              บันทึกลงผังวิชา
            </Button>
          </div>
        </div>
        <ul className="grid gap-3">
          {courses.map((c) => (
            <li key={c.code} className="grid gap-3 rounded-2xl border bg-card p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
              <div className="grid gap-0.5">
                <p className="leading-snug font-medium">
                  <span className="font-chart font-semibold">{c.code}</span> {c.name}
                </p>
                <p className="text-sm text-muted-foreground">
                  {c.credits} หน่วยกิต · {STATUS_LABEL[c.status]}
                  {c.real && ` · เกรดจริง ${c.real}`}
                </p>
              </div>
              <ToggleGroup
                variant="outline"
                spacing={1}
                // จอเล็ก 11 ปุ่มไม่พอแถวเดียว ให้ขึ้นบรรทัดใหม่แทนการเลื่อนแนวนอน
                className="w-full flex-wrap lg:w-auto"
                value={gradeFor(predictions, term, c) ? [gradeFor(predictions, term, c)!] : []}
                // กดปุ่มที่เลือกอยู่ซ้ำ = ล้างเกรดที่ใส่ (วิชาที่มีเกรดจริงกลับไปเกรดจริง)
                onValueChange={(v) => setGrade(c.code, (v[0] as Grade | undefined) ?? null)}
                aria-label={`เกรดที่คาดว่าจะได้ ${c.code} ${c.name}`}
              >
                {PREDICT_GRADES.map((g) => (
                  <ToggleGroupItem
                    key={g}
                    value={g}
                    className={cn(
                      "h-11 min-w-11 font-chart sm:h-9 sm:min-w-10",
                      "aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground",
                    )}
                  >
                    {g}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </li>
          ))}
        </ul>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>บันทึกเกรด {changed.length} วิชาลงผังวิชา?</AlertDialogTitle>
            <AlertDialogDescription>
              วิชาเหล่านี้ในเทอม {term} จะเป็นผ่าน ตก หรือถอน ตามเกรดที่ใส่ และนับใน GPAX จริง
              {changed.some((c) => c.real) && " วิชาที่มีเกรดอยู่แล้วจะถูกแก้เป็นเกรดใหม่"} · แก้กลับได้ที่หน้าผังวิชา
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="grid gap-1 text-sm">
            {changed.map((c) => (
              <li key={c.code} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  <span className="font-chart">{c.code}</span> {c.name}
                </span>
                <span className="font-chart font-semibold">
                  {c.real && <span className="font-normal text-muted-foreground">{c.real} → </span>}
                  {chosen[c.code]}
                </span>
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction onClick={save}>บันทึก</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function Result({
  label,
  value,
  unit,
  note,
  accent,
  className,
}: {
  label: string;
  value: string;
  unit?: string;
  note: React.ReactNode;
  accent?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid min-w-0 content-start gap-1 rounded-3xl p-4 shadow-float sm:p-5",
        accent ? "bg-primary text-primary-foreground" : "bg-card",
        className,
      )}
    >
      {/* dt ต้องมาก่อน dd ตาม HTML ลำดับนี้ตรงกับที่ตาอ่านอยู่แล้ว */}
      <dt className={cn("text-sm", accent ? "text-primary-foreground/80" : "text-muted-foreground")}>{label}</dt>
      <dd className="font-heading text-3xl leading-tight font-semibold tabular-nums sm:text-4xl">
        {value}
        {unit && <span className={cn("text-lg font-medium", accent ? "text-primary-foreground/80" : "text-muted-foreground")}>{unit}</span>}
      </dd>
      <dd className={cn("text-sm", accent ? "text-primary-foreground/80" : "text-muted-foreground")}>{note}</dd>
    </div>
  );
}
