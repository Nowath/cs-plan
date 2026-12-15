import type { Metadata } from "next";
import { ImportApp } from "@/components/planner/import-app";

export const metadata: Metadata = {
  title: "รับแผนที่แชร์มา · OwlPlan",
  // ลิงก์แต่ละอันมีแผนของคนหนึ่งฝังอยู่ ไม่ควรมีหน้านี้ในผลค้นหา
  robots: { index: false, follow: false },
};

// แผนอยู่หลัง # ของลิงก์ ซึ่ง server ไม่เคยได้รับ — อ่านฝั่ง browser ใน ImportApp
export default function Page() {
  return <ImportApp />;
}
