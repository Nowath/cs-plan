"use client";

import { useMemo, useRef, useState } from "react";
import { DownloadIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Legend } from "@/components/roadmap/legend";
import { RoadmapView } from "@/components/roadmap/roadmap-view";
import type { SlotActions } from "@/components/roadmap/slot-sheet";
import { PlanShell, type PlanContext } from "@/components/shell/plan-shell";
import { Button } from "@/components/ui/button";
import { buildChart, summarize } from "@/lib/plan/build";
import { setFill, setMove, setSplit, setStatus, splitLeft } from "@/lib/plan/doc";
import { isSplittable, withSplits } from "@/lib/plan/split";
import { savePlan } from "@/lib/plan/store";
import { applyTermStatus } from "@/lib/plan/term-status";
import { toPlan } from "@/lib/plan/terms";

// หน้าผังวิชา (/) — ผัง dependency + สถานะของนิสิต อยู่ในพื้นที่หลักของ PlanShell

export function PlannerApp() {
  return <PlanShell>{(ctx) => <RoadmapPage {...ctx} />}</PlanShell>;
}

function RoadmapPage({ doc, curriculum, template, student }: PlanContext) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [exporting, setExporting] = useState(false);

  const model = useMemo(
    () => buildChart(curriculum, student, { edits: doc.edits, base: doc.base }),
    [curriculum, student, doc.edits, doc.base],
  );
  const categories = useMemo(() => [...new Set(curriculum.slots.map((s) => s.category))], [curriculum]);

  const actions: SlotActions = {
    fill: (slotId, course) => {
      const next = setFill(doc, curriculum, slotId, course);
      savePlan(next);
      const rootId = curriculum.slots.find((s) => s.id === slotId)?.split?.rootId ?? slotId;
      const root = withSplits(template.curriculum, next.edits.splits).slots.find((s) => s.id === rootId);
      return root && isSplittable(root) ? splitLeft(next, root) : 0;
    },
    status: (slotId, edit) => savePlan(setStatus(doc, curriculum, slotId, edit)),
    move: (slotId, term) => {
      const to = term ? toPlan(term, doc.base.entryYear) : null;
      if (term && !to) throw new Error("เทอมนี้อยู่นอก 4 ปีของหลักสูตร");
      savePlan(setMove(doc, curriculum, slotId, to));
    },
    split: (rootId, parts) => savePlan(setSplit(doc, curriculum, rootId, parts)),
    term: (slots, term, target) => {
      const r = applyTermStatus(doc, curriculum, slots, term, target);
      if (r.changed) savePlan(r.doc);
      return r.changed;
    },
  };

  const savePng = async () => {
    if (!svgRef.current) return;
    setExporting(true);
    try {
      // โหลดโค้ด export ตอนกดเท่านั้น ไม่ถ่วงการโหลดหน้าครั้งแรก
      const { exportChartPng } = await import("@/lib/export-png");
      const stats = summarize(student);
      const yy = String(doc.base.entryYear).slice(-2);
      const now = new Date();
      const dateTh = now.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
      const summary = [
        `ผ่านแล้ว ${stats.earned}/${curriculum.totalCredits} หน่วยกิต`,
        stats.gpax != null ? `GPAX ${stats.gpax.toFixed(2)}` : null,
        `ข้อมูล ณ ${dateTh}`,
      ].filter(Boolean).join(" · ");
      await exportChartPng(svgRef.current, {
        filename: `owlplan-${yy}-${now.toISOString().slice(0, 10)}.png`,
        title: `OwlPlan · ${template.label} · รหัส ${yy}`,
        subtitle: summary,
      });
    } catch (e) {
      toast.error((e as Error).message || "บันทึกรูปไม่สำเร็จ");
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="grid gap-5" aria-labelledby="roadmap-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h2 id="roadmap-title" className="font-heading text-2xl font-medium">ผังวิชา</h2>
          <p className="text-sm text-pretty text-muted-foreground">
            ชี้หรือแตะกล่องเพื่อดูสายวิชาก่อน–หลัง แตะเพื่อแก้สถานะ เกรด เทอม หรือเติมวิชาในช่องว่าง · แตะหัวคอลัมน์เพื่อตั้งสถานะทั้งเทอม
          </p>
        </div>
        <Button variant="outline" onClick={savePng} disabled={exporting} aria-busy={exporting}>
          {exporting ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />}
          บันทึกเป็น PNG
        </Button>
      </div>

      <Legend categories={categories} />
      <RoadmapView model={model} actions={actions} svgRef={svgRef} />
      <p className="text-sm text-muted-foreground lg:hidden">ผังกว้างกว่าจอ เลื่อนซ้ายขวาในกรอบผังได้</p>
    </section>
  );
}
