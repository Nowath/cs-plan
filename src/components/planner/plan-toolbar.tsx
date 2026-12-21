"use client";

import { useRef, useState } from "react";
import { FileDownIcon, FileUpIcon, Settings2Icon } from "lucide-react";
import { toast } from "sonner";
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { curriculumFor } from "@/data";
import { changeEntryYear, switchTemplate } from "@/lib/plan/doc";
import { exportPlanFile, readPlanFile } from "@/lib/plan/file";
import { savePlan } from "@/lib/plan/store";
import type { PlanDoc } from "@/types/plan";
import { ShareButton } from "./share-dialog";
import { TemplateFields } from "./template-fields";

// การกระทำระดับ "ทั้งแผน" อยู่ในแผงข้อมูลแผน ใช้ได้จากทุกหน้า (ผัง/ตารางเรียน)

/** นำเข้า/ส่งออก .json — นำเข้าต้องยืนยันก่อน เพราะแทนแผนในเบราว์เซอร์ทั้งหมด */
export function PlanFileActions({ doc }: { doc: PlanDoc }) {
  const fileRef = useRef<HTMLInputElement>(null);
  // ไฟล์ที่เลือกแล้วรอยืนยันว่าจะทับแผนปัจจุบัน
  const [pending, setPending] = useState<PlanDoc | null>(null);

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPending(await readPlanFile(file));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <ShareButton doc={doc} />
        <Button variant="outline" onClick={() => fileRef.current?.click()}>
          <FileUpIcon />
          นำเข้า .json
        </Button>
        <Button variant="outline" onClick={() => exportPlanFile(doc)}>
          <FileDownIcon />
          ส่งออก .json
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            pickFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>แทนแผนปัจจุบันด้วยไฟล์นี้?</AlertDialogTitle>
            <AlertDialogDescription>
              แผนที่อยู่ในเบราว์เซอร์ตอนนี้จะถูกแทนทั้งหมด ถ้ายังไม่ได้ส่งออกไว้ ให้กดยกเลิกแล้วส่งออก .json ก่อน
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                savePlan(pending);
                setPending(null);
                toast.success("นำเข้าแผนแล้ว");
              }}
            >
              แทนแผน
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** ปุ่มไอคอนเปิดหน้าต่างเปลี่ยนแผน/ปีที่เข้า (+ ล้างแผน) */
export function PlanSettingsButton({ doc }: { doc: PlanDoc }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <>
      <Button
        variant="ghost"
        size="icon-lg"
        className="size-11 lg:size-9"
        onClick={() => setSettingsOpen(true)}
        aria-label="เปลี่ยนแผนการเรียน"
        title="เปลี่ยนแผนการเรียน"
      >
        <Settings2Icon className="size-5" />
      </Button>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="sm:max-w-lg">
          {/* key: เปิดใหม่ทุกครั้งเริ่มจากค่าปัจจุบัน ไม่ใช่ค่าที่เลือกค้างจากครั้งก่อน */}
          {settingsOpen && (
            <PlanSettings
              key={doc.updatedAt}
              doc={doc}
              onDone={() => setSettingsOpen(false)}
              onReset={() => setConfirmReset(true)}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>ล้างแผนทั้งหมด?</AlertDialogTitle>
            <AlertDialogDescription>
              เกรด วิชาที่เติม ตอนเรียนที่เลือก และการย้ายช่องทั้งหมดในเบราว์เซอร์นี้จะหาย แล้วกลับไปหน้าเลือกแผน
              ย้อนกลับไม่ได้ ถ้าอยากเก็บไว้ ให้ส่งออก .json ก่อน
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmReset(false);
                setSettingsOpen(false);
                savePlan(null);
              }}
            >
              ล้างแผน
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function PlanSettings({ doc, onDone, onReset }: { doc: PlanDoc; onDone: () => void; onReset: () => void }) {
  const [choice, setChoice] = useState({ curriculumId: doc.base.curriculumId, entryYear: doc.base.entryYear });
  const changedYear = choice.entryYear !== doc.base.entryYear;
  const hasHistory = doc.base.enrollments.length > 0 || Object.keys(doc.edits.status).length > 0 || !!doc.edits.history?.length;
  // ค่าเริ่มต้นเลื่อนตาม: เหตุที่คนมาแก้ปีที่เข้าส่วนใหญ่คือเลือกผิดตอนเริ่ม แล้วกรอกผ่านผังไปแล้ว (กล่องควรอยู่ที่เดิม)
  const [moveRecords, setMoveRecords] = useState(true);

  const apply = () => {
    let next = doc;
    let dropped = 0;
    if (choice.curriculumId !== doc.base.curriculumId) {
      ({ doc: next, dropped } = switchTemplate(doc, curriculumFor(choice.curriculumId)));
    }
    if (changedYear) next = changeEntryYear(next, choice.entryYear, moveRecords);
    savePlan({ ...next, updatedAt: new Date().toISOString() });
    toast.success(dropped ? `เปลี่ยนแผนแล้ว (${dropped} รายการไม่มีช่องในแผนใหม่ แต่ยังนับ GPA)` : "บันทึกแล้ว");
    onDone();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="font-heading font-medium">แผนการเรียน</DialogTitle>
        <DialogDescription>เปลี่ยนแผนแล้วประวัติการเรียนยังอยู่ครบ วิชาที่ไม่มีช่องในแผนใหม่จะไม่แสดงในผังแต่ยังนับ GPA</DialogDescription>
      </DialogHeader>
      {/* การ์ดแผน 6 ใบบนมือถือสูงเกินจอ → ให้ส่วนนี้เลื่อนเอง ปุ่มบันทึกจะได้อยู่ในจอตลอด */}
      <DialogBody className="grid gap-4">
        <TemplateFields curriculumId={choice.curriculumId} entryYear={choice.entryYear} onChange={setChoice} />
        {changedYear && hasHistory && (
          <div className="flex items-start gap-3 rounded-xl border p-3">
            <Switch id="move-records" checked={moveRecords} onCheckedChange={setMoveRecords} className="mt-0.5" />
            <Label htmlFor="move-records" className="grid gap-1 leading-snug font-normal">
              <span className="font-medium">เลื่อนปีของวิชาที่ลงไว้ตามด้วย</span>
              <span className="text-sm text-muted-foreground">
                {moveRecords
                  ? "วิชาที่กรอกไว้อยู่ชั้นปีและเทอมเดิมในผัง แต่ปีการศึกษาเปลี่ยนตาม — เลือกแบบนี้ถ้าตั้งปีที่เข้าผิดตั้งแต่แรก"
                  : "วิชาที่กรอกไว้คงปีการศึกษาเดิม จึงย้ายคอลัมน์ในผังตามปีที่เข้าใหม่ — เลือกแบบนี้ถ้าข้อมูลนำเข้ามาจากใบเกรดจริง"}
              </span>
            </Label>
          </div>
        )}
      </DialogBody>
      <DialogFooter className="flex-wrap gap-2 sm:justify-between">
        <Button variant="ghost" className="text-destructive" onClick={onReset}>
          ล้างแผนทั้งหมด
        </Button>
        <Button onClick={apply}>บันทึก</Button>
      </DialogFooter>
    </>
  );
}
