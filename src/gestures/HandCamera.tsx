"use client";

import { useEffect, useRef, useState } from "react";
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { CropWindow, type Crop } from "./cropWindow.ts";
import { GestureDetector } from "./gestureDetector.ts";
import { HandTracker } from "./handTracker.ts";
import type { GestureEvent, HandDebug, RawHand, Side, TrackedHand } from "./types.ts";

const ASSETS = "/mediapipe";
const CAMERA_KEY = "gestures.camera";

type Props = {
  onGesture?: (event: GestureEvent) => void;
  smooth?: boolean;
};

async function createLandmarker(): Promise<{ landmarker: HandLandmarker; delegate: string }> {
  const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
  const fileset = await FilesetResolver.forVisionTasks(`${ASSETS}/wasm`);
  const create = (delegate: "GPU" | "CPU") =>
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${ASSETS}/hand_landmarker.task`, delegate },
      runningMode: "VIDEO",
      numHands: 2,
    });
  try {
    return { landmarker: await create("GPU"), delegate: "GPU" };
  } catch (error) {
    console.warn("GPU delegate failed, using CPU", error);
    return { landmarker: await create("CPU"), delegate: "CPU" };
  }
}

function describeError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "Sin permiso para usar la cámara.";
  if (name === "NotFoundError") return "No se encontró ninguna cámara.";
  if (name === "NotReadableError") return "La cámara está en uso por otro programa.";
  return `No se pudo iniciar: ${error instanceof Error ? error.message : String(error)}`;
}

// Thumb, four fingers and the palm outline.
const BONES = [
  [0, 1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
  [0, 5, 9, 13, 17, 0],
];
const COLORS = ["#22d3ee", "#fb923c"];

function draw(canvas: HTMLCanvasElement, hands: TrackedHand[], debug: HandDebug[], crop: Crop) {
  const ctx = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  const unit = w / 640;
  if (crop.size < 1) {
    ctx.strokeStyle = "#fff8";
    ctx.lineWidth = unit;
    ctx.strokeRect((1 - crop.x - crop.size) * w, crop.y * h, crop.size * w, crop.size * h);
  }
  ctx.font = `${14 * unit}px monospace`;
  hands.forEach((hand, i) => {
    const color = COLORS[hand.id % 2];
    ctx.strokeStyle = ctx.fillStyle = color;
    const [wrist, knuckle] = [hand.points[0], hand.points[9]];
    const palm = Math.hypot((wrist.x - knuckle.x) * w, (wrist.y - knuckle.y) * h);
    const radius = Math.min(4 * unit, palm * 0.06);
    ctx.lineWidth = radius / 2;
    for (const bone of BONES) {
      ctx.beginPath();
      for (const j of bone) ctx.lineTo(hand.points[j].x * w, hand.points[j].y * h);
      ctx.stroke();
    }
    for (const p of hand.points) {
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, radius, 0, 2 * Math.PI);
      ctx.fill();
    }
    const { mode, pinch, fingers } = debug[i];
    const open = fingers.map((on) => (on ? "|" : ".")).join("");
    const text = `${hand.side} ${mode} pinch ${pinch.toFixed(2)} ${open}`;
    const y = (20 + i * 20) * unit;
    ctx.fillStyle = "#000a";
    ctx.fillRect(4 * unit, y - 15 * unit, ctx.measureText(text).width + 8 * unit, 20 * unit);
    ctx.fillStyle = color;
    ctx.fillText(text, 8 * unit, y);
  });
}

export function HandCamera({ onGesture, smooth = true }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ onGesture, smooth });
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [chosenId, setChosenId] = useState("");
  /** The camera actually open: the chosen one may have been unplugged. */
  const [activeId, setActiveId] = useState("");

  useEffect(() => {
    latest.current = { onGesture, smooth };
  }, [onGesture, smooth]);

  useEffect(() => {
    // Before the permission is granted, browsers hide the ids and names.
    const refresh = async () => {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setCameras(devices.filter((d) => d.kind === "videoinput" && d.deviceId));
    };
    const onChange = () => void refresh().catch(console.error);
    onChange();
    navigator.mediaDevices.addEventListener("devicechange", onChange);
    return () => navigator.mediaDevices.removeEventListener("devicechange", onChange);
  }, [activeId]);

  useEffect(() => {
    if (!running) return;
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const tracker = new HandTracker();
    let cropWindow = new CropWindow();
    const detector = new GestureDetector((event) => latest.current.onGesture?.(event));
    let cancelled = false;
    let raf = 0;
    let stream: MediaStream | undefined;
    let landmarker: HandLandmarker | undefined;

    const cleanup = () => {
      cancelAnimationFrame(raf);
      detector.reset();
      stream?.getTracks().forEach((track) => track.stop());
      landmarker?.close();
      stream = landmarker = undefined;
      video.srcObject = null;
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    };

    const start = async () => {
      setStatus("Abriendo la cámara…");
      const deviceId = chosenId || localStorage.getItem(CAMERA_KEY);
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: 1280,
          height: 720,
          frameRate: 30,
          ...(deviceId ? { deviceId } : { facingMode: "user" }),
        },
      });
      if (cancelled) return cleanup();
      // More pixels are what makes the fingers readable from afar, but not at a low frame rate.
      // Not awaited: some cameras never answer, and the size is followed frame by frame.
      stream
        .getVideoTracks()[0]
        .applyConstraints({
          width: { exact: 1920 },
          height: { exact: 1080 },
          frameRate: { min: 24, ideal: 30 },
        })
        .catch(() => {});
      setActiveId(stream.getVideoTracks()[0].getSettings().deviceId ?? "");
      video.srcObject = stream;
      await video.play();
      if (cancelled) return;

      setStatus("Cargando el modelo…");
      const created = await createLandmarker();
      if (cancelled) return created.landmarker.close();
      landmarker = created.landmarker;
      const input = document.createElement("canvas");
      const inputCtx = input.getContext("2d")!;

      // The size can change at any time: phones rotate and cameras switch resolution.
      let size = "";
      const fitTo = (w: number, h: number) => {
        if (size === `${w}x${h}`) return;
        size = `${w}x${h}`;
        canvas.width = w;
        canvas.height = h;
        const scale = Math.min(1, 960 / Math.max(w, h));
        input.width = Math.round(w * scale);
        input.height = Math.round(h * scale);
        inputCtx.imageSmoothingQuality = "high";
        cropWindow = new CropWindow();
      };

      let lastFrame = -1;
      let frames = 0;
      let inferenceMs = 0;
      let windowStart = performance.now();

      const loop = () => {
        raf = requestAnimationFrame(loop);
        // Skip repaints without a new camera frame, so FPS counts real detections.
        if (video.currentTime === lastFrame) return;
        lastFrame = video.currentTime;

        const { videoWidth: w, videoHeight: h } = video;
        if (!w || !h) return;
        fitTo(w, h);
        const aspect = w / h;

        const t = performance.now();
        const crop = cropWindow.current;
        inputCtx.drawImage(
          video,
          crop.x * w,
          crop.y * h,
          crop.size * w,
          crop.size * h,
          0,
          0,
          input.width,
          input.height,
        );
        const result = created.landmarker.detectForVideo(input, t);
        inferenceMs += performance.now() - t;
        const found: RawHand[] = result.landmarks.map((points, i) => ({
          side: result.handedness[i][0].categoryName as Side,
          points: points.map(({ x, y, z }) => ({
            x: crop.x + x * crop.size,
            y: crop.y + y * crop.size,
            z: z * crop.size,
          })),
        }));
        cropWindow.update(found, aspect);
        const raw = found.map((hand) => ({
          ...hand,
          points: hand.points.map((p) => ({ ...p, x: 1 - p.x })),
        }));
        const hands = tracker.update(raw, t, latest.current.smooth);
        draw(canvas, hands, detector.update(hands, t, aspect), crop);

        frames++;
        if (t - windowStart >= 500) {
          const fps = (frames * 1000) / (t - windowStart);
          setStatus(
            `${fps.toFixed(0)} FPS · ${(inferenceMs / frames).toFixed(1)} ms por cuadro · ` +
              `${created.delegate} · manos: ${hands.length} · zoom x${(1 / crop.size).toFixed(1)} · ${size}`,
          );
          frames = inferenceMs = 0;
          windowStart = t;
        }
      };
      loop();
    };

    start().catch((error) => {
      if (cancelled) return;
      console.error(error);
      cleanup();
      setStatus(describeError(error));
      setRunning(false);
    });

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [running, chosenId]);

  const toggle = () => {
    setStatus("");
    setRunning(!running);
  };

  const chooseCamera = (id: string) => {
    localStorage.setItem(CAMERA_KEY, id);
    setChosenId(id);
    setActiveId(id);
  };

  return (
    <div>
      <div style={{ position: "relative", width: 640, maxWidth: "100%", background: "#222" }}>
        <video
          ref={videoRef}
          muted
          playsInline
          style={{ display: "block", width: "100%", aspectRatio: "16 / 9", transform: "scaleX(-1)" }}
        />
        <canvas
          ref={canvasRef}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "contain",
          }}
        />
      </div>
      <button onClick={toggle}>{running ? "Detener" : "Iniciar cámara"}</button>{" "}
      {cameras.length > 0 && (
        <select
          aria-label="Cámara"
          value={activeId || chosenId}
          onChange={(e) => chooseCamera(e.target.value)}
        >
          {!activeId && !chosenId && <option value="">Elegir cámara</option>}
          {cameras.map((camera, i) => (
            <option key={camera.deviceId} value={camera.deviceId}>
              {camera.label || `Cámara ${i + 1}`}
            </option>
          ))}
        </select>
      )}{" "}
      <span>{status}</span>
    </div>
  );
}
