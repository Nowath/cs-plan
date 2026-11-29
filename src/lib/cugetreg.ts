import { cacheLife } from "next/cache";
import type { AcademicTerm, GenEdType } from "@/types/plan";

// ดึงรายวิชาจาก CuGetReg (GraphQL ไม่เป็นทางการ ไม่มีเอกสาร — ถอดจาก bundle ของเว็บเขา)
// เรียกจาก server เท่านั้น เพราะ API เปิด CORS ให้แค่ cugetreg.com

const ENDPOINT = "https://cugetreg.com/_api/graphql";
export const PAGE_SIZE = 20;

export type CourseHit = {
  courseNo: string;
  abbrName: string;
  nameTh: string;
  nameEn: string;
  credit: number;
  genEdType: GenEdType;
  department: string;
};

/** เทอมของเรา → courseGroup ของ CuGetReg (ซัมเมอร์คือ semester "3", ภาคปกติคือ studyProgram S) */
function courseGroup(term: AcademicTerm) {
  const [academicYear, s] = term.split("/");
  return { academicYear, semester: s === "S" ? "3" : s, studyProgram: "S" };
}

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`CuGetReg ${res.status}`);
  const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (json.errors?.length || !json.data) throw new Error(json.errors?.[0]?.message ?? "CuGetReg ไม่ส่งข้อมูลกลับมา");
  return json.data;
}

const SEARCH = /* GraphQL */ `
  query Search($filter: FilterInput!, $courseGroup: CourseGroupInput!) {
    search(filter: $filter, courseGroup: $courseGroup) {
      courseNo abbrName courseNameTh courseNameEn credit genEdType department
    }
  }
`;

type RawCourse = {
  courseNo: string;
  abbrName: string;
  courseNameTh: string;
  courseNameEn: string;
  credit: number;
  genEdType: GenEdType;
  department: string;
};

/**
 * header ของคำตอบ /api/* ที่สำเร็จ: ให้ CDN ของ Vercel เก็บไว้ใช้ร่วมกันทุกคน 1 ชม. แล้วส่งของเก่าระหว่างดึงใหม่ได้อีก 1 วัน
 * ต้องมีเพราะ "use cache" ข้างล่างเก็บในหน่วยความจำของ instance — บน serverless instance เกิด/ตายเรื่อยๆ จึงแทบไม่ได้ใช้ซ้ำ
 * แลกกับที่นั่งว่าง (seats) ช้ากว่าจริงได้ถึง ~1 ชม. · เบราว์เซอร์ไม่สน s-maxage จึงยังถามใหม่ทุกครั้ง (แต่ได้จาก CDN)
 * คำตอบที่ error ห้ามใส่ ไม่งั้น CDN จำ error ไว้ทั้งชั่วโมง
 */
export const CDN_CACHE = { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } as const;

/** เทอมนี้มีรายวิชาใน CuGetReg หรือยัง — เทอมอนาคตจะว่างจนกว่าสำนักทะเบียนประกาศ */
async function hasCourses(term: AcademicTerm): Promise<boolean> {
  "use cache";
  cacheLife("days");
  const data = await gql<{ search: RawCourse[] }>(SEARCH, {
    filter: { limit: 1, offset: 0 },
    courseGroup: courseGroup(term),
  });
  return data.search.length > 0;
}

/**
 * หาเทอมที่ใช้ค้นจริง: ถ้าเทอมที่ขอยังไม่มีข้อมูล ถอยไปเทอมเดียวกันของปีก่อนๆ
 * (เทอม 1 ของปีที่แล้วใกล้เคียงกับเทอม 1 ปีหน้ากว่าเทอมล่าสุดที่เป็นคนละเทอม)
 */
export async function resolveTerm(term: AcademicTerm): Promise<AcademicTerm | null> {
  const [y, s] = term.split("/");
  for (let back = 0; back < 4; back++) {
    const t = `${Number(y) - back}/${s}` as AcademicTerm;
    if (await hasCourses(t)) return t;
  }
  return null;
}

export async function searchCourses(opts: {
  term: AcademicTerm;
  keyword: string;
  genEdOnly: boolean;
  offset: number;
}): Promise<CourseHit[]> {
  "use cache";
  cacheLife("hours");
  const filter: Record<string, unknown> = { limit: PAGE_SIZE, offset: opts.offset };
  if (opts.keyword) filter.keyword = opts.keyword;
  if (opts.genEdOnly) filter.genEdTypes = ["SO", "HU", "SC", "IN"];
  const data = await gql<{ search: RawCourse[] }>(SEARCH, { filter, courseGroup: courseGroup(opts.term) });
  return data.search.map((c) => ({
    courseNo: c.courseNo,
    abbrName: c.abbrName,
    nameTh: c.courseNameTh,
    nameEn: c.courseNameEn,
    credit: c.credit,
    genEdType: c.genEdType,
    department: c.department,
  }));
}

// ---------- ตอนเรียน / เวลาเรียน / วันสอบ ----------

export type DayCode = "MO" | "TU" | "WE" | "TH" | "FR" | "SA" | "SU";

export type ClassTime = {
  /** LECT / LAB / DISC … ตามที่สำนักทะเบียนส่งมา */
  type: string;
  /** null = ไม่ระบุวัน (เช่นวิชาที่นัดเวลาเอง) */
  day: DayCode | null;
  /** "HH:MM" · null = ไม่ระบุเวลา */
  start: string | null;
  end: string | null;
  building: string | null;
  room: string | null;
  teachers: string[];
};

export type SectionInfo = {
  sectionNo: string;
  closed: boolean;
  seats: { current: number; max: number } | null;
  note: string | null;
  classes: ClassTime[];
};

export type ExamTime = {
  /** วันที่แบบ ค.ศ. "YYYY-MM-DD" (CuGetReg ส่งปี พ.ศ. มาในรูปแบบวันที่สากล จึงแปลงให้แล้ว) */
  date: string;
  start: string | null;
  end: string | null;
};

export type CourseSchedule = {
  courseNo: string;
  abbrName: string;
  credit: number;
  /** prerequisite แบบข้อความของสำนักทะเบียน เช่น "PRER 2301260" */
  condition: string | null;
  midterm: ExamTime | null;
  final: ExamTime | null;
  sections: SectionInfo[];
};

const DAYS: DayCode[] = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const TIME_RE = /^\d{2}:\d{2}$/;

type RawPeriod = { start: string | null; end: string | null } | null;
type RawExam = { date: string | null; period: RawPeriod } | null;
type RawScheduleCourse = {
  courseNo: string;
  abbrName: string;
  credit: number;
  courseCondition: string | null;
  midterm: RawExam;
  final: RawExam;
  sections: {
    sectionNo: string;
    closed: boolean;
    capacity: { current: number; max: number } | null;
    note: string | null;
    classes: {
      type: string;
      dayOfWeek: string | null;
      period: RawPeriod;
      building: string | null;
      room: string | null;
      teachers: string[];
    }[];
  }[];
};

const time = (v: string | null | undefined) => (v && TIME_RE.test(v) ? v : null);

/** "2569-02-24T00:00:00.000Z" (ปี พ.ศ.) → "2026-02-24" — ปีเกิน 2400 ถือว่าเป็น พ.ศ. */
function examOf(raw: RawExam): ExamTime | null {
  const m = raw?.date?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]) > 2400 ? Number(m[1]) - 543 : Number(m[1]);
  return { date: `${year}-${m[2]}-${m[3]}`, start: time(raw?.period?.start), end: time(raw?.period?.end) };
}

const SCHEDULE_FIELDS = /* GraphQL */ `
  courseNo abbrName credit courseCondition
  midterm { date period { start end } }
  final { date period { start end } }
  sections {
    sectionNo closed note capacity { current max }
    classes { type dayOfWeek period { start end } building room teachers }
  }
`;

/**
 * ตอนเรียนของหลายวิชาในเทอมเดียว ยิงครั้งเดียวด้วย alias ต่อวิชา (c0, c1, …)
 * ค้นด้วย keyword แล้วกรองรหัสตรงตัว เพราะ keyword จับบางส่วนของรหัส/ชื่อด้วย
 */
export async function getSchedules(term: AcademicTerm, codes: string[]): Promise<Record<string, CourseSchedule | null>> {
  "use cache";
  cacheLife("hours");
  const fields = codes
    .map((code, i) => `c${i}: search(filter: { keyword: "${code}", limit: 5, offset: 0 }, courseGroup: $courseGroup) { ${SCHEDULE_FIELDS} }`)
    .join("\n");
  const data = await gql<Record<string, RawScheduleCourse[]>>(
    `query Schedules($courseGroup: CourseGroupInput!) { ${fields} }`,
    { courseGroup: courseGroup(term) },
  );
  return Object.fromEntries(
    codes.map((code, i) => {
      const raw = data[`c${i}`]?.find((c) => c.courseNo === code);
      if (!raw) return [code, null];
      return [
        code,
        {
          courseNo: raw.courseNo,
          abbrName: raw.abbrName,
          credit: raw.credit,
          condition: raw.courseCondition || null,
          midterm: examOf(raw.midterm),
          final: examOf(raw.final),
          sections: raw.sections.map((s) => ({
            sectionNo: s.sectionNo,
            closed: s.closed,
            seats: s.capacity,
            note: s.note || null,
            classes: s.classes.map((c) => ({
              type: c.type,
              day: DAYS.includes(c.dayOfWeek as DayCode) ? (c.dayOfWeek as DayCode) : null,
              start: time(c.period?.start),
              end: time(c.period?.end),
              building: c.building || null,
              room: c.room || null,
              teachers: c.teachers ?? [],
            })),
          })),
        },
      ];
    }),
  );
}
