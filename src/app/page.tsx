import { PlannerApp } from "@/components/planner/planner-app";

// server ส่งแค่โครงหน้า แผนของแต่ละคนอยู่ในเบราว์เซอร์ของคนนั้น (ดู src/lib/plan/store.ts)
export default function Page() {
  return <PlannerApp />;
}
