import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/logo-svg";

// ทำให้ "เพิ่มไปยังหน้าจอหลัก" เปิดเป็นแอปเต็มจอ (display: standalone) ไม่ใช่แท็บของเบราว์เซอร์
// ถ้าไม่มีไฟล์นี้ Chrome ถือว่าเป็นแค่ทางลัดไปหน้าเว็บ แถบที่อยู่และแท็บยังโผล่อยู่
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "แผนเรียนวิทย์คอมฯ",
    short_name: "แผนเรียน",
    description: "วางแผนการเรียนวิทยาการคอมพิวเตอร์ จุฬาฯ หลักสูตร CS-66",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    lang: "th",
    // สีพื้นตอนเปิดแอป (splash) และแถบสถานะ = สีพื้นหลังโหมดสว่าง
    background_color: BRAND.canvas,
    theme_color: BRAND.canvas,
    icons: [
      { src: "/app-icon/192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icon/512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icon/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
