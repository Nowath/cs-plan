import { ImageResponse } from "next/og";
import { logoDataUri } from "@/lib/logo-svg";

// favicon สำรองแบบ PNG สำหรับเบราว์เซอร์ที่ไม่รับ favicon แบบ SVG (เช่น Safari รุ่นเก่า) — icon.svg ยังเป็นตัวหลัก
// พื้นขาวทรงมน เพราะ PNG สลับสีตามธีมไม่ได้ ถ้าพื้นโปร่ง เส้นเข้มจะจมหายในแถบแท็บโหมดมืด
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff", borderRadius: 14 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse วาดเป็น PNG ไม่ได้ใช้ next/image */}
        <img src={logoDataUri()} width={54} height={54} alt="" />
      </div>
    ),
    size,
  );
}
