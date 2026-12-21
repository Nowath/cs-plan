import { templateFor } from "@/data";
import type {
  AcademicTerm,
  Curriculum,
  Enrollment,
  GenEdType,
  Grade,
  PickedCourse,
  PlanDoc,
  PlanTerm,
  Slot,
  StatusEdit,
  Student,
} from "@/types/plan";
import { applyEdits, effectiveTerm, isFillable, placedTerm } from "./build";
import { GRADES_FOR } from "./labels";
import { isSplittable, partId, partsFor, validParts, withSplits } from "./split";
import { ACADEMIC_TERM_RE, sameTerm, toPlan } from "./terms";

// การแก้แผนทั้งหมดเป็น pure function บน PlanDoc (คืน doc ใหม่ ไม่แก้ของเดิม)
// แยกจาก store เพื่อให้ทดสอบได้โดยไม่ต้องมีเบราว์เซอร์ และใช้ตรวจไฟล์ที่นำเข้าด้วยกติกาเดียวกัน

const touch = (doc: PlanDoc, patch: Partial<PlanDoc>): PlanDoc => ({
  ...doc,
  ...patch,
  updatedAt: new Date().toISOString(),
});

export function emptyDoc(curriculumId: string, entryYear: number): PlanDoc {
  return {
    version: 1,
    base: { entryYear, curriculumId, enrollments: [], slotMoves: [] },
    edits: { fills: {}, status: {} },
    updatedAt: new Date().toISOString(),
  };
}

const isCurrentAttempt = (e: Enrollment) =>
  e.status === "planned" || e.status === "enrolled" || e.status === "passed";

/** เติม/เปลี่ยน/ล้างวิชาในช่องว่าง */
export function setFill(doc: PlanDoc, curriculum: Curriculum, slotId: string, course: PickedCourse | null): PlanDoc {
  const slot = curriculum.slots.find((s) => s.id === slotId);
  if (!slot || !isFillable(slot)) throw new Error("ช่องนี้เติมวิชาเองไม่ได้");
  const fills = { ...doc.edits.fills };
  const status = { ...doc.edits.status };
  if (course) {
    fills[slotId] = course;
    // เลือกวิชา = ตั้งใจลง · สถานะ "ยังไม่ลง" ที่ค้างอยู่จะลบ record ของวิชาที่เพิ่งเลือกทิ้งทุกครั้ง (กล่องว่างเหมือนเลือกไม่ติด)
    if (status[slotId]?.status === "none") delete status[slotId];
  } else {
    // ล้างช่องที่ base มีวิชาอยู่ต้องเก็บเป็น null ไว้ ส่วนช่องที่เติมจากเว็บอย่างเดียวลบ key ทิ้งได้เลย
    const hasBase = doc.base.enrollments.some((e) => e.fillsSlot === slotId && isCurrentAttempt(e));
    if (hasBase) fills[slotId] = null;
    else delete fills[slotId];
    // ไม่มีวิชาแล้ว สถานะ/เกรดที่ตั้งไว้ก็ไม่มีความหมาย ถ้าค้างไว้จะไปติดกับวิชาใหม่ที่เลือกทีหลัง
    delete status[slotId];
  }
  const next = touch(doc, { edits: { ...doc.edits, fills, status } });
  return isSplittable(slot) ? rebalanceSplit(doc, next, curriculum, slot, course) : next;
}

const hasHistory = (doc: PlanDoc, slotId: string) => !!doc.edits.history?.some((e) => e.fillsSlot === slotId);

/** ช่องนี้มีวิชาอยู่ไหม — รวมวิชาที่ล้างสถานะไว้ และประวัติตก/ถอนที่ยังผูกกับช่อง */
const isOccupied = (doc: PlanDoc, slotId: string) => {
  const fill = doc.edits.fills[slotId];
  return (
    !!fill || hasHistory(doc, slotId) ||
    doc.base.enrollments.some((e) => e.fillsSlot === slotId && !(fill === null && isCurrentAttempt(e)))
  );
};

const partsOf = (slot: Slot) => {
  const rootId = slot.split?.rootId ?? slot.id;
  return (slot.split?.parts ?? [slot.credits]).map((credits, i) => ({ id: partId(rootId, i), credits }));
};

/** หน่วยกิตที่ยังว่างในช่องเสรีนี้ รวมทุกส่วน */
export const splitLeft = (doc: PlanDoc, slot: Slot) =>
  partsOf(slot).filter((p) => !isOccupied(doc, p.id)).reduce((sum, p) => sum + p.credits, 0);

/**
 * แบ่งช่องเสรีเองตามวิชาที่เลือก (ผู้ใช้เลือกแบบนี้แทนการกดแบ่งก่อน):
 * วิชาเล็กกว่าช่อง → ที่เหลือเป็นกล่องว่างกล่องเดียว · วิชาใหญ่กว่า → ดึงจากกล่องว่าง · ล้างวิชา → รวมกลับกับกล่องว่าง
 * before = แผนก่อนเติม ใช้หาเทอมที่ช่องอยู่ ให้กล่องที่เหลือเริ่มเทอมเดียวกัน
 */
function rebalanceSplit(before: PlanDoc, doc: PlanDoc, curriculum: Curriculum, slot: Slot, course: PickedCourse | null): PlanDoc {
  const rootId = slot.split?.rootId ?? slot.id;
  const parts = partsOf(slot);
  // หน่วยกิตพอดีช่อง: คงการแบ่งที่ผู้ใช้วางไว้ล่วงหน้า · 0 หรือเศษหน่วยกิตแบ่งเป็นกล่องไม่ได้
  if (course && (course.credits === slot.credits || course.credits < 1 || !Number.isInteger(course.credits))) return doc;

  const empty = parts.filter((p) => (course ? p.id !== slot.id : true) && !isOccupied(doc, p.id));
  const pool = empty.reduce((sum, p) => sum + p.credits, 0) + (course ? slot.credits : 0);
  // วิชาใหญ่กว่าที่ว่างทั้งหมด: ยอมให้ลงได้เหมือนช่องอื่น แต่ขนาดช่องได้เท่าที่มี ผลรวมของหมวดต้องไม่เปลี่ยน
  const take = course ? Math.min(course.credits, pool) : 0;
  const rest = pool - take;

  const keep: { id: string | null; credits: number }[] = [];
  for (const p of parts) {
    if (course && p.id === slot.id) keep.push({ id: p.id, credits: take });
    else if (!empty.includes(p)) keep.push(p);
    else if (p === empty[0] && rest > 0) keep.push({ id: p.id, credits: rest });
  }
  if (!empty.length && rest > 0) keep.push({ id: null, credits: rest });

  // id ของส่วนเป็นลำดับ ตัดกล่องตรงกลางออกแล้วตัวหลังต้องเลื่อน id ตาม พร้อมวิชา/เกรด/เทอมของมัน
  const renamed = new Map(keep.flatMap((p, i) => (p.id ? [[p.id, partId(rootId, i)] as const] : [])));
  const mine = new Set(parts.map((p) => p.id));
  const remap = <T,>(rec: Record<string, T>): Record<string, T> =>
    Object.fromEntries(
      Object.entries(rec).flatMap(([id, v]) => {
        if (!mine.has(id)) return [[id, v]];
        const to = renamed.get(id);
        return to ? [[to, v]] : [];
      }),
    );
  const moves = remap(doc.edits.moves ?? {});
  if (!empty.length && rest > 0) {
    const at = placedTerm(slot, applyEdits(before.base, before.edits, curriculum));
    if (!sameTerm(at, slot.term)) moves[partId(rootId, keep.length - 1)] = { year: at.year, sem: at.sem };
  }
  const splits = { ...doc.edits.splits };
  if (keep.length > 1) splits[rootId] = keep.map((p) => p.credits);
  else delete splits[rootId];
  const relink = (e: Enrollment): Enrollment => {
    const to = e.fillsSlot ? renamed.get(e.fillsSlot) : undefined;
    return to && to !== e.fillsSlot ? { ...e, fillsSlot: to } : e;
  };
  return touch(doc, {
    base: { ...doc.base, enrollments: doc.base.enrollments.map(relink) },
    edits: { ...doc.edits, ...(doc.edits.history && { history: doc.edits.history.map(relink) }), fills: remap(doc.edits.fills), status: remap(doc.edits.status), moves, splits },
  });
}

/**
 * ประวัติตก/ถอนหลังตั้งสถานะใหม่ของช่อง
 * ลงใหม่ในเทอมหลัง → ครั้งที่ตก/ถอนต้องอยู่ต่อ (F นับใน GPAX ทุกครั้งที่ลง) · เทอมเดิมหรือก่อนหน้า = แก้ที่กรอกผิด แทนของเดิม
 * สถานะและเกรดเหมือนเดิมแต่เทอมเปลี่ยน ก็คือแก้เทอมที่กรอกผิด ไม่ใช่ตกซ้ำ (ตกซ้ำผ่าน "กำลังเรียน" ก่อน)
 */
function historyAfter(doc: PlanDoc, curriculum: Curriculum, slotId: string, edit: StatusEdit | null): Enrollment[] {
  const all = doc.edits.history ?? [];
  if (!edit) return all.filter((e) => e.fillsSlot !== slotId); // คืนค่าเดิม = ทิ้งทุกอย่างที่แก้จากเว็บของช่องนี้
  const kept = all.filter((e) => !(e.fillsSlot === slotId && e.term === edit.term));
  const old = doc.edits.status[slotId];
  if (!old || (old.status !== "failed" && old.status !== "withdrawn")) return kept;
  if (edit.status === "none" || edit.term <= old.term) return kept;
  if (edit.status === old.status && edit.grade === old.grade) return kept;
  const past = applyEdits(doc.base, doc.edits, curriculum).enrollments.find(
    (e) => e.fillsSlot === slotId && e.term === old.term && e.status === old.status,
  );
  return past ? [...kept, past] : kept;
}

/** ตั้งสถานะ/เกรด/เทอม · null = คืนค่าตาม base */
export function setStatus(doc: PlanDoc, curriculum: Curriculum, slotId: string, edit: StatusEdit | null): PlanDoc {
  const slot = curriculum.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error("ไม่พบช่องนี้ในผัง");
  if (edit) {
    if (!validStatusEdit(edit)) throw new Error("สถานะ เกรด หรือเทอมไม่ถูกต้อง");
    const fill = doc.edits.fills[slotId];
    const hasCourse =
      !!slot.code || !!fill || hasHistory(doc, slotId) || (fill !== null && doc.base.enrollments.some((e) => e.fillsSlot === slotId));
    if (!hasCourse) throw new Error("ช่องนี้ยังไม่มีวิชา เลือกวิชาก่อน");
  }
  // "ยังไม่ลง" เอาแค่สถานะออก วิชาที่เติมในช่องว่างยังอยู่ (ผู้ใช้เลือก: ล้างทั้งเทอมแล้วไม่ต้องค้นวิชาใหม่)
  // เอาวิชาออกจากช่องใช้ setFill(null) ("ล้างวิชา" ในแผงกล่อง) · กล่องที่ไม่มีสถานะแสดงวิชาผ่าน SlotInfo.held
  const status = { ...doc.edits.status };
  if (edit) status[slotId] = edit;
  else delete status[slotId];
  const history = historyAfter(doc, curriculum, slotId, edit);
  let next = touch(doc, { edits: { ...doc.edits, status, ...((doc.edits.history || history.length > 0) && { history }) } });
  // ช่องว่างที่เคยวางไว้เทอมไหน ให้กล่องรออยู่เทอมนั้นต่อ (ผ่าน moves) — ไม่งั้นพอไม่มี record
  // กล่องเด้งกลับเทอมตามผังของภาค ซึ่งมักเป็นเทอมที่ผ่านไปแล้วและขึ้น "ค้าง"
  const at = edit?.status === "none" && !slot.code && !slot.registerTerm ? toPlan(edit.term, doc.base.entryYear) : null;
  if (at) next = setMove(next, curriculum, slotId, at);
  return next;
}

/**
 * ย้ายช่องไปเทอมอื่นตามแผน (ยังไม่มี record) — ใช้กับวิชาเลือก/Gen Ed/เสรีที่ลงเทอมไหนก็ได้
 * เทอมไหนไม่ได้ลงตามผัง ก็ย้ายช่องไปเทอมที่ตั้งใจลงแทน · null หรือย้ายกลับตำแหน่งตาม base = ลบการย้ายทิ้ง
 * ช่องที่มี record กำลังเรียน/วางแผน/ผ่านแล้ว กล่องอยู่ตามเทอมของ record (placedTerm) ให้แก้เทอมที่สถานะแทน
 */
export function setMove(doc: PlanDoc, curriculum: Curriculum, slotId: string, to: PlanTerm | null): PlanDoc {
  const slot = curriculum.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error("ไม่พบช่องนี้ในผัง");
  if (to && !validPlanTerm(to)) throw new Error("เทอมไม่ถูกต้อง");
  if (slot.registerTerm) throw new Error("สหกิจ/ฝึกงานย้ายเทอมไม่ได้");
  const moves = { ...doc.edits.moves };
  if (!to || sameTerm(to, effectiveTerm(slot, doc.base))) delete moves[slotId];
  else moves[slotId] = { year: to.year, sem: to.sem };
  return touch(doc, { edits: { ...doc.edits, moves } });
}

/**
 * แบ่งช่องเสรีเป็นหลายวิชา (หรือแบ่งใหม่) · null = รวมกลับเป็นช่องเดียว
 * ส่วนที่จะหายไปต้องไม่มีวิชาอยู่ — ไม่ลบให้เงียบๆ เพราะอาจมีเกรดติดไปด้วย
 */
export function setSplit(doc: PlanDoc, curriculum: Curriculum, rootId: string, parts: number[] | null): PlanDoc {
  const slot = curriculum.slots.find((s) => s.id === rootId);
  if (!slot || !isSplittable(slot)) throw new Error("ช่องนี้แบ่งหน่วยกิตไม่ได้");
  const oldCount = slot.split?.parts.length ?? 1;
  const total = slot.split?.parts.reduce((a, b) => a + b, 0) ?? slot.credits;
  if (parts && (!validParts(parts) || parts.reduce((a, b) => a + b, 0) !== total)) {
    throw new Error(`หน่วยกิตที่แบ่งต้องรวมกันได้ ${total}`);
  }
  const count = parts?.length ?? 1;
  const student = applyEdits(doc.base, doc.edits, curriculum);
  const moves = { ...doc.edits.moves };
  const status = { ...doc.edits.status };
  const fills = { ...doc.edits.fills };

  for (let i = count; i < oldCount; i++) {
    const id = partId(rootId, i);
    const code = fills[id]?.code ?? student.enrollments.find((e) => e.fillsSlot === id)?.code;
    if (code) {
      const name = curriculum.slots.find((s) => s.id === id)?.name ?? id;
      throw new Error(`${name} ยังมีวิชา ${code} อยู่ ล้างวิชาออกก่อนแล้วค่อยรวมช่อง`);
    }
    delete moves[id];
    delete status[id];
    delete fills[id];
  }
  // ส่วนใหม่เริ่มที่เทอมเดียวกับช่องเดิม (ซึ่งอาจถูกย้ายมาแล้ว) แล้วแยกย้ายเองได้ทีหลัง
  const at = placedTerm(slot, student);
  for (let i = oldCount; i < count; i++) {
    if (!sameTerm(at, slot.term)) moves[partId(rootId, i)] = { year: at.year, sem: at.sem };
  }

  const splits = { ...doc.edits.splits };
  const credits = fills[rootId]?.credits ?? student.enrollments.find((e) => e.fillsSlot === rootId)?.credits;
  if (parts) splits[rootId] = partsFor(parts, credits);
  else delete splits[rootId];
  return touch(doc, { edits: { ...doc.edits, fills, status, moves, splits } });
}

/**
 * เปลี่ยน template: ประวัติการลงเรียนเก็บไว้ทั้งหมด (ยังนับ GPA) แต่การผูกกับช่องที่ไม่มีในแผนใหม่ต้องตัดออก
 * ช่องที่มีรหัสวิชาเหมือนกันใช้ id เดียวกัน (= รหัสวิชา) จึงย้ายข้ามแผนได้เอง
 */
export function switchTemplate(doc: PlanDoc, next: Curriculum): { doc: PlanDoc; dropped: number } {
  // ช่องเสรีที่แบ่งไว้ตามไปด้วย ถ้าแผนใหม่มีช่องเดียวกัน
  const ids = new Set(withSplits(next, doc.edits.splits).slots.map((s) => s.id));
  let dropped = 0;
  const unlink = (e: Enrollment): Enrollment => {
    if (!e.fillsSlot || ids.has(e.fillsSlot)) return e;
    dropped++;
    return { ...e, fillsSlot: undefined };
  };
  const enrollments = doc.base.enrollments.map(unlink);
  const keep = <T,>(rec: Record<string, T>) => {
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (ids.has(k)) out[k] = v;
      else dropped++;
    }
    return out;
  };
  const base: Student = {
    ...doc.base,
    curriculumId: next.id,
    enrollments,
    slotMoves: doc.base.slotMoves.filter((m) => ids.has(m.slotId)),
  };
  return {
    // sections ผูกกับ เทอม+รหัสวิชา ไม่ใช่ช่อง จึงตามไปแผนใหม่ได้ทั้งหมด
    doc: touch(doc, {
      base,
      edits: {
        ...doc.edits,
        fills: keep(doc.edits.fills),
        status: keep(doc.edits.status),
        ...(doc.edits.moves && { moves: keep(doc.edits.moves) }),
        ...(doc.edits.history && { history: doc.edits.history.map(unlink) }),
      },
    }),
    dropped,
  };
}

/**
 * เปลี่ยนปีที่เข้า · moveRecords = เลื่อนปีการศึกษาของทุก record ตามไปด้วย (กล่องอยู่ชั้นปี/เทอมเดิมในผัง)
 * ใช้ตอนตั้งปีที่เข้าผิดมาตั้งแต่แรกแล้วกรอกผ่านผัง: record ถูกบันทึกเป็นปีการศึกษาที่คิดจากปีที่เข้าผิด จึงผิดเท่ากันทุกตัว
 * ไม่เลื่อน = record คงปีการศึกษาจริง (เช่นนำเข้าจากใบเกรด) กล่องจะย้ายคอลัมน์ตามสูตรชั้นปีแทน
 */
export function changeEntryYear(doc: PlanDoc, entryYear: number, moveRecords: boolean): PlanDoc {
  const delta = entryYear - doc.base.entryYear;
  if (!delta) return doc;
  if (!moveRecords) return touch(doc, { base: { ...doc.base, entryYear } });
  const shift = (t: AcademicTerm): AcademicTerm => {
    const [y, sem] = t.split("/");
    return `${Number(y) + delta}/${sem}` as AcademicTerm;
  };
  const status = Object.fromEntries(Object.entries(doc.edits.status).map(([id, e]) => [id, { ...e, term: shift(e.term) }]));
  const sections = doc.edits.sections
    ? Object.fromEntries(
        Object.entries(doc.edits.sections).map(([key, no]) => {
          const [term, code] = key.split("|");
          return [sectionKey(shift(term as AcademicTerm), code), no];
        }),
      )
    : undefined;
  return touch(doc, {
    base: { ...doc.base, entryYear, enrollments: doc.base.enrollments.map((e) => ({ ...e, term: shift(e.term) })) },
    edits: {
      ...doc.edits,
      status,
      ...(sections && { sections }),
      ...(doc.edits.history && { history: doc.edits.history.map((e) => ({ ...e, term: shift(e.term) })) }),
    },
  });
}

/** key ของตอนเรียนที่เลือก: วิชาเดียวกันลงซ้ำในเทอมเดียวไม่ได้ เทอม+รหัสจึงไม่ซ้ำ */
export const sectionKey = (term: AcademicTerm, code: string) => `${term}|${code}`;

/** เลือก/ล้างตอนเรียนของวิชาในเทอมนั้น · null = ยังไม่เลือก */
export function setSection(doc: PlanDoc, term: AcademicTerm, code: string, section: string | null): PlanDoc {
  if (section !== null && !SECTION_RE.test(section)) throw new Error("เลขตอนเรียนไม่ถูกต้อง");
  const sections = { ...doc.edits.sections };
  if (section === null) delete sections[sectionKey(term, code)];
  else sections[sectionKey(term, code)] = section;
  return touch(doc, { edits: { ...doc.edits, sections } });
}

// ---------- ตรวจไฟล์ที่นำเข้า ----------
// ไฟล์มาจากผู้ใช้ (อาจแก้มือหรือผิดรูป) ตรวจทุกช่องก่อนรับ ห้ามเชื่อว่าเป็น PlanDoc ตาม type

const STATUSES: Enrollment["status"][] = ["planned", "enrolled", "passed", "failed", "withdrawn"];
const GRADES: Grade[] = ["A", "B+", "B", "C+", "C", "D+", "D", "F", "S", "U", "W", "I"];
const GEN_ED: GenEdType[] = ["SO", "HU", "SC", "IN", "NO"];

const SECTION_RE = /^\d{1,4}$/;
const SECTION_KEY_RE = /^\d{4}\/(1|2|S)\|\d{7}$/;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isStr = (v: unknown, max = 200): v is string => typeof v === "string" && v.length <= max;
const isTerm = (v: unknown): v is AcademicTerm => typeof v === "string" && ACADEMIC_TERM_RE.test(v);
const isCredits = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 12;

function validStatusEdit(v: unknown): v is StatusEdit {
  if (!isObj(v) || !isTerm(v.term)) return false;
  const status = v.status as StatusEdit["status"];
  if (status !== "none" && !STATUSES.includes(status as Enrollment["status"])) return false;
  const allowed = GRADES_FOR[status];
  if (allowed) return allowed.includes(v.grade as Grade);
  return v.grade === undefined;
}

function validCourse(v: unknown): v is PickedCourse {
  return (
    isObj(v) && isStr(v.code, 12) && /^\d{7}$/.test(v.code) && isStr(v.name, 120) && isCredits(v.credits) &&
    (v.genEdType === undefined || GEN_ED.includes(v.genEdType as GenEdType))
  );
}

function validEnrollment(v: unknown): v is Enrollment {
  return (
    isObj(v) && isTerm(v.term) && isStr(v.code, 12) && isStr(v.name, 120) && isCredits(v.credits) &&
    STATUSES.includes(v.status as Enrollment["status"]) &&
    (v.grade === undefined || GRADES.includes(v.grade as Grade)) &&
    (v.fillsSlot === undefined || isStr(v.fillsSlot, 40)) &&
    (v.slotUnconfirmed === undefined || typeof v.slotUnconfirmed === "boolean")
  );
}

function validPlanTerm(v: unknown): v is PlanTerm {
  return isObj(v) && [1, 2, 3, 4].includes(v.year as number) && [1, 2, "S"].includes(v.sem as 1);
}

function validMove(v: unknown): boolean {
  if (!isObj(v) || !isStr(v.slotId, 40) || !isStr(v.reason, 300) || !validPlanTerm(v.to)) return false;
  return v.row === undefined || (typeof v.row === "number" && v.row >= 0 && v.row < 40);
}

export function parsePlanDoc(raw: unknown): { ok: true; doc: PlanDoc } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error });
  if (!isObj(raw) || raw.version !== 1) return fail("ไม่ใช่ไฟล์แผนการเรียนของเว็บนี้ (หรือเป็นเวอร์ชันที่ไม่รองรับ)");
  const { base, edits } = raw;
  if (!isObj(base) || !isObj(edits)) return fail("ไฟล์ไม่ครบ: ไม่มี base หรือ edits");
  if (typeof base.entryYear !== "number" || base.entryYear < 2500 || base.entryYear > 2700) {
    return fail("ปีที่เข้าเรียนในไฟล์ไม่ถูกต้อง");
  }
  if (!isStr(base.curriculumId, 60) || !templateFor(base.curriculumId)) {
    return fail("ไฟล์นี้ใช้แผนการเรียนที่เว็บยังไม่มี");
  }
  if (!Array.isArray(base.enrollments) || !base.enrollments.every(validEnrollment)) {
    return fail("รายวิชาในไฟล์มีข้อมูลผิดรูปแบบ");
  }
  if (!Array.isArray(base.slotMoves) || !base.slotMoves.every(validMove)) return fail("การย้ายช่องในไฟล์ผิดรูปแบบ");
  if (!isObj(edits.fills) || !Object.values(edits.fills).every((v) => v === null || validCourse(v))) {
    return fail("วิชาที่เติมในไฟล์ผิดรูปแบบ");
  }
  if (!isObj(edits.status) || !Object.values(edits.status).every(validStatusEdit)) {
    return fail("สถานะ/เกรดในไฟล์ผิดรูปแบบ");
  }
  const sections = edits.sections ?? {};
  if (
    !isObj(sections) ||
    !Object.entries(sections).every(([k, v]) => SECTION_KEY_RE.test(k) && typeof v === "string" && SECTION_RE.test(v))
  ) {
    return fail("ตอนเรียนที่เลือกในไฟล์ผิดรูปแบบ");
  }
  const splits = edits.splits ?? {};
  if (!isObj(splits) || !Object.entries(splits).every(([k, v]) => isStr(k, 40) && validParts(v))) {
    return fail("การแบ่งช่องเสรีในไฟล์ผิดรูปแบบ");
  }
  const moves = edits.moves ?? {};
  if (!isObj(moves) || !Object.entries(moves).every(([k, v]) => isStr(k, 40) && validPlanTerm(v))) {
    return fail("การย้ายช่องในไฟล์ผิดรูปแบบ");
  }
  const history = edits.history ?? [];
  if (
    !Array.isArray(history) ||
    !history.every((e) => validEnrollment(e) && (e.status === "failed" || e.status === "withdrawn"))
  ) {
    return fail("ประวัติตก/ถอนในไฟล์ผิดรูปแบบ");
  }
  return {
    ok: true,
    doc: {
      version: 1,
      base: base as unknown as Student,
      edits: {
        fills: edits.fills as PlanDoc["edits"]["fills"],
        status: edits.status as PlanDoc["edits"]["status"],
        sections: sections as Record<string, string>,
        moves: moves as Record<string, PlanTerm>,
        splits: splits as Record<string, number[]>,
        history: history as Enrollment[],
      },
      updatedAt: isStr(raw.updatedAt, 40) ? raw.updatedAt : new Date().toISOString(),
    },
  };
}
