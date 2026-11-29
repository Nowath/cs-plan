import { ImageResponse } from "next/og";
import { logoDataUri } from "@/lib/logo-svg";

// ไอคอนตอนกด "เพิ่มไปยังหน้าจอโฮม" บน iOS — ต้องเป็น PNG (iOS ไม่รับ SVG) พื้นขาวเต็ม เพราะ iOS ตัดมุมเองและไม่รองรับพื้นโปร่ง
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff" }}>
        <img src={logoDataUri()} width={132} height={132} alt="" />
      </div>
    ),
    size,
  );
}
