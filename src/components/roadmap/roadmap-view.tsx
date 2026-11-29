"use client";

import { useState, type Ref } from "react";
import { toast } from "sonner";
import type { ChartModel, SlotInfo } from "@/lib/plan/build";
import { RoadmapChart } from "./roadmap-chart";
import { SlotSheet, type SlotActions } from "./slot-sheet";
import { TermStatusDialog } from "./term-status-dialog";

export function RoadmapView({
  model,
  actions,
  svgRef,
}: {
  model: ChartModel;
  actions: SlotActions;
  /** ให้ปุ่มบันทึก PNG เข้าถึง SVG ของผัง */
  svgRef?: Ref<SVGSVGElement>;
}) {
  const [info, setInfo] = useState<SlotInfo | null>(null);
  const [open, setOpen] = useState(false);
  const [colIndex, setColIndex] = useState<number | null>(null);
  const [colOpen, setColOpen] = useState(false);

  // แผนเปลี่ยนแล้ว (บันทึกจากแผง/แท็บอื่น) ให้แผงที่เปิดอยู่ใช้ข้อมูลล่าสุดของช่องเดิม
  const current = info ? (model.nodes.find((n) => n.id === info.slotId)?.info ?? info) : null;

  // กล่องจริงของคอลัมน์ (ไม่รวมกล่องจางที่บอกว่าย้ายไปไหน) — คำนวณจาก model ล่าสุดทุกครั้ง
  const column = colIndex !== null ? (model.columns[colIndex] ?? null) : null;
  const colSlots = colIndex !== null ? model.nodes.filter((n) => n.col === colIndex && !n.ghost && n.info).map((n) => n.info!) : [];

  return (
    <>
      {/* ผังกว้างกว่าจอมือถือ ให้เลื่อนแนวนอนในกล่องตัวเอง ไม่ดันทั้งหน้า */}
      <div className="overflow-x-auto overscroll-x-contain rounded-3xl bg-card shadow-float">
        <RoadmapChart
          ref={svgRef}
          model={model}
          onSelectSlot={(i) => {
            setInfo(i);
            setOpen(true);
          }}
          onSelectColumn={(i) => {
            setColIndex(i);
            setColOpen(true);
          }}
        />
      </div>
      {/* ไม่ล้าง info ตอนปิด ให้เนื้อหาอยู่ครบระหว่าง animation ปิดแผง */}
      <SlotSheet
        info={current}
        open={open}
        onOpenChange={setOpen}
        usedCodes={model.usedCodes}
        termOptions={model.termOptions}
        actions={actions}
      />
      {/* key: เปิดคอลัมน์ใหม่แล้วตัวเลือกเริ่มใหม่ตามคอลัมน์นั้น */}
      <TermStatusDialog
        key={colIndex ?? -1}
        column={column}
        slots={colSlots}
        open={colOpen}
        onOpenChange={setColOpen}
        onApply={(target) => {
          if (!column) return;
          try {
            const n = actions.term(colSlots, column.academic, target);
            toast.success(`เปลี่ยนสถานะ ${n} วิชาในเทอม ${column.academic} แล้ว`);
            setColOpen(false);
          } catch (e) {
            toast.error((e as Error).message || "บันทึกไม่สำเร็จ");
          }
        }}
      />
    </>
  );
}
