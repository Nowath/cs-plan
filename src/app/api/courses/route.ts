import type { NextRequest } from "next/server";
import { CDN_CACHE, PAGE_SIZE, resolveTerm, searchCourses } from "@/lib/cugetreg";
import { ACADEMIC_TERM_RE } from "@/lib/plan/terms";
import type { AcademicTerm } from "@/types/plan";

// ตัวกลางไป CuGetReg: browser เรียกตรงไม่ได้เพราะ CORS และจะได้ cache ผลค้นไว้ฝั่ง server + CDN (CDN_CACHE)
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const term = sp.get("term") ?? "";
  const keyword = (sp.get("q") ?? "").trim().slice(0, 60);
  const genEdOnly = sp.get("genEd") === "1";
  const offset = Math.min(Math.max(Number(sp.get("offset")) || 0, 0), 2000);

  if (!ACADEMIC_TERM_RE.test(term)) {
    return Response.json({ error: "รูปแบบเทอมไม่ถูกต้อง" }, { status: 400 });
  }

  try {
    const used = await resolveTerm(term as AcademicTerm);
    if (!used) {
      return Response.json(
        { requested: term, term: null, reason: "missing", courses: [], hasMore: false },
        { headers: CDN_CACHE },
      );
    }
    let found = used;
    let courses = await searchCourses({ term: used, keyword, genEdOnly, offset });
    // เทอมที่ประกาศยังไม่ครบ (เช่นซัมเมอร์ปีหน้ามีแค่บางวิชา) มีข้อมูลแต่หาวิชาที่ต้องการไม่เจอ
    // ถอยไปเทอมเดียวกันของปีก่อนๆ เพราะวิชาที่เคยเปิดเทอมนั้นมักเปิดอีก · ทำเฉพาะหน้าแรกของคำค้น หน้าถัดไปเรียกด้วยเทอมที่เจอ
    if (!courses.length && keyword && offset === 0) {
      const [y, sem] = used.split("/");
      for (let back = 1; back <= 3 && !courses.length; back++) {
        const prev = `${Number(y) - back}/${sem}` as AcademicTerm;
        courses = await searchCourses({ term: prev, keyword, genEdOnly, offset });
        if (courses.length) found = prev;
      }
    }
    return Response.json(
      {
        requested: term,
        term: found,
        // missing = เทอมที่ขอยังไม่มีข้อมูลเลย · notFound = มีข้อมูลแต่ไม่มีวิชาที่ค้น (ประกาศยังไม่ครบหรือไม่เปิดเทอมนั้น)
        reason: found === term ? null : used === term ? "notFound" : "missing",
        courses,
        hasMore: courses.length === PAGE_SIZE,
      },
      { headers: CDN_CACHE },
    );
  } catch {
    return Response.json({ error: "ติดต่อ CuGetReg ไม่ได้ ลองใหม่อีกครั้ง" }, { status: 502 });
  }
}
