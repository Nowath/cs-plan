"use client";

import { useEffect, useState } from "react";
import { CopyIcon, QrCodeIcon, Share2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { planShareUrl } from "@/lib/plan/share";
import type { PlanDoc } from "@/types/plan";

// แชร์แผนไปอีกเครื่องแบบ "สแกนแล้วได้เลย": QR ของลิงก์ที่ฝังแผนไว้หลัง # (ดู src/lib/plan/share.ts)
// ผู้ใช้เลือกแบบนี้แทนการค้นหาเครื่องรอบๆ เพราะไม่ต้องมี server และข้อมูลไม่ออกจากเครื่อง

type Qr = { size: number; path: string } | "tooLarge";

/** QR เกิน version นี้ (~1.7 KB) จุดถี่จนกล้องมือถือสแกนจากจอคอมแทบไม่ติด — ให้ใช้ลิงก์แทน */
const MAX_QR_VERSION = 30;

async function makeQr(url: string): Promise<Qr> {
  // โหลดตัวสร้าง QR ตอนเปิดหน้าต่างนี้เท่านั้น หน้าอื่นไม่ต้องแบก
  const { encode } = await import("uqr");
  try {
    const qr = encode(url, { ecc: "L", boostEcc: true, maxVersion: MAX_QR_VERSION, border: 2 });
    // path เดียวทั้งรูป (จุดละสี่เหลี่ยม 1×1) — เบากว่า <rect> เป็นพันอัน
    let path = "";
    qr.data.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) path += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return { size: qr.size, path };
  } catch {
    return "tooLarge";
  }
}

export function ShareButton({ doc }: { doc: PlanDoc }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="col-span-2" onClick={() => setOpen(true)}>
        <QrCodeIcon />
        แชร์แผนด้วย QR code
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">{open && <ShareBody doc={doc} />}</DialogContent>
      </Dialog>
    </>
  );
}

function ShareBody({ doc }: { doc: PlanDoc }) {
  const [result, setResult] = useState<{ url: string; qr: Qr } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const url = await planShareUrl(doc, window.location.origin);
      const qr = await makeQr(url);
      if (alive) setResult({ url, qr });
    })();
    return () => {
      alive = false;
    };
  }, [doc]);

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.url);
      toast.success("คัดลอกลิงก์แล้ว");
    } catch {
      toast.error("คัดลอกไม่ได้ เบราว์เซอร์ไม่อนุญาต");
    }
  };

  // share sheet ของเครื่อง (iPhone/Mac มี AirDrop, Android มี Quick Share) — เครื่องที่ไม่มีก็ซ่อนปุ่ม
  // เนื้อหานี้ mount ตอนเปิดหน้าต่างเท่านั้น (ฝั่ง client) จึงเช็ค navigator ตรงนี้ได้โดยไม่ hydrate ไม่ตรง
  const canShare = typeof navigator.share === "function";
  const share = async () => {
    if (!result) return;
    try {
      await navigator.share({ title: "แผนการเรียน OwlPlan", url: result.url });
    } catch (e) {
      // ผู้ใช้ปิด share sheet เอง ไม่ใช่ข้อผิดพลาด
      if ((e as Error).name !== "AbortError") toast.error("แชร์ไม่สำเร็จ ลองคัดลอกลิงก์แทน");
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="font-heading font-medium">แชร์แผนไปอีกเครื่อง</DialogTitle>
        <DialogDescription className="text-pretty">
          สแกนด้วยกล้องมือถือ แล้วกด &ldquo;ใช้แผนนี้&rdquo; บนเครื่องนั้น แผนจะถูกคัดลอกไป ไม่ซิงก์กันหลังจากนี้
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="grid gap-4">
        {/* QR ต้องดำบนขาวเสมอแม้ dark mode — กล้องหลายรุ่นอ่าน QR กลับสีไม่ได้ */}
        <div className="mx-auto aspect-square w-full max-w-64 rounded-xl bg-white p-1 ring-1 ring-border">
          {!result ? (
            <Skeleton className="size-full rounded-lg" />
          ) : result.qr === "tooLarge" ? (
            <p className="grid size-full place-items-center p-4 text-center text-sm text-pretty text-neutral-600">
              แผนนี้ใหญ่เกินกว่าจะสแกนจากจอได้ ใช้ปุ่มคัดลอกลิงก์หรือแชร์ด้านล่างแทน
            </p>
          ) : (
            <svg
              viewBox={`0 0 ${result.qr.size} ${result.qr.size}`}
              shapeRendering="crispEdges"
              className="size-full"
              role="img"
              aria-label="QR code ของลิงก์แผนการเรียน"
            >
              <path d={result.qr.path} fill="black" />
            </svg>
          )}
        </div>

        <div className={canShare ? "grid grid-cols-2 gap-2" : "grid"}>
          <Button variant="outline" onClick={copy} disabled={!result}>
            <CopyIcon />
            คัดลอกลิงก์
          </Button>
          {canShare && (
            <Button variant="outline" onClick={share} disabled={!result}>
              <Share2Icon />
              แชร์…
            </Button>
          )}
        </div>

        <p className="text-sm text-pretty text-muted-foreground">
          ลิงก์มีเกรดและแผนทั้งหมดอยู่ในตัว ใครได้ลิงก์หรือ QR นี้ไปจะเห็นข้อมูลทั้งหมด ส่งให้เฉพาะคนที่ตั้งใจ
        </p>
      </DialogBody>
    </>
  );
}
