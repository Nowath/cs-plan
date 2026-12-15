import type { PlanDoc } from "@/types/plan";
import { parsePlanDoc } from "./doc";

// แชร์แผนด้วยลิงก์/QR: แผนทั้งก้อนถูกบีบอัดแล้วฝังไว้หลัง # ของลิงก์
// เบราว์เซอร์ไม่ส่งส่วนหลัง # ไปที่ server ข้อมูลจึงยังไม่ผ่านเครื่องของใคร (หลัก "ไม่มีอะไรส่งไป server" ยังอยู่)
// แผนเต็ม ~4.8 KB บีบแล้วเหลือ ~1 KB พอใส่ QR ที่สแกนจากจอได้

export const SHARE_PATH = "/import";
/** ชื่อ param มีเลขรูปแบบติดมา: วันหน้าเปลี่ยนวิธีเข้ารหัสก็ยังอ่านลิงก์เก่าแยกได้ */
const PARAM = "p1";
/** แผนจริงไม่กี่สิบ KB — ลิงก์ที่คลายแล้วใหญ่กว่านี้คือของปลอม (กัน zip bomb) */
const MAX_JSON_BYTES = 1_000_000;

type Bytes = Uint8Array<ArrayBuffer>;

async function pipe(bytes: Bytes, transform: CompressionStream | DecompressionStream, limit = Infinity): Promise<Bytes> {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Error("too large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Bytes {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** ลิงก์ที่เปิดแล้วนำเข้าแผนนี้ได้ · origin = window.location.origin */
export async function planShareUrl(doc: PlanDoc, origin: string): Promise<string> {
  const packed = await pipe(new TextEncoder().encode(JSON.stringify(doc)), new CompressionStream("deflate-raw"));
  return `${origin}${SHARE_PATH}#${PARAM}=${toBase64Url(packed)}`;
}

/** อ่านแผนจาก location.hash — ผ่าน parsePlanDoc() ตัวเดียวกับไฟล์ .json เพราะลิงก์มาจากใครก็ได้ */
export async function readSharedPlan(hash: string): Promise<{ ok: true; doc: PlanDoc } | { ok: false; error: string }> {
  const data = new URLSearchParams(hash.replace(/^#/, "")).get(PARAM);
  if (!data) return { ok: false, error: "ลิงก์นี้ไม่มีแผนแนบมา ลองสแกน QR หรือคัดลอกลิงก์จากเครื่องที่แชร์ใหม่" };
  let raw: unknown;
  try {
    const json = await pipe(fromBase64Url(data), new DecompressionStream("deflate-raw"), MAX_JSON_BYTES);
    raw = JSON.parse(new TextDecoder().decode(json));
  } catch {
    return { ok: false, error: "อ่านแผนจากลิงก์ไม่ได้ ลิงก์อาจถูกตัดไม่ครบตอนคัดลอก" };
  }
  return parsePlanDoc(raw);
}
