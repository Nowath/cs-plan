"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { ChartColumn, SlotInfo } from "@/lib/plan/build";
import { STATUS_LABEL } from "@/lib/plan/labels";
import { planTermStatus, type TermTarget } from "@/lib/plan/term-status";
import { cn } from "@/lib/utils";

// หน้าต่างตั้งสถานะทั้งเทอม (กดหัวคอลัมน์ในผัง) — ให้เห็นก่อนว่ากล่องไหนจะเปลี่ยน ไหนข้าม แล้วค่อยบันทึก

const TARGETS: { value: TermTarget; label: string; hint: string }[] = [
  { value: "enrolled", label: "กำลังเรียน", hint: "เทอมที่ลงทะเบียนแล้ว" },
  { value: "planned", label: "วางแผนไว้", hint: "เทอมที่จะลงข้างหน้า" },
  { value: "none", label: "ล้างสถานะ", hint: "เอากำลังเรียน/วางแผนออก วิชาที่เติมไว้ยังอยู่" },
  { value: "all", label: "ล้างหมด", hint: "เอาทุกสถานะออกรวมเกรด วิชาที่เติมไว้ยังอยู่" },
];

/** ล้างหมดได้ผลเป็น "ยังไม่ได้ลง" เหมือนล้างสถานะ ต่างกันแค่ว่ารวมกล่องที่มีเกรด */
const resultLabel = (t: TermTarget) => STATUS_LABEL[t === "all" ? "none" : t];

export function TermStatusDialog({
  column,
  slots,
  open,
  onOpenChange,
  onApply,
}: {
  column: ChartColumn | null;
  slots: SlotInfo[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (target: TermTarget) => void;
}) {
  // ค่าตั้งต้นตามตำแหน่งเทอม: คอลัมน์ "ตอนนี้" → กำลังเรียน · ที่เหลือ → วางแผนไว้ (ส่วนใหญ่ใช้กับเทอมข้างหน้า)
  const [target, setTarget] = useState<TermTarget>(column?.isNow ? "enrolled" : "planned");
  if (!column) return null;
  const plan = planTermStatus(slots, column.academic, target);
  const changing = new Set(plan.change.map((s) => s.slotId));
  // เกรดจริงที่จะหาย (ผ่าน/ตก/ถอน) — ต้องเตือนก่อนกด เพราะเป็นการลบข้อมูลไม่ใช่แค่เปลี่ยนแผน
  const losingGrades = plan.change.filter((s) => s.current?.grade).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading font-medium">
            ตั้งสถานะทั้งเทอม · {column.label}
          </DialogTitle>
          <DialogDescription>
            ทุกวิชาในคอลัมน์ {column.academic} จะเป็นสถานะเดียวกัน
            {target === "all" ? " รวมวิชาที่มีเกรดแล้วด้วย" : " วิชาที่ผ่านแล้วไม่ถูกเปลี่ยน"}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-4">
          <RadioGroup
            value={target}
            onValueChange={(v) => setTarget(v as TermTarget)}
            className="grid gap-2 sm:grid-cols-2"
            aria-label="สถานะที่จะตั้ง"
          >
            {TARGETS.map((t) => (
              <Label
                key={t.value}
                className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 font-normal has-data-checked:border-primary has-data-checked:bg-primary/5"
              >
                <RadioGroupItem value={t.value} className="mt-0.5" />
                <span className="grid gap-0.5 leading-snug">
                  <span className="font-medium">{t.label}</span>
                  <span className="text-xs leading-normal text-muted-foreground">{t.hint}</span>
                </span>
              </Label>
            ))}
          </RadioGroup>

          <ul className="grid gap-1.5 text-sm" aria-label="วิชาในเทอมนี้">
            {slots.map((s) => {
              const name = s.current?.name ?? s.held?.name ?? s.slotName;
              const code = s.current?.code ?? s.held?.code ?? s.code;
              const now = s.current ? STATUS_LABEL[s.current.status] : "ยังไม่ได้ลง";
              const why = changing.has(s.slotId)
                ? null
                : plan.graded.includes(s)
                  ? "ผ่านแล้ว ไม่เปลี่ยน"
                  : plan.empty.includes(s)
                    ? "ยังไม่ได้เติมวิชา"
                    : "เป็นอยู่แล้ว";
              return (
                <li key={s.slotId} className={cn("flex items-baseline justify-between gap-3", why && "text-muted-foreground")}>
                  <span className="min-w-0 truncate">
                    {code && <span className="font-chart font-semibold">{code} </span>}
                    {name}
                  </span>
                  <span className="shrink-0 text-xs">
                    {why ?? (
                      <>
                        {now} → <span className="font-medium text-primary">{resultLabel(target)}</span>
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>

          {losingGrades > 0 && (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-pretty">
              เกรด {losingGrades} วิชาของเทอมนี้จะถูกลบ (GPA/GPAX คำนวณใหม่) · ถ้าเกรดมาจากไฟล์ที่นำเข้า
              กด &ldquo;คืนค่าเดิม&rdquo; ที่กล่องเพื่อเอากลับได้ ถ้ากรอกจากเว็บจะหายถาวร
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>ยกเลิก</Button>
          <Button
            variant={losingGrades > 0 ? "destructive" : "default"}
            disabled={plan.change.length === 0}
            onClick={() => onApply(target)}
          >
            {target === "all" ? "ล้าง" : "เปลี่ยน"} {plan.change.length} วิชา
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
