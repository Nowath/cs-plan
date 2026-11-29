import { useEffect, useState } from "react";

/**
 * true ก็ต่อเมื่อ flag เป็น true ต่อเนื่องนานเกิน delay — ปิดทันทีเมื่อ flag เป็น false
 * ใช้กับ skeleton: ข้อมูลที่มาเร็ว (cache) ไม่ต้องโชว์ skeleton แวบเดียวแล้วหาย ซึ่งรบกวนสายตากว่าไม่โชว์
 * ต่างจาก useDebouncedValue ที่เริ่มจากค่าปัจจุบันทันที จึงกันการแวบตอน mount ใหม่ไม่ได้
 */
export function useDelayedFlag(flag: boolean, delay = 200): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!flag) return;
    const id = setTimeout(() => setLate(true), delay);
    return () => {
      clearTimeout(id);
      setLate(false);
    };
  }, [flag, delay]);
  return flag && late;
}
