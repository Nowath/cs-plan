"use client";

import { useEffect, useState } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { DayCode } from "@/lib/cugetreg";
import { DAY_LABEL, DAY_SHORT } from "@/lib/plan/labels";
import type { Block, Timetable as TimetableModel } from "@/lib/plan/schedule";
import { cn } from "@/lib/utils";

// ตารางเรียนรายสัปดาห์แบบ timeline (แถว = วัน, แกนนอน = เวลา — ผู้ใช้เลือกคงโครงนี้ตอน redesign รอบสอง)
// แต่ละวันเป็นแถบพื้นสลับ (แยกแถวด้วยพื้น ไม่ใช่เส้น) · เส้นชั่วโมงแนวตั้งจางๆ · ป้ายเวลาชิดขวาของเส้น
// คาบเรียนเป็นการ์ดพื้นอ่อนสีวิชา + กรอบบาง ตัวหนังสือเข้มอมสี (.tt-bar) หัวเป็นชื่อวิชา บรรทัดล่างตึก/ห้อง
// เส้นแดง "ตอนนี้" อยู่เฉพาะแถวของวันนี้ (ตารางเป็นรายสัปดาห์ ลากทุกแถวจะทำให้เข้าใจผิด)
// คาบที่เวลาซ้อนกันอยู่คนละแถวย่อย (lane) ของวันเดียวกัน และมีกรอบเตือน

const LANE = 60; // ความสูงต่อแถวย่อย (px)
const INSET = 6; // ระยะการ์ดคาบจากขอบแถบวัน — แถบวัน rounded-xl (~20px) − 6 ≈ rounded-lg ของการ์ด (มุมซ้อนขนานกัน)
const BAR_H = LANE - INSET * 2; // 48px พอสำหรับข้อความ 2 บรรทัด

// กว้างขั้นต่ำให้คาบ 1 ชั่วโมงยังอ่านชื่อย่อได้ (~84px ที่ช่วง 08–17 น.) · กว้างกว่านี้เลื่อนแนวนอนในกล่องตัวเอง
// -mx-1 px-1: เผื่อที่ให้ ring ของแถบริมซ้าย/ขวาไม่ถูก overflow ตัด
const SCROLLER = "-mx-1 overflow-x-auto overscroll-x-contain px-1 pb-2";
const GRID = "grid min-w-220 grid-cols-[4.5rem_minmax(0,1fr)] gap-y-1.5";
// แถวหนึ่ง = แถบวันเต็มกว้าง ใช้ subgrid ให้ช่องชื่อวันยังตรงคอลัมน์กับหัวเวลา
const ROW = "col-span-2 grid grid-cols-subgrid rounded-xl";

const DAY_INDEX: DayCode[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const pad2 = (n: number) => String(n).padStart(2, "0");
const hhmm = (min: number) => `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`;

/** เวลาปัจจุบัน อัปเดตทุกนาที — หน้านี้ render ฝั่ง client เท่านั้น จึงไม่มีปัญหา hydration */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function Timetable({
  model,
  colorOf,
  nameOf,
  onPick,
}: {
  model: TimetableModel;
  /** ตัวแปร CSS สีของวิชา เช่น "var(--tt-3)" */
  colorOf: (code: string) => string;
  nameOf: (code: string) => string;
  onPick: (code: string) => void;
}) {
  const now = useNow();
  const today = DAY_INDEX[now.getDay()];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const span = model.to - model.from;
  const pct = (min: number) => `${((min - model.from) / span) * 100}%`;
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => model.from + i * 60);
  const showNow = nowMin >= model.from && nowMin <= model.to;

  return (
    <div className={SCROLLER}>
      <div className={GRID}>
        <span aria-hidden />
        {/* ป้ายเวลาชิดขวาของเส้นชั่วโมง ไม่ต้องจัดกึ่งกลาง จึงไม่ล้นขอบซ้าย/ขวา — ชั่วโมงสุดท้ายมีแต่เส้น */}
        <div className="relative h-6" aria-hidden>
          {hours.slice(0, -1).map((h) => (
            <span
              key={h}
              className="absolute top-0 pl-2 text-sm text-muted-foreground tabular-nums"
              style={{ left: pct(h) }}
            >
              {hhmm(h)}
            </span>
          ))}
        </div>

        {model.rows.map((row, i) => {
          const isToday = row.day === today;
          return (
            <div
              key={row.day}
              className={cn(ROW, isToday ? "bg-primary/8" : i % 2 === 0 ? "bg-muted/60" : "bg-transparent")}
            >
              <div className="flex items-center pl-2">
                <span
                  className={cn(
                    "rounded-full px-2.5 py-1 text-sm font-medium",
                    isToday ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                  )}
                >
                  <span className="hidden sm:inline">{DAY_LABEL[row.day]}</span>
                  <span className="sm:hidden">{DAY_SHORT[row.day]}</span>
                  {isToday && <span className="sr-only"> (วันนี้)</span>}
                </span>
              </div>
              <div className="relative" style={{ height: row.lanes * LANE }}>
                {hours.map((h) => (
                  <span key={h} aria-hidden className="absolute inset-y-0 w-px bg-border/70" style={{ left: pct(h) }} />
                ))}
                {row.blocks.map((b, j) => (
                  <Bar
                    key={`${b.code}-${j}`}
                    block={b}
                    color={colorOf(b.code)}
                    name={nameOf(b.code)}
                    style={{
                      left: `calc(${pct(b.start)} + 2px)`,
                      width: `calc(${((b.end - b.start) / span) * 100}% - 4px)`,
                      top: b.lane * LANE + INSET,
                      height: BAR_H,
                    }}
                    onPick={() => onPick(b.code)}
                  />
                ))}
                {isToday && showNow && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-destructive"
                    style={{ left: pct(nowMin) }}
                  >
                    <span className="absolute top-0 left-1/2 size-2 -translate-x-1/2 rounded-full bg-destructive" />
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Bar({
  block: b,
  color,
  name,
  style,
  onPick,
}: {
  block: Block;
  color: string;
  name: string;
  style: React.CSSProperties;
  onPick: () => void;
}) {
  const where = [b.cls.building, b.cls.room].filter(Boolean).join(" ");
  const clash = b.clashWith.length > 0;
  const label = [
    `${b.code} ${name}`,
    `${DAY_LABEL[b.day]} ${hhmm(b.start)}–${hhmm(b.end)}`,
    b.cls.type,
    where,
    clash ? `เวลาชนกับ ${b.clashWith.join(", ")}` : "",
  ].filter(Boolean).join(" · ");

  return (
    <button
      type="button"
      onClick={onPick}
      aria-label={label}
      title={label}
      // สีของวิชาส่งผ่าน --tt ให้ .tt-bar (globals.css) ผสมเป็นพื้น กรอบ และสีตัวหนังสือ
      style={{ ...style, "--tt": color } as React.CSSProperties}
      className={cn(
        "tt-bar absolute grid min-w-0 content-center gap-0.5 overflow-hidden rounded-lg px-2.5 text-left",
        "outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
        clash && "ring-2 ring-destructive ring-offset-2 ring-offset-background",
      )}
    >
      <span className="flex min-w-0 items-center gap-1 text-sm leading-tight font-semibold">
        {clash && <TriangleAlertIcon className="size-3.5 shrink-0 text-destructive" aria-hidden />}
        <span className="truncate">{name}</span>
      </span>
      {/* บรรทัดล่างมีแค่ตึก/ห้อง (ผู้ใช้สั่ง) — รหัส ประเภทคาบ เวลา อยู่ใน aria-label/title และการ์ดวิชาด้านล่าง */}
      {where && <span className="truncate font-chart text-xs leading-tight text-foreground/70">{where}</span>}
    </button>
  );
}

/** เงาของตาราง: หัวเวลา + 5 แถววัน สูงเท่าของจริง (1 แถวย่อย) กันหน้ากระโดดตอนข้อมูลมา */
export function TimetableSkeleton() {
  const bars = [
    ["left-[22%] w-[18%]", "left-[55%] w-[12%]"],
    ["left-[11%] w-[22%]"],
    ["left-[22%] w-[22%]"],
    ["left-[55%] w-[22%]"],
    ["left-[11%] w-[10%]", "left-[55%] w-[22%]"],
  ];
  return (
    <div className={SCROLLER} aria-busy="true" aria-label="กำลังโหลดตารางเรียน">
      <div className={GRID}>
        <span aria-hidden />
        <Skeleton className="h-4 w-full" />
        {bars.map((row, i) => (
          <div key={i} className={cn(ROW, i % 2 === 0 ? "bg-muted/60" : "bg-transparent")}>
            <div className="flex items-center pl-2">
              <Skeleton className="h-6 w-14 rounded-full" />
            </div>
            <div className="relative" style={{ height: LANE }}>
              {row.map((pos) => (
                <Skeleton key={pos} className={`absolute top-1.5 h-12 rounded-lg ${pos}`} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
