"use client";

import { useId, useState } from "react";
import { CalendarIcon, ImageIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadBlob } from "@/lib/download";
import { buildIcs, type IcsCourse } from "@/lib/plan/ics";
import type { AcademicTerm } from "@/types/plan";

// ดาวน์โหลดตารางเรียน: รูป PNG (ส่งเพื่อน/ตั้งวอลเปเปอร์) หรือไฟล์ปฏิทิน .ics (นำเข้า Google/Apple Calendar)
// .ics ต้องรู้ช่วงวันเรียน ซึ่งแอปไม่มีปฏิทินการศึกษา จึงให้ผู้ใช้ใส่เอง · วันสุดท้ายเดาให้จากวันสอบปลายภาคถ้าเชื่อถือได้

export function DownloadDialog({
  open,
  onOpenChange,
  term,
  courses,
  examsReliable,
  defaultEnd,
  onPng,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  term: AcademicTerm;
  courses: IcsCourse[];
  /** วันสอบเป็นของเทอมนี้จริง (ไม่ใช่ข้อมูลปีก่อนที่ใช้แทน) */
  examsReliable: boolean;
  /** "YYYY-MM-DD" หรือ "" */
  defaultEnd: string;
  onPng: () => Promise<void>;
}) {
  const id = useId();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState(defaultEnd);
  const [busy, setBusy] = useState(false);
  const unpicked = courses.filter((c) => c.schedule && !c.section).map((c) => c.code);
  const badRange = !!start && !!end && end < start;

  const png = async () => {
    setBusy(true);
    try {
      await onPng();
    } catch (e) {
      toast.error((e as Error).message || "บันทึกรูปไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  const ics = () => {
    const { ics, classes, exams } = buildIcs({ term, courses, range: { start, end }, exams: examsReliable, now: new Date() });
    if (classes + exams === 0) {
      toast.error("ไม่มีคาบเรียนหรือวันสอบให้ใส่ในปฏิทิน");
      return;
    }
    downloadBlob(new Blob([ics], { type: "text/calendar;charset=utf-8" }), `owlplan-${term.replace("/", "-")}.ics`);
    toast.success(`ส่งออก ${classes} คาบเรียน${exams ? ` + ${exams} วันสอบ` : ""}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading font-medium">ดาวน์โหลดตารางเรียน · {term}</DialogTitle>
          <DialogDescription>
            {unpicked.length > 0
              ? `ยังไม่ได้เลือกตอนเรียน ${unpicked.join(", ")} — วิชานั้นจะไม่อยู่ในไฟล์`
              : "เลือกได้ว่าจะเอาเป็นรูปหรือไฟล์ปฏิทิน"}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-4">
          <section className="grid gap-3 rounded-xl border p-4">
            <div className="grid gap-0.5">
              <h3 className="font-medium">รูปภาพ (PNG)</h3>
              <p className="text-sm text-muted-foreground">ตารางรายสัปดาห์ ธีมสว่าง เอาไปตั้งวอลเปเปอร์หรือส่งต่อได้</p>
            </div>
            <Button variant="outline" className="justify-self-start" onClick={png} disabled={busy} aria-busy={busy}>
              {busy ? <Loader2Icon className="animate-spin" /> : <ImageIcon />}
              บันทึกเป็น PNG
            </Button>
          </section>

          <section className="grid gap-3 rounded-xl border p-4">
            <div className="grid gap-0.5">
              <h3 className="font-medium">ปฏิทิน (.ics)</h3>
              <p className="text-sm text-pretty text-muted-foreground">
                นำเข้า Google Calendar หรือ Apple Calendar ได้ คาบเรียนซ้ำทุกสัปดาห์ในช่วงวันที่ใส่
                {examsReliable ? " พร้อมวันสอบกลางภาค/ปลายภาค" : " (ไม่ใส่วันสอบ เพราะเทอมนี้ยังใช้ข้อมูลของปีก่อน)"}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-start`}>วันเปิดเทอม</Label>
                <Input id={`${id}-start`} type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-end`}>วันเรียนวันสุดท้าย</Label>
                <Input
                  id={`${id}-end`}
                  type="date"
                  value={end}
                  min={start || undefined}
                  onChange={(e) => setEnd(e.target.value)}
                  aria-invalid={badRange || undefined}
                />
              </div>
            </div>
            <p className={badRange ? "text-sm text-destructive" : "text-xs text-pretty text-muted-foreground"}>
              {badRange
                ? "วันเรียนวันสุดท้ายต้องไม่ก่อนวันเปิดเทอม"
                : `ดูวันจากปฏิทินการศึกษาของจุฬาฯ${defaultEnd ? " · วันสุดท้ายตั้งให้เป็นวันก่อนสอบปลายภาควิชาแรก" : ""} · สัปดาห์สอบกลางภาคและวันหยุดยังมีคาบอยู่ ลบในปฏิทินเองได้`}
            </p>
            <Button className="justify-self-start" onClick={ics} disabled={!start || !end || badRange}>
              <CalendarIcon />
              ดาวน์โหลด .ics
            </Button>
          </section>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
