"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { curriculumFor, templateFor } from "@/data";
import { usePlan } from "@/hooks/use-plan";
import { applyEdits, summarize } from "@/lib/plan/build";
import { readSharedPlan } from "@/lib/plan/share";
import { withSplits } from "@/lib/plan/split";
import { savePlan } from "@/lib/plan/store";
import { yearNow } from "@/lib/plan/terms";
import type { PlanDoc } from "@/types/plan";

// ปลายทางของลิงก์/QR ที่แชร์มา: แสดงสรุปแผนก่อน แล้วให้ผู้ใช้กดรับเอง
// ไม่นำเข้าทันทีที่เปิด เพราะลิงก์มาจากใครก็ได้ และอาจทับแผนที่มีอยู่ในเครื่องนี้

type State = { status: "reading" } | { status: "error"; error: string } | { status: "ready"; doc: PlanDoc };

export function ImportApp() {
  const router = useRouter();
  const existing = usePlan();
  const [state, setState] = useState<State>({ status: "reading" });

  useEffect(() => {
    let alive = true;
    readSharedPlan(window.location.hash).then((res) => {
      if (alive) setState(res.ok ? { status: "ready", doc: res.doc } : { status: "error", error: res.error });
    });
    return () => {
      alive = false;
    };
  }, []);

  const accept = (doc: PlanDoc) => {
    savePlan(doc);
    toast.success("นำเข้าแผนแล้ว");
    // replace: ลิงก์ที่มีเกรดฝังอยู่ไม่ค้างในประวัติย้อนกลับ
    router.replace("/");
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-canvas p-4">
      <Card className="w-full max-w-md shadow-float">
        <CardHeader>
          <Logo className="mb-2 size-10" />
          <CardTitle className="font-heading text-xl font-medium">รับแผนการเรียนที่แชร์มา</CardTitle>
          <CardDescription className="text-pretty">
            แผนจะถูกคัดลอกมาเก็บในเบราว์เซอร์นี้ แก้ที่เครื่องนี้แล้วเครื่องเดิมไม่เปลี่ยนตาม
          </CardDescription>
        </CardHeader>

        <CardContent>
          {state.status === "reading" ? (
            <div className="grid gap-3" aria-busy="true">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-5 w-2/3" />
            </div>
          ) : state.status === "error" ? (
            <p role="alert" className="text-sm text-pretty text-destructive">
              {state.error}
            </p>
          ) : (
            <PlanSummary doc={state.doc} />
          )}
          {state.status === "ready" && existing && (
            <p className="mt-4 rounded-xl border border-destructive/30 p-3 text-sm text-pretty">
              เบราว์เซอร์นี้มีแผนอยู่แล้ว ถ้ารับแผนนี้ แผนเดิมจะถูกแทนทั้งหมด ถ้ายังอยากเก็บไว้ ให้กลับไปส่งออก .json ก่อน
            </p>
          )}
        </CardContent>

        <CardFooter className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" render={<Link href="/" />} nativeButton={false}>
            {state.status === "error" ? "ไปหน้าแรก" : "ยกเลิก"}
          </Button>
          {state.status === "ready" && (
            <Button variant={existing ? "destructive" : "default"} onClick={() => accept(state.doc)}>
              {existing ? "แทนแผนเดิมด้วยแผนนี้" : "ใช้แผนนี้"}
            </Button>
          )}
        </CardFooter>
      </Card>
    </div>
  );
}

function PlanSummary({ doc }: { doc: PlanDoc }) {
  const { template, sum, counts } = useMemo(() => {
    const curriculum = withSplits(curriculumFor(doc.base.curriculumId), doc.edits.splits);
    const student = applyEdits(doc.base, doc.edits, curriculum);
    const by = (s: string) => student.enrollments.filter((e) => e.status === s).length;
    return {
      template: templateFor(doc.base.curriculumId)!,
      sum: summarize(student),
      counts: { passed: by("passed"), current: by("enrolled") + by("planned") },
    };
  }, [doc]);
  const year = yearNow(doc.base.entryYear);

  const rows: [string, string][] = [
    ["แผน", template.label],
    ["ปีที่เข้า", `${doc.base.entryYear}${year >= 1 && year <= 4 ? ` (ตอนนี้ปี ${year})` : ""}`],
    ["ผ่านแล้ว", `${counts.passed} วิชา · ${sum.earned} หน่วยกิต`],
    ["GPAX", sum.gpax?.toFixed(2) ?? "ยังไม่มีเกรด"],
    ["กำลังเรียน/วางแผน", `${counts.current} วิชา`],
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
