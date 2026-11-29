import type { yearProgress } from "@/lib/plan/build";
import { cn } from "@/lib/utils";

// ความคืบหน้ารายชั้นปีแบบลิสต์แถวบาง (redesign แผงกลาง — ผู้ใช้เลือกแทนการ์ด 2×2)
// เลขปีและแถบเป็นสีประจำปีเดียวกับแถบปีในผัง · นับหน่วยกิตตามช่องในผัง ไม่ใช่ปีที่ลงจริง (ดู yearProgress)

type Item = ReturnType<typeof yearProgress>[number];

// class ต้องเป็นสตริงเต็มให้ Tailwind หาเจอตอน build
const TONE = {
  1: { badge: "bg-(--year-1-wash) text-(--year-1)", fill: "bg-(--year-1)" },
  2: { badge: "bg-(--year-2-wash) text-(--year-2)", fill: "bg-(--year-2)" },
  3: { badge: "bg-(--year-3-wash) text-(--year-3)", fill: "bg-(--year-3)" },
  4: { badge: "bg-(--year-4-wash) text-(--year-4)", fill: "bg-(--year-4)" },
} as const;

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function YearList({ items, entryYear, nowYear }: { items: Item[]; entryYear: number; nowYear: number | null }) {
  return (
    <ul className="grid gap-4" aria-label="หน่วยกิตที่ผ่านแล้วตามผัง แยกตามชั้นปี">
      {items.map((it) => {
        const tone = TONE[it.year];
        const pct = it.required ? Math.round((it.earned / it.required) * 100) : 0;
        const now = nowYear === it.year;
        return (
          <li key={it.year} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
            <span
              aria-hidden
              className={cn("grid size-9 place-items-center rounded-xl font-heading font-semibold", tone.badge)}
            >
              {it.year}
            </span>
            <div className="min-w-0 leading-tight">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                ชั้นปี {it.year}
                {now && <span className="rounded-full bg-now px-1.5 py-px text-xs text-on-status">ตอนนี้</span>}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">{entryYear + it.year - 1}</p>
            </div>
            <p className="text-right text-sm leading-tight tabular-nums">
              <span className="font-medium">{pct}%</span>
              <span className="block text-xs text-muted-foreground">
                {fmt(it.earned)}/{fmt(it.required)} นก.
              </span>
            </p>
            <div
              className="col-span-3 h-1.5 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label={`ชั้นปี ${it.year}`}
              aria-valuemin={0}
              aria-valuemax={it.required}
              aria-valuenow={it.earned}
              aria-valuetext={`${fmt(it.earned)} จาก ${fmt(it.required)} หน่วยกิต`}
            >
              {/* ความกว้างเปลี่ยนตามแผน จึงต้องเป็น inline style */}
              <div className={cn("h-full rounded-full", tone.fill)} style={{ width: `${pct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
