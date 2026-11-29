import { useEffect, useState } from "react";
import type { CourseSchedule } from "@/lib/cugetreg";

// เวลาเรียน/วันสอบของวิชาในเทอมหนึ่ง ผ่าน /api/sections
// เทอมหรือรายวิชาเปลี่ยน → ยกเลิก request เก่า กันผลของเทอมก่อนมาทับ

export type SchedulesResult = {
  key: string;
  /** เทอมที่ใช้ข้อมูลจริง (ถอยไปปีก่อนถ้าเทอมที่ขอยังไม่ประกาศ) · null = CuGetReg ไม่มีข้อมูลเลย */
  term: string | null;
  courses: Record<string, CourseSchedule | null>;
};

export function useSchedules(term: string | null, codes: string[]) {
  const key = term && codes.length ? `${term}|${codes.join(",")}` : "";
  const [data, setData] = useState<SchedulesResult | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) return;
    const [t, list] = key.split("|");
    const ac = new AbortController();
    fetch(`/api/sections?${new URLSearchParams({ term: t, codes: list })}`, { signal: ac.signal })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "โหลดตารางเรียนไม่สำเร็จ");
        setData({ key, term: body.term, courses: body.courses });
        setError(null);
      })
      .catch((e: Error) => {
        if (!ac.signal.aborted) setError({ key, message: e.message });
      });
    return () => ac.abort();
  }, [key, attempt]);

  const currentError = error?.key === key ? error.message : null;
  const current = data?.key === key ? data : null;
  return {
    data: current,
    loading: !!key && !current && !currentError,
    error: currentError,
    retry: () => {
      setError(null);
      setAttempt((n) => n + 1);
    },
  };
}
