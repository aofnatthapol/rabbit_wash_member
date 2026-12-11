import { useEffect, useRef, useState } from "react";
import { Flashlight, FlashlightOff, Images } from "lucide-react";
import { memberCodeSchema } from "../../shared/points";

function cameraError(error: unknown) {
  return error instanceof DOMException && error.name === "NotAllowedError"
    ? "ยังไม่ได้อนุญาตให้ใช้กล้อง สามารถเลือกภาพจากอัลบั้มได้"
    : "เปิดกล้องไม่ได้ สามารถเลือกภาพจากอัลบั้มได้";
}

function hasTorch(track: MediaStreamTrack) {
  const capabilities: (MediaTrackCapabilities & { torch?: boolean | boolean[] }) | undefined = track.getCapabilities?.();
  return capabilities?.torch === true || (Array.isArray(capabilities?.torch) && capabilities.torch.includes(true));
}

function cameraFrame(video: HTMLVideoElement, guide: HTMLElement, context: CanvasRenderingContext2D) {
  const view = video.getBoundingClientRect();
  const scanBounds = guide.getBoundingClientRect();
  // Map the visible guide through the video's centered object-fit: cover.
  const cover = Math.max(view.width / video.videoWidth, view.height / video.videoHeight);
  const left = (video.videoWidth - view.width / cover) / 2 + (scanBounds.left - view.left) / cover;
  const top = (video.videoHeight - view.height / cover) / 2 + (scanBounds.top - view.top) / cover;
  const size = scanBounds.width / cover;
  const output = Math.min(640, Math.ceil(size));
  if (!Number.isFinite(output) || output < 1) return;
  context.canvas.width = output;
  context.canvas.height = output;
  context.drawImage(video, left, top, size, size, 0, 0, output, output);
  return context.getImageData(0, 0, output, output);
}

export function MemberQrScanner({ onScan }: { onScan: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const album = useRef<HTMLInputElement>(null);
  const liveTrack = useRef<MediaStreamTrack | null>(null);
  const [track, setTrack] = useState<MediaStreamTrack>();
  const [attempt, setAttempt] = useState(0);
  const [cameraMessage, setCameraMessage] = useState("");
  const [photoMessage, setPhotoMessage] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchPending, setTorchPending] = useState(false);

  useEffect(() => {
    if (photo) return;
    const preview = video.current;
    const target = guide.current;
    if (!preview || !target) return;
    let generation = 0;
    let stream: MediaStream | undefined;
    let timer: number | undefined;

    function stop() {
      generation += 1;
      window.clearTimeout(timer);
      liveTrack.current = null;
      stream?.getTracks().forEach(item => item.stop());
      stream = undefined;
      if (preview) preview.srcObject = null;
    }

    async function start() {
      if (document.hidden || !preview || !target) return;
      const current = ++generation;
      setTrack(undefined);
      setCameraMessage("");
      setTorchOn(false);
      setTorchPending(false);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraMessage("เบราว์เซอร์นี้เปิดกล้องไม่ได้ สามารถเลือกภาพจากอัลบั้มได้");
        return;
      }
      try {
        const opened = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 960 } }, audio: false,
        });
        if (generation !== current) {
          opened.getTracks().forEach(item => item.stop());
          return;
        }
        stream = opened;
        preview.srcObject = opened;
        const { default: decode } = await import("jsqr");
        if (generation !== current) return;
        await preview.play();
        if (generation !== current) return;
        const activeTrack = opened.getVideoTracks()[0];
        const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        if (!activeTrack || !context) throw new Error("Missing camera track or canvas");
        liveTrack.current = activeTrack;
        setTrack(activeTrack);
        activeTrack.addEventListener("ended", () => {
          if (generation !== current) return;
          stop();
          setTrack(undefined);
          setCameraMessage("กล้องหยุดทำงาน สามารถเลือกภาพจากอัลบั้มได้");
        }, { once: true });

        function scanFrame() {
          if (generation !== current) return;
          if (preview && target && context && preview.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
            && preview.videoWidth && preview.videoHeight) {
            const frame = cameraFrame(preview, target, context);
            const qr = frame && decode(frame.data, frame.width, frame.height, { inversionAttempts: "dontInvert" });
            if (qr) {
              const code = memberCodeSchema.safeParse(qr.data);
              if (code.success) {
                stop();
                onScan(code.data);
                return;
              }
              setCameraMessage("QR นี้ไม่ใช่รหัสสมาชิก Rabbit Wash");
            } else setCameraMessage("");
          }
          timer = window.setTimeout(scanFrame, 160);
        }
        scanFrame();
      } catch (error) {
        if (generation !== current) return;
        stop();
        setCameraMessage(cameraError(error));
      }
    }

    function onVisibilityChange() {
      if (document.hidden) {
        stop();
        setTrack(undefined);
      } else void start();
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    void start();
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      stop();
    };
  }, [attempt, onScan, photo]);

  useEffect(() => {
    if (!photo) return;
    let cancelled = false;
    const url = URL.createObjectURL(photo);
    async function readPhoto() {
      try {
        const image = new Image();
        image.src = url;
        const [{ default: decode }] = await Promise.all([import("jsqr"), image.decode()]);
        if (cancelled) return;
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Missing canvas");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const frame = context.getImageData(0, 0, canvas.width, canvas.height);
        const qr = decode(frame.data, frame.width, frame.height);
        const code = memberCodeSchema.safeParse(qr?.data);
        if (code.success) {
          onScan(code.data);
          return;
        }
        setPhotoMessage("ไม่พบ QR สมาชิกในรูป");
      } catch {
        if (cancelled) return;
        setPhotoMessage("เปิดรูปนี้ไม่ได้ กรุณาเลือกรูปอื่น");
      }
      setPhoto(null);
    }
    void readPhoto();
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [onScan, photo]);

  async function toggleTorch() {
    if (!track || liveTrack.current !== track || torchPending) return;
    const nextTorch = !torchOn;
    setPhotoMessage("");
    setTorchPending(true);
    try {
      const constraint: MediaTrackConstraintSet & { torch: boolean } = { torch: nextTorch };
      await track.applyConstraints({ advanced: [constraint] });
      if (liveTrack.current !== track) return;
      const settings: MediaTrackSettings & { torch?: boolean } = track.getSettings();
      if (typeof settings.torch === "boolean" && settings.torch !== nextTorch) {
        throw new Error("Camera did not apply the torch setting");
      }
      setTorchOn(nextTorch);
    } catch {
      if (liveTrack.current !== track) return;
      if (nextTorch) {
        setPhotoMessage("เปิดแฟลชไม่ได้");
      } else {
        // Release the camera to extinguish the lamp if the track cannot turn it off.
        setAttempt(value => value + 1);
      }
    } finally {
      if (liveTrack.current === track) setTorchPending(false);
    }
  }

  const message = photo ? "กำลังอ่านรูป…" : photoMessage || cameraMessage || (!track ? "กำลังเปิดกล้อง…" : "");
  return <section className="staff-camera-preview" aria-label="กล้องสแกนบัตรสมาชิก">
    <video ref={video} autoPlay muted playsInline aria-hidden="true" />
    <div ref={guide} className="staff-camera-guide" aria-hidden="true" />
    {message && <p className="staff-camera-status" role="status">{message}</p>}
    <div className="staff-camera-controls">
      {track && !photo && hasTorch(track) &&
        <button className="staff-camera-tool" type="button" aria-label="แฟลชกล้อง"
          aria-pressed={torchOn} disabled={torchPending} onClick={() => void toggleTorch()}>
          {torchOn ? <Flashlight size={22} aria-hidden="true" /> : <FlashlightOff size={22} aria-hidden="true" />}
        </button>}
      <input ref={album} type="file" accept="image/*" hidden onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (!file) return;
        setPhotoMessage("");
        setPhoto(file);
      }} />
      <button className="staff-camera-tool staff-camera-album" type="button" aria-label="เลือกรูปจากอัลบั้ม"
        disabled={!!photo} onClick={() => album.current?.click()}><Images size={22} aria-hidden="true" /></button>
    </div>
  </section>;
}
