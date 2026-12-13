"use client";

import { useEffect, useRef, useState } from "react";
import type { HandLandmarker } from "@mediapipe/tasks-vision";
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

function draw(canvas: HTMLCanvasElement, hands: TrackedHand[], debug: HandDebug[]) {
  const ctx = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  ctx.lineWidth = 2;
  ctx.font = "14px monospace";
  hands.forEach((hand, i) => {
    const color = COLORS[hand.id % 2];
    ctx.strokeStyle = ctx.fillStyle = color;
    for (const bone of BONES) {
      ctx.beginPath();
      for (const j of bone) ctx.lineTo(hand.points[j].x * w, hand.points[j].y * h);
      ctx.stroke();
    }
    for (const p of hand.points) {
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, 4, 0, 2 * Math.PI);
      ctx.fill();
    }
    const { mode, pinch, fingers } = debug[i];
    const open = fingers.map((on) => (on ? "|" : ".")).join("");
    const text = `${hand.side} ${mode} pinch ${pinch.toFixed(2)} ${open}`;
    const y = 20 + i * 20;
    ctx.fillStyle = "#000a";
    ctx.fillRect(4, y - 15, ctx.measureText(text).width + 8, 20);
    ctx.fillStyle = color;
    ctx.fillText(text, 8, y);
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
          width: 640,
          height: 480,
          frameRate: { ideal: 60 },
          ...(deviceId ? { deviceId } : { facingMode: "user" }),
        },
      });
      if (cancelled) return cleanup();
      setActiveId(stream.getVideoTracks()[0].getSettings().deviceId ?? "");
      video.srcObject = stream;
      await video.play();
      if (cancelled) return;

      setStatus("Cargando el modelo…");
      const created = await createLandmarker();
      if (cancelled) return created.landmarker.close();
      landmarker = created.landmarker;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      let lastFrame = -1;
      let frames = 0;
      let inferenceMs = 0;
      let windowStart = performance.now();

      const loop = () => {
        raf = requestAnimationFrame(loop);
        // Skip repaints without a new camera frame, so FPS counts real detections.
        if (video.currentTime === lastFrame) return;
        lastFrame = video.currentTime;

        const t = performance.now();
        const result = created.landmarker.detectForVideo(video, t);
        inferenceMs += performance.now() - t;
        const raw: RawHand[] = result.landmarks.map((points, i) => ({
          side: result.handedness[i][0].categoryName as Side,
          points: points.map(({ x, y, z }) => ({ x: 1 - x, y, z })),
        }));
        const hands = tracker.update(raw, t, latest.current.smooth);
        draw(canvas, hands, detector.update(hands, t, video.videoWidth / video.videoHeight));

        frames++;
        if (t - windowStart >= 500) {
          const fps = (frames * 1000) / (t - windowStart);
          setStatus(
            `${fps.toFixed(0)} FPS · ${(inferenceMs / frames).toFixed(1)} ms por cuadro · ` +
              `${created.delegate} · manos: ${hands.length}`,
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
          style={{ display: "block", width: "100%", aspectRatio: "4 / 3", transform: "scaleX(-1)" }}
        />
        <canvas
          ref={canvasRef}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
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
