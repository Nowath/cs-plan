import { cn } from "@/lib/utils";

/**
 * โลโก้นกฮูกแบบเส้นเดียว (monoline) — สไตล์ที่ผู้ใช้เลือกจากโลโก้อ้างอิง: เส้นขอบหนาเท่ากันทั้งรูป สีเข้ม
 * เติมสีเน้นแค่บางส่วน (ปีกล่างสีหลัก จะงอยปากสีปี 3) ปล่อยหน้าอกเป็นพื้นว่าง ไม่มีกรอบพื้นหลัง
 * นกฮูก = การเรียน · เส้นแบ่งปีกเป็นรูป "W" ให้อ่านเป็นปีกพับแม้ที่ขนาด 32px
 * สีผูก token (foreground / primary / --year-3) จึงสลับตามธีมเอง — favicon (src/app/icon.svg) วาดรูปเดียวกันด้วยค่าสีจริง
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn("shrink-0", className)}>
      {/* ปีกพับ: ใต้เส้น W ถึงก้นตัว */}
      <path d="M13.5 42 C19 38 26 39 32 45 C38 39 45 38 50.5 42 C48 52 40 58 32 58 C24 58 16 52 13.5 42 Z" className="fill-primary" />
      <path d="M29 33 L32 37.5 L35 33 Z" className="fill-(--year-3)" />
      <g
        className="fill-none stroke-foreground"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* ตัว + หูสองข้างเป็นเส้นเดียวต่อกัน */}
        <path d="M16 6 L23 16.5 Q32 12.5 41 16.5 L48 6 C53 20 54 32 51 42 C48 52 40 58 32 58 C24 58 16 52 13 42 C10 32 11 20 16 6 Z" />
        <path d="M13.5 42 C19 38 26 39 32 45 C38 39 45 38 50.5 42" />
        <circle cx="24.5" cy="26" r="5.75" />
        <circle cx="39.5" cy="26" r="5.75" />
      </g>
      <circle cx="25.5" cy="26.5" r="2.5" className="fill-foreground" />
      <circle cx="38.5" cy="26.5" r="2.5" className="fill-foreground" />
    </svg>
  );
}
