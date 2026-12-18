import type { Ref } from "react";
import { EXAM_LABEL } from "@/lib/plan/labels";
import type { ExamGroup } from "@/lib/plan/schedule";
import { examClashText, examDateParts, examMetaText, examTimeText, type ExamCourse } from "./exam-cards";

// ตารางสอบแบบ SVG สำหรับบันทึกเป็น PNG เท่านั้น (exportChartPng รับแค่ SVG) หน้าตาเดียวกับ exam-cards.tsx
// สองคอลัมน์ กลางภาค | ปลายภาค เสมอ ขนาดคงที่ รูปจากมือถือกับคอมจะได้เหมือนกัน

const COL_W = 460;
const COL_GAP = 28;
const DATE_W = 96;
const CARD_GAP = 12;
const TITLE = 44;
// หัวกระดาษของ exportChartPng ชิดขอบบนของรูปนี้ เว้นที่ให้หายใจ
const TOP = 16;
const LINE = 22;
const PAD = 18;

export function ExamImage({
  groups,
  courseOf,
  ref,
}: {
  groups: ExamGroup[];
  courseOf: (code: string) => ExamCourse;
  ref?: Ref<SVGSVGElement>;
}) {
  const columns = groups.map((g) => layout(g, courseOf));
  const width = COL_W * columns.length + COL_GAP * (columns.length - 1);
  const height = TOP + Math.max(...columns.map((c) => c.height));

  return (
    <svg ref={ref} className="block font-chart" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {columns.map((col, i) => (
        <g key={col.kind} transform={`translate(${i * (COL_W + COL_GAP)} ${TOP})`}>
          <text x={2} y={26} fontSize={18} fontWeight={600} className="fill-foreground">
            {EXAM_LABEL[col.kind]}
          </text>
          {col.cards.length === 0 && (
            <text x={2} y={TITLE + 20} fontSize={14} className="fill-muted-foreground">
              ยังไม่มีวันสอบใน CuGetReg
            </text>
          )}
          {col.cards.map((c) => (
            // <svg> ซ้อนตัดข้อความที่ยาวเกินการ์ด (SVG ตัดบรรทัดเองไม่ได้)
            <svg key={c.code} x={0} y={c.y} width={COL_W} height={c.h} overflow="hidden">
              <rect width={COL_W} height={c.h} rx={16} className="tt-img-bar" style={{ "--tt": c.color } as React.CSSProperties} />
              {c.clash && (
                <rect
                  x={1}
                  y={1}
                  width={COL_W - 2}
                  height={c.h - 2}
                  rx={15}
                  fill="none"
                  strokeWidth={2}
                  strokeDasharray={c.certain ? undefined : "6 4"}
                  className="stroke-destructive"
                />
              )}
              <text x={DATE_W / 2} y={c.h / 2 - 22} textAnchor="middle" fontSize={13} className="fill-foreground">
                {c.date.weekday.replace(/^วัน/, "")}
              </text>
              <text x={DATE_W / 2} y={c.h / 2 + 11} textAnchor="middle" fontSize={30} fontWeight={600} className="fill-foreground">
                {c.date.day}
              </text>
              <text x={DATE_W / 2} y={c.h / 2 + 32} textAnchor="middle" fontSize={13} className="fill-foreground">
                {c.date.month}
              </text>
              {c.lines.map((l, j) => (
                <text
                  key={j}
                  x={DATE_W}
                  y={PAD + 14 + j * LINE}
                  fontSize={j === 0 ? 16 : 13}
                  fontWeight={l.strong ? 600 : 400}
                  className={l.warn ? "fill-destructive" : "fill-foreground"}
                >
                  {l.text}
                </text>
              ))}
            </svg>
          ))}
          {col.missing.map((code, j) => (
            <text key={code} x={2} y={col.missingY + j * 20} fontSize={13} className="fill-muted-foreground">
              {`ไม่มีวันสอบใน CuGetReg: ${code} ${courseOf(code).name}`}
            </text>
          ))}
        </g>
      ))}
    </svg>
  );
}

/** ตำแหน่งการ์ดในหนึ่งคอลัมน์ — สูงตามจำนวนบรรทัดของวิชานั้น */
function layout(g: ExamGroup, courseOf: (code: string) => ExamCourse) {
  let y = TITLE;
  const cards = g.items.map((item) => {
    const course = courseOf(item.code);
    const clash = examClashText(item, courseOf);
    const lines: { text: string; strong?: boolean; warn?: boolean }[] = [
      { text: course.name, strong: true },
      { text: examMetaText(item.code, course) },
      { text: examTimeText(item.exam), strong: true },
      ...(course.teachers.length ? [{ text: `ผู้สอน ${course.teachers.join(", ")}` }] : []),
      ...(clash ? [{ text: clash, strong: true, warn: true }] : []),
    ];
    const h = PAD * 2 + lines.length * LINE - 2;
    const at = y;
    y += h + CARD_GAP;
    return {
      code: item.code,
      y: at,
      h,
      lines,
      clash,
      certain: item.clashes.some((c) => c.certain),
      date: examDateParts(item.exam.date),
      color: course.color,
    };
  });
  // ไม่มีวันสอบเลยทั้งช่วง มีข้อความบอกอยู่แล้ว ไม่ต้องไล่ชื่อซ้ำ
  const missing = cards.length ? g.missing : [];
  const missingY = y + 12;
  return { kind: g.kind, cards, missing, missingY, height: cards.length ? missingY + missing.length * 20 : TITLE + 36 };
}
