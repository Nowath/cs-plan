import type { NextRequest } from "next/server";
import { CDN_CACHE, getSchedules, resolveTerm } from "@/lib/cugetreg";
import { ACADEMIC_TERM_RE } from "@/lib/plan/terms";
import type { AcademicTerm } from "@/types/plan";

// เวลาเรียน/วันสอบของวิชาในเทอมหนึ่ง สำหรับหน้าตารางเรียน — ผ่าน server ด้วยเหตุผลเดียวกับ /api/courses (CORS + cache)
// รับเฉพาะรหัส 7 หลัก เพราะรหัสถูกฝังลงใน query GraphQL

const MAX_CODES = 15;

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const term = sp.get("term") ?? "";
  const codes = [...new Set((sp.get("codes") ?? "").split(",").filter(Boolean))].sort();

  if (!ACADEMIC_TERM_RE.test(term)) {
    return Response.json({ error: "รูปแบบเทอมไม่ถูกต้อง" }, { status: 400 });
  }
  if (!codes.length || codes.length > MAX_CODES || !codes.every((c) => /^\d{7}$/.test(c))) {
    return Response.json({ error: "รหัสวิชาไม่ถูกต้อง" }, { status: 400 });
  }

  try {
    // เทอมที่ยังไม่ประกาศตาราง ใช้ตารางเทอมเดียวกันของปีก่อนแทน แล้วบอกผู้ใช้ว่าใช้ของปีไหน
    const used = await resolveTerm(term as AcademicTerm);
    if (!used) return Response.json({ requested: term, term: null, courses: {} }, { headers: CDN_CACHE });
    const courses = await getSchedules(used, codes);
    return Response.json({ requested: term, term: used, courses }, { headers: CDN_CACHE });
  } catch {
    return Response.json({ error: "ติดต่อ CuGetReg ไม่ได้ ลองใหม่อีกครั้ง" }, { status: 502 });
  }
}
