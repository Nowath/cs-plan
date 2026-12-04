"use client";

import { forwardRef } from "react";
import { DAY_LABEL } from "@/lib/plan/labels";
import type { Timetable as TimetableModel } from "@/lib/plan/schedule";

// ตารางเรียนแบบ SVG สำหรับบันทึกเป็น PNG เท่านั้น (exportChartPng ทำงานกับ SVG — ตารางในหน้าเว็บเป็น HTML)
// หน้าตาเดียวกับ timetable.tsx: การ์ดหัวเวลา + การ์ดตาราง, ป้ายเวลา/วันอยู่กลางช่อง, คาบเป็นพื้นพาสเทลของสีวิชา
// ไม่มีเส้น "ตอนนี้" และบล็อกคาบที่กำลังเรียน เพราะรูปเป็นตารางของทั้งเทอม ไม่ใช่ของวินาทีที่กด
// ขนาดคงที่ (ไม่ตามจอ) รูปจากมือถือกับคอมจะได้เหมือนกัน · สีใช้ class/ตัวแปร CSS แล้ว exportChartPng แปลงเป็นค่าจริงให้

const DAY_W = 88;
const HOUR_W = 120;
const LANE = 72;
const INSET = 4;
const HEADER = 48;
const GAP = 12;
const R = 16;
// หัวกระดาษของ exportChartPng (ชื่อ + บรรทัดรอง) ชิดขอบบนของรูปนี้ เว้นที่ให้หายใจ
const TOP = 20;

const pad2 = (n: number) => String(n).padStart(2, "0");
const hhmm = (min: number) => `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`;

export const TimetableImage = forwardRef<
  SVGSVGElement,
  { model: TimetableModel; colorOf: (code: string) => string; nameOf: (code: string) => string }
>(function TimetableImage({ model, colorOf, nameOf }, ref) {
  const hours = (model.to - model.from) / 60;
  const width = DAY_W + hours * HOUR_W;
  const x = (min: number) => DAY_W + ((min - model.from) / 60) * HOUR_W;
  let bodyH = 0;
  const rowTops = model.rows.map((r) => {
    const top = bodyH;
    bodyH += r.lanes * LANE;
    return top;
  });
  const bodyY = HEADER + GAP;
  const height = TOP + bodyY + bodyH;
  const hourLines = Array.from({ length: hours - 1 }, (_, i) => DAY_W + (i + 1) * HOUR_W);

  return (
    <svg
      ref={ref}
      className="block font-chart"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="ตารางเรียน"
    >
      <g transform={`translate(0 ${TOP})`}>
        {/* การ์ดหัวเวลา */}
        <rect x={0.5} y={0.5} width={width - 1} height={HEADER - 1} rx={R} className="fill-card stroke-border" />
        <line x1={DAY_W} x2={DAY_W} y1={0} y2={HEADER} className="stroke-border" />
        {hourLines.map((lx) => (
          <line key={lx} x1={lx} x2={lx} y1={0} y2={HEADER} className="stroke-border" />
        ))}
        <text x={DAY_W / 2} y={HEADER / 2} textAnchor="middle" dominantBaseline="central" fontSize={13} className="fill-muted-foreground">
          วัน
        </text>
        {Array.from({ length: hours }, (_, i) => (
          <text
            key={i}
            x={DAY_W + i * HOUR_W + HOUR_W / 2}
            y={HEADER / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={14}
            fontWeight={600}
            className="fill-foreground"
          >
            {hhmm(model.from + i * 60)}
          </text>
        ))}

        {/* การ์ดตาราง */}
        <rect x={0.5} y={bodyY + 0.5} width={width - 1} height={bodyH - 1} rx={R} className="fill-card stroke-border" />
        <line x1={DAY_W} x2={DAY_W} y1={bodyY} y2={bodyY + bodyH} className="stroke-border" />
        {hourLines.map((lx) => (
          <line key={lx} x1={lx} x2={lx} y1={bodyY} y2={bodyY + bodyH} className="stroke-border" />
        ))}
        {model.rows.map((row, i) => {
          const top = bodyY + rowTops[i];
          const h = row.lanes * LANE;
          return (
            <g key={row.day}>
              {i > 0 && <line x1={0} x2={width} y1={top} y2={top} className="stroke-border" />}
              <text x={DAY_W / 2} y={top + h / 2} textAnchor="middle" dominantBaseline="central" fontSize={14} className="fill-foreground">
                {DAY_LABEL[row.day]}
              </text>
              {row.blocks.map((b, j) => {
                const bx = x(b.start) + INSET;
                const by = top + b.lane * LANE + INSET;
                const bw = x(b.end) - x(b.start) - INSET * 2;
                const bh = LANE - INSET * 2;
                const where = [b.cls.building, b.cls.room].filter(Boolean).join(" ");
                return (
                  // <svg> ซ้อนตัดข้อความที่ยาวเกินกล่อง (SVG ไม่มี text-overflow) ให้เหมือน truncate ในหน้าเว็บ
                  <svg key={`${b.code}-${j}`} x={bx} y={by} width={bw} height={bh} overflow="hidden">
                    <rect width={bw} height={bh} rx={12} className="tt-img-bar" style={{ "--tt": colorOf(b.code) } as React.CSSProperties} />
                    <text x={10} y={22} fontSize={13} fontWeight={600} className="fill-foreground">
                      {nameOf(b.code)}
                    </text>
                    {where && (
                      <text x={10} y={40} fontSize={11} className="fill-muted-foreground">
                        {where}
                      </text>
                    )}
                  </svg>
                );
              })}
            </g>
          );
        })}
      </g>
    </svg>
  );
});
