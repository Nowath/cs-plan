import { ImageResponse } from "next/og";
import { logoDataUri } from "@/lib/logo-svg";

// ไอคอน PNG สำหรับ manifest — Chrome บน Android ต้องมี PNG 192 และ 512 ถึงจะติดตั้งเป็นแอป (เปิดแบบไม่มีแถบเบราว์เซอร์)
// วาดจาก logoSvg() ที่เดียวกับ apple-icon รูปจะได้ไม่หลุดจากโลโก้หลัก
// maskable: Android ตัดไอคอนเป็นวงกลม/สี่เหลี่ยมมนเอง ส่วนที่ปลอดภัยคือวงกลม 80% ตรงกลาง จึงย่อโลโก้ลงมากกว่าแบบปกติ
const ICONS = {
  "192.png": { size: 192, scale: 0.74 },
  "512.png": { size: 512, scale: 0.74 },
  "maskable-512.png": { size: 512, scale: 0.56 },
} as const;

type Name = keyof typeof ICONS;

export function generateStaticParams() {
  return Object.keys(ICONS).map((name) => ({ name }));
}

export async function GET(_req: Request, ctx: RouteContext<"/app-icon/[name]">) {
  const { name } = await ctx.params;
  const icon = ICONS[name as Name];
  if (!icon) return new Response("Not found", { status: 404 });
  const logo = Math.round(icon.size * icon.scale);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse วาดเป็น PNG ไม่ได้ใช้ next/image */}
        <img src={logoDataUri()} width={logo} height={logo} alt="" />
      </div>
    ),
    { width: icon.size, height: icon.size },
  );
}
