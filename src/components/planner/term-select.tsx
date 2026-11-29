"use client";

import Link from "next/link";
import { CalendarXIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { termLabelTh, toPlan } from "@/lib/plan/terms";
import type { AcademicTerm } from "@/types/plan";

/** ตัวเลือกเทอมหัวหน้า (ตารางเรียน, คาดการณ์เกรด) — แสดงชั้นปีคู่กับปีการศึกษา คนจำ "ปี 2 เทอม 1" ได้ง่ายกว่า "2569/1" */
export function TermSelect({
  id,
  terms,
  value,
  entryYear,
  onChange,
}: {
  id: string;
  terms: AcademicTerm[];
  value: AcademicTerm;
  entryYear: number;
  onChange: (t: AcademicTerm) => void;
}) {
  const items = Object.fromEntries(
    terms.map((t) => {
      const p = toPlan(t, entryYear);
      return [t, p ? `${termLabelTh(p)} · ${t}` : t];
    }),
  );
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-sm text-muted-foreground">เทอม</Label>
      <Select items={items} value={value} onValueChange={(v) => v && onChange(v as AcademicTerm)}>
        <SelectTrigger id={id} className="w-64 max-w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {terms.map((t) => (
            <SelectItem key={t} value={t}>{items[t]}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** หน้าที่ทำงานกับเทอมที่กำลังเรียน/วางแผน แต่แผนยังไม่มีวิชาแบบนั้นเลย */
export function NoActiveTerms({ title }: { title: string }) {
  return (
    <section className="grid justify-items-center gap-4 rounded-3xl bg-card px-6 py-14 text-center shadow-float">
      <span className="grid size-14 place-items-center rounded-full bg-muted text-muted-foreground">
        <CalendarXIcon className="size-6" aria-hidden />
      </span>
      <div className="grid max-w-md gap-1.5">
        <h2 className="font-heading text-xl font-medium">{title}</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          ตั้งสถานะวิชาเป็น “กำลังเรียน” หรือ “วางแผนไว้” ในหน้าผังวิชาก่อน แล้ววิชาของเทอมนั้นจะมาอยู่ที่นี่
        </p>
      </div>
      <Button render={<Link href="/" />}>ไปที่ผังวิชา</Button>
    </section>
  );
}
