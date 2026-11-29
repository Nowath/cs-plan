import type { Metadata } from "next";
import { GradesApp } from "@/components/grades/grades-app";

export const metadata: Metadata = {
  title: "คาดการณ์เกรด · แผนเรียนวิทย์คอมฯ",
  description: "ใส่เกรดที่คิดว่าจะได้ของแต่ละวิชาในเทอม แล้วดู GPA เทอมนั้นและ GPAX หลังจบเทอม",
};

// เหมือนหน้าอื่น: server ส่งแค่โครง แผนอยู่ในเบราว์เซอร์ของผู้ใช้
export default function Page() {
  return <GradesApp />;
}
