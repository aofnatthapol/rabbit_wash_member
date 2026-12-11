import { useEffect, useRef, useState } from "react";
import { QrCode } from "lucide-react";
import { memberCodeSchema } from "../../shared/points";

function cameraError(error: unknown) {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "ยังไม่ได้อนุญาตให้ใช้กล้อง เปิดสิทธิ์ในเบราว์เซอร์หรือกรอกรหัสสมาชิกแทนได้";
  }
  return "เปิดกล้องไม่สำเร็จ ตรวจการเชื่อมต่อกล้องหรือกรอกรหัสสมาชิกแทนได้";
}

export function MemberQrScanner({ onScan, onManual }: {
  onScan: (code: string) => void; onManual: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"starting" | "ready" | "failed">("starting");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    const preview = video.current;

    function stop() {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      if (preview) preview.srcObject = null;
    }

    function fail(reason: string) {
      stop();
      setStatus("failed");
      setMessage(reason);
    }

    function pauseWhenHidden() {
      if (document.hidden && !stopped) fail("กล้องหยุดเมื่อออกจากหน้านี้ กดเปิดกล้องอีกครั้งเพื่อสแกนต่อ");
    }

    async function start() {
      if (!preview || !navigator.mediaDevices?.getUserMedia) {
        fail("อุปกรณ์หรือเบราว์เซอร์นี้เปิดกล้องไม่ได้ กรุณากรอกรหัสสมาชิกหรือเบอร์โทร");
        return;
      }
      try {
        const opened = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 960 } }, audio: false,
        });
        if (stopped) {
          opened.getTracks().forEach(track => track.stop());
          return;
        }
        stream = opened;
        preview.srcObject = opened;
        const { default: decode } = await import("jsqr");
        if (stopped) return;
        await preview.play();
        if (stopped) return;
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) {
          fail("เครื่องนี้อ่าน QR จากกล้องไม่ได้ กรุณากรอกรหัสสมาชิกหรือเบอร์โทร");
          return;
        }
        setStatus("ready");

        function scanFrame() {
          if (stopped) return;
          if (preview && context && preview.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && preview.videoWidth) {
            const scale = Math.min(1, 640 / Math.max(preview.videoWidth, preview.videoHeight));
            canvas.width = Math.round(preview.videoWidth * scale);
            canvas.height = Math.round(preview.videoHeight * scale);
            context.drawImage(preview, 0, 0, canvas.width, canvas.height);
            const frame = context.getImageData(0, 0, canvas.width, canvas.height);
            const qr = decode(frame.data, frame.width, frame.height, { inversionAttempts: "dontInvert" });
            if (qr) {
              const code = memberCodeSchema.safeParse(qr.data);
              if (code.success) {
                stop();
                onScan(code.data);
                return;
              }
              setMessage("QR นี้ไม่ใช่รหัสสมาชิก Rabbit Wash กรุณาสแกน QR บนบัตรสมาชิก");
            }
          }
          timer = window.setTimeout(scanFrame, 160);
        }
        scanFrame();
      } catch (error) {
        if (!stopped) fail(cameraError(error));
      }
    }

    document.addEventListener("visibilitychange", pauseWhenHidden);
    void start();
    return () => {
      document.removeEventListener("visibilitychange", pauseWhenHidden);
      stop();
    };
  }, [attempt, onScan]);

  return <section className="card staff-earn-entry" aria-labelledby="member-qr-heading">
    <h2 id="member-qr-heading" className="app-section-title"><QrCode size={21} aria-hidden="true" />สแกน QR บัตรสมาชิก</h2>
    <div className="staff-camera-preview" hidden={status === "failed"}>
      <video ref={video} autoPlay muted playsInline aria-label="ภาพจากกล้องสำหรับสแกนบัตรสมาชิก" />
    </div>
    {status === "starting" && <p role="status">กำลังเปิดกล้อง…</p>}
    {status === "ready" && <p role="status">{message || "ถือ QR บนบัตรสมาชิกให้อยู่กลางภาพ"}</p>}
    {status === "failed" && <p className="notice error" role="alert">{message}</p>}
    <div className="actions">
      {status === "failed" && <button className="button" type="button" onClick={() => {
        setStatus("starting");
        setMessage("");
        setAttempt(value => value + 1);
      }}>เปิดกล้องอีกครั้ง</button>}
      <button className="button secondary" type="button" onClick={onManual}>กรอกรหัสสมาชิกหรือเบอร์โทร</button>
    </div>
  </section>;
}
