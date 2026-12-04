import type { Metadata } from "next";
import { ScheduleApp } from "@/components/schedule/schedule-app";

export const metadata: Metadata = {
  title: "ตารางเรียน · OwlPlan",
  description: "จัดตารางเรียนรายสัปดาห์จากวิชาในแผน พร้อมตรวจเวลาเรียนและวันสอบชนกัน",
};

// เหมือนหน้าผัง: server ส่งแค่โครง แผนและตอนเรียนที่เลือกอยู่ในเบราว์เซอร์ของผู้ใช้
export default function Page() {
  return <ScheduleApp />;
}
