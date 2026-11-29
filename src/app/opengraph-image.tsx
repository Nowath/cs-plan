import { cacheLife } from "next/cache";
import { ImageResponse } from "next/og";
import { BRAND, logoDataUri } from "@/lib/logo-svg";

// ภาพตัวอย่างตอนแชร์ลิงก์ (LINE / Facebook / Discord / X) — ทุกหน้าใช้ภาพนี้เพราะอยู่ที่ราก app/
// ตัววาดภาพไม่มีฟอนต์ไทยในตัว ต้องโหลด Kanit (ฟอนต์หัวข้อของเว็บ) เฉพาะตัวอักษรที่ใช้จาก Google Fonts ตอน build
// โหลดไม่ได้ (เช่น build แบบไม่มีเน็ต) → ใช้ข้อความอังกฤษแทน ดีกว่าได้ภาพที่ตัวไทยเป็นกล่องสี่เหลี่ยม

export const alt = "แผนเรียนวิทย์คอมฯ — ผังวิชา ตารางเรียน และคาดการณ์เกรด หลักสูตร CS-66 จุฬาฯ";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const TITLE = "แผนเรียนวิทย์คอมฯ";
const SUB = "ผังวิชา · ตารางเรียน · คาดการณ์เกรด";
const NOTE = "วิทยาการคอมพิวเตอร์ จุฬาฯ หลักสูตร CS-66";

/** ไฟล์ฟอนต์ตัดเฉพาะตัวอักษรใน text (Google Fonts ส่ง TTF ให้ client ที่ไม่ระบุ user agent ซึ่งตัววาดภาพอ่านได้ ต่างจาก woff2) */
async function kanit(weight: 500 | 600, text: string): Promise<ArrayBuffer | null> {
  "use cache";
  // ฟอนต์ไม่เปลี่ยน — cache ไว้ให้ภาพถูกสร้างตอน build ครั้งเดียว ไม่ต้องยิง Google Fonts ทุกครั้งที่มีคนแชร์ลิงก์
  cacheLife("max");
  try {
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=Kanit:wght@${weight}&text=${encodeURIComponent(text)}`)
    ).text();
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

export default async function OpengraphImage() {
  const [bold, medium] = await Promise.all([kanit(600, TITLE), kanit(500, SUB + NOTE)]);
  const thai = bold && medium;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: 64,
          padding: "0 96px",
          background: BRAND.canvas,
          fontFamily: "Kanit",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 300,
            height: 300,
            borderRadius: 72,
            background: "#ffffff",
            boxShadow: "0 24px 60px -24px rgba(40, 50, 90, 0.35)",
          }}
        >
          <img src={logoDataUri()} width={220} height={220} alt="" />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 84, fontWeight: 600, color: BRAND.ink, lineHeight: 1.2 }}>
            {thai ? TITLE : "CS Study Planner"}
          </div>
          <div style={{ fontSize: 40, fontWeight: 500, color: BRAND.primary }}>
            {thai ? SUB : "Roadmap · Timetable · Grade forecast"}
          </div>
          <div style={{ fontSize: 30, fontWeight: 500, color: BRAND.inkSoft }}>
            {thai ? NOTE : "Computer Science, Chulalongkorn University (CS-66)"}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: thai
        ? [
            { name: "Kanit", data: bold, weight: 600, style: "normal" },
            { name: "Kanit", data: medium, weight: 500, style: "normal" },
          ]
        : undefined,
    },
  );
}
