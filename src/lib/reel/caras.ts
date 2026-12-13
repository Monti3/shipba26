import type { Caja } from "@/core/dominio/encuadre";

/**
 * Detector de caras para encuadrar el reel. Devuelve cajas normalizadas (0–1) sobre el cuadro
 * sin espejar. Se prueba, en orden: `FaceDetector` del navegador (Shape Detection API: Android
 * y macOS lo traen) y MediaPipe con el modelo corto local (`public/mediapipe`). Si no hay
 * ninguno, `null`: el encuadre queda en el centro.
 */
export type DetectorDeCaras = { nombre: string; detectar(video: HTMLVideoElement): Promise<Caja[]>; cerrar(): void };

type CaraNativa = { boundingBox: { x: number; y: number; width: number; height: number } };
type DetectorNativo = { detect(fuente: CanvasImageSource): Promise<CaraNativa[]> };

const MEDIAPIPE = "/mediapipe";

async function nativo(): Promise<DetectorDeCaras | null> {
  const Clase = (globalThis as unknown as { FaceDetector?: new (o: { fastMode: boolean; maxDetectedFaces: number }) => DetectorNativo }).FaceDetector;
  if (!Clase) return null;
  try {
    const d = new Clase({ fastMode: true, maxDetectedFaces: 4 });
    return {
      nombre: "navegador",
      async detectar(video) {
        const W = video.videoWidth;
        const H = video.videoHeight;
        const caras = await d.detect(video);
        return caras.map(({ boundingBox: b }) => ({ x: b.x / W, y: b.y / H, ancho: b.width / W, alto: b.height / H }));
      },
      cerrar() {},
    };
  } catch {
    return null;
  }
}

async function mediapipe(): Promise<DetectorDeCaras | null> {
  try {
    const { FilesetResolver, FaceDetector } = await import("@mediapipe/tasks-vision");
    const archivos = await FilesetResolver.forVisionTasks(`${MEDIAPIPE}/wasm`);
    // En CPU: el modelo corto tarda pocos milisegundos y no le pelea la GPU al canvas ni a las slides.
    const d = await FaceDetector.createFromOptions(archivos, {
      baseOptions: { modelAssetPath: `${MEDIAPIPE}/blaze_face_short_range.tflite`, delegate: "CPU" },
      runningMode: "VIDEO",
      minDetectionConfidence: 0.5,
    });
    let ultimo = 0;
    return {
      nombre: "mediapipe",
      async detectar(video) {
        const W = video.videoWidth;
        const H = video.videoHeight;
        // MediaPipe exige marcas de tiempo estrictamente crecientes.
        ultimo = Math.max(ultimo + 1, performance.now());
        const { detections } = d.detectForVideo(video, ultimo);
        return detections.flatMap(({ boundingBox: b }) => (b ? [{ x: b.originX / W, y: b.originY / H, ancho: b.width / W, alto: b.height / H }] : []));
      },
      cerrar: () => d.close(),
    };
  } catch {
    return null;
  }
}

let compartido: Promise<DetectorDeCaras | null> | null = null;

/**
 * Un solo detector para toda la sesión (cargar el modelo tarda): quien lo pide primero lo
 * crea y los demás esperan el mismo. `cerrar()` del que se devuelve no hace nada.
 */
export function crearDetectorDeCaras(): Promise<DetectorDeCaras | null> {
  compartido ??= (async () => {
    const d = (await nativo()) ?? (await mediapipe());
    return d && { ...d, cerrar() {} };
  })();
  return compartido;
}

/** Deja el detector cargado antes de salir en vivo, para que el primer reel arranque encuadrado. */
export const precalentarCaras = () => void crearDetectorDeCaras().catch(() => {});
