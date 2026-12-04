"use client";

import { useEffect, useState } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { DayCode } from "@/lib/cugetreg";
import { DAY_LABEL, DAY_SHORT } from "@/lib/plan/labels";
import type { Block, Timetable as TimetableModel } from "@/lib/plan/schedule";
import { cn } from "@/lib/utils";

// ตารางเรียนรายสัปดาห์แบบ timeline (แถว = วัน, แกนนอน = เวลา — ผู้ใช้เลือกคงโครงนี้ตอน redesign รอบสอง)
// หน้าตารอบสาม (ผู้ใช้ส่งต้นแบบ Dribbble ตาราง schedule มา): แถบหัวเวลาเป็นการ์ดขาวแยกชิ้น + ตัวตารางเป็นการ์ดขาวมีเส้นตาราง
// คาบเรียนเป็นพื้นพาสเทลทึบของสีวิชา ไม่มีกรอบ ตัวหนังสือสีปกติ ชิดมุมซ้ายบน (.tt-bar) หัวเป็นชื่อวิชา บรรทัดล่างตึก/ห้อง
// คาบที่กำลังเรียนอยู่ตอนนี้เป็นสีเข้ม (บล็อกดำของต้นแบบ แต่ให้มีความหมาย ไม่ได้ใส่ไว้ประดับ)
// เส้นแดง "ตอนนี้" อยู่เฉพาะแถวของวันนี้ (ตารางเป็นรายสัปดาห์ ลากทุกแถวจะทำให้เข้าใจผิด)
// คาบที่เวลาซ้อนกันอยู่คนละแถวย่อย (lane) ของวันเดียวกัน และมีกรอบเตือน

const LANE = 72; // ความสูงต่อแถวย่อย (px) — สูงกว่ารอบก่อนให้การ์ดคาบโปร่งแบบต้นแบบ
const INSET = 4; // ระยะการ์ดคาบจากเส้นตาราง
const BAR_H = LANE - INSET * 2;

// กว้างขั้นต่ำคิดต่อชั่วโมง (ผู้ใช้ให้ขยายจากเดิม ~89px) ให้คาบ 1 ชั่วโมงอ่านชื่อและห้องได้ไม่ถูกตัด · แคบกว่านี้เลื่อนแนวนอนในกล่องตัวเอง
// -mx-1 px-1: เผื่อที่ให้ ring ของแถบริมซ้าย/ขวาไม่ถูก overflow ตัด
const SCROLLER = "-mx-1 overflow-x-auto overscroll-x-contain px-1 pb-2";
const DAY_COL = "5rem";
const HOUR_MIN = "6.5rem"; // ~104px
const GRID = "grid grid-cols-[5rem_minmax(0,1fr)] gap-y-3"; // 5rem = DAY_COL
const minWidth = (hours: number) => `calc(${DAY_COL} + ${hours} * ${HOUR_MIN})`;
// การ์ดสองชิ้น (หัวเวลา / ตัวตาราง) กว้างเต็มแถว ใช้ subgrid ให้ช่องวันตรงคอลัมน์กันทั้งสองการ์ด
const CARD = "col-span-2 grid grid-cols-subgrid rounded-2xl border bg-card";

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
  current,
  onPick,
}: {
  model: TimetableModel;
  /** เทอมที่กำลังเรียนอยู่จริง — เทอมข้างหน้า/วางแผนไว้ไม่แสดงวันนี้ เส้น "ตอนนี้" และคาบที่กำลังเรียน (จะเข้าใจผิดว่าเรียนอยู่) */
  current: boolean;
  /** ตัวแปร CSS สีของวิชา เช่น "var(--tt-3)" */
  colorOf: (code: string) => string;
  nameOf: (code: string) => string;
  onPick: (code: string) => void;
}) {
  const now = useNow();
  const today = current ? DAY_INDEX[now.getDay()] : null;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const span = model.to - model.from;
  const pct = (min: number) => `${((min - model.from) / span) * 100}%`;
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => model.from + i * 60);
  const showNow = nowMin >= model.from && nowMin <= model.to;

  return (
    <div className={SCROLLER}>
      <div className={GRID} style={{ minWidth: minWidth(span / 60) }}>
        {/* แถบหัวเวลา: ป้ายอยู่กลางช่องชั่วโมงของมัน ("08:00" = ช่อง 08:00–09:00) และกลางช่องวัน (ผู้ใช้สั่ง)
            มีเส้นคั่นตรงกับเส้นชั่วโมงในตาราง จะได้เห็นว่าป้ายเป็นของช่องไหน
            ไม่ใส่ "30" ครึ่งชั่วโมงแบบต้นแบบ: ผู้ใช้อ่านแล้วไม่รู้ว่าคืออะไร */}
        <div className={cn(CARD, "h-12")} aria-hidden>
          <span className="flex items-center justify-center border-r text-sm text-muted-foreground">วัน</span>
          <div className="relative">
            {hours.slice(1, -1).map((h) => (
              <span key={h} className="absolute inset-y-0 w-px bg-border" style={{ left: pct(h) }} />
            ))}
            {hours.slice(0, -1).map((h) => (
              <span
                key={h}
                className="absolute inset-y-0 flex items-center justify-center text-sm font-medium tabular-nums"
                style={{ left: pct(h), width: `${(60 / span) * 100}%` }}
              >
                {hhmm(h)}
              </span>
            ))}
          </div>
        </div>

        <div className={cn(CARD, "overflow-hidden")}>
          {model.rows.map((row, i) => {
            const isToday = row.day === today;
            return (
              <div
                key={row.day}
                className={cn("col-span-2 grid grid-cols-subgrid", i > 0 && "border-t", isToday && "bg-primary/5")}
              >
                <div className="flex flex-col items-center justify-center gap-0.5 border-r px-2 text-center">
                  <span className={cn("text-sm font-medium", isToday && "text-primary")}>
                    <span className="hidden sm:inline">{DAY_LABEL[row.day]}</span>
                    <span className="sm:hidden">{DAY_SHORT[row.day]}</span>
                  </span>
                  {isToday && <span className="text-xs text-primary">วันนี้</span>}
                </div>
                <div className="relative" style={{ height: row.lanes * LANE }}>
                  {/* เส้นแรกและเส้นสุดท้ายทับขอบช่องวันกับขอบการ์ดอยู่แล้ว ไม่วาดซ้ำ */}
                  {hours.slice(1, -1).map((h) => (
                    <span key={h} aria-hidden className="absolute inset-y-0 w-px bg-border" style={{ left: pct(h) }} />
                  ))}
                  {row.blocks.map((b, j) => (
                    <Bar
                      key={`${b.code}-${j}`}
                      block={b}
                      color={colorOf(b.code)}
                      name={nameOf(b.code)}
                      live={isToday && nowMin >= b.start && nowMin < b.end}
                      style={{
                        left: `calc(${pct(b.start)} + ${INSET}px)`,
                        width: `calc(${((b.end - b.start) / span) * 100}% - ${INSET * 2}px)`,
                        top: b.lane * LANE + INSET,
                        height: BAR_H,
                      }}
                      onPick={() => onPick(b.code)}
                    />
                  ))}
                  {/* เส้นอยู่ใต้การ์ดคาบ (z-1) ไม่พาดทับชื่อวิชา — คาบที่กำลังเรียนเป็นบล็อกเข้มบอกตำแหน่งอยู่แล้ว */}
                  {isToday && showNow && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-destructive"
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
    </div>
  );
}

function Bar({
  block: b,
  color,
  name,
  live,
  style,
  onPick,
}: {
  block: Block;
  color: string;
  name: string;
  /** กำลังเรียนคาบนี้อยู่ตอนนี้ */
  live: boolean;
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
    live ? "กำลังเรียนอยู่ตอนนี้" : "",
    clash ? `เวลาชนกับ ${b.clashWith.join(", ")}` : "",
  ].filter(Boolean).join(" · ");

  return (
    <button
      type="button"
      onClick={onPick}
      aria-label={label}
      title={label}
      // สีของวิชาส่งผ่าน --tt ให้ .tt-bar (globals.css) ผสมเป็นพื้นพาสเทล · data-live สลับเป็นบล็อกสีเข้ม
      style={{ ...style, "--tt": color } as React.CSSProperties}
      data-live={live || undefined}
      className={cn(
        "tt-bar absolute z-1 grid min-w-0 content-start gap-1 overflow-hidden rounded-xl px-2.5 py-2 text-left",
        "outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
        clash && "ring-2 ring-destructive ring-offset-2 ring-offset-card",
      )}
    >
      <span className="flex min-w-0 items-center gap-1 text-sm leading-tight font-semibold">
        {clash && <TriangleAlertIcon className="size-3.5 shrink-0 text-destructive" aria-hidden />}
        <span className="truncate">{name}</span>
      </span>
      {/* บรรทัดล่างมีแค่ตึก/ห้อง (ผู้ใช้สั่ง) — รหัส ประเภทคาบ เวลา อยู่ใน aria-label/title และการ์ดวิชาด้านล่าง */}
      {where && <span className="truncate font-chart text-xs leading-tight opacity-70">{where}</span>}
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
      <div className={GRID} style={{ minWidth: minWidth(9) /* ช่วงที่พบบ่อย 08–17 น. */ }}>
        <div className={cn(CARD, "h-12")}>
          <span className="border-r" />
          <div className="flex items-center px-2.5">
            <Skeleton className="h-4 w-full" />
          </div>
        </div>
        <div className={cn(CARD, "overflow-hidden")}>
          {bars.map((row, i) => (
            <div key={i} className={cn("col-span-2 grid grid-cols-subgrid", i > 0 && "border-t")}>
              <div className="flex items-center justify-center border-r">
                <Skeleton className="h-4 w-12" />
              </div>
              <div className="relative" style={{ height: LANE }}>
                {row.map((pos) => (
                  <Skeleton key={pos} className={`absolute rounded-xl ${pos}`} style={{ top: INSET, height: BAR_H }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
