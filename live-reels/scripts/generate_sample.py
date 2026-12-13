#!/usr/bin/env python3
"""Genera un video de charla de prueba de 10 minutos (1280x720 H.264 + AAC)
y un transcript realista en español con timestamps palabra por palabra."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

from live_reels.transcript import estimate_word_timestamps

ROOT = Path(__file__).resolve().parent.parent
SAMPLE_DIR = ROOT / "sample_data"
VIDEO_PATH = SAMPLE_DIR / "charla_10min.mp4"
TRANSCRIPT_PATH = SAMPLE_DIR / "charla_10min.json"

# 10 minutos (600 s) de charla realista con momentos normales y 7 momentos virales claros
SCRIPT_BLOCKS = [
    # 0:00 - 0:42 (Intro normal)
    (2.0, 8.0, "Buenas tardes a todos, gracias por venir hoy a Ship BA en Buenos Aires."),
    (9.0, 16.0, "Antes de empezar quiero agradecer a la organización y a todos los equipos que están construyendo."),
    (17.5, 25.0, "Hoy vamos a hablar de cómo construir productos de inteligencia artificial que realmente sirvan."),
    (26.0, 34.0, "Muchos equipos arrancan eligiendo el modelo más grande antes de entender al usuario."),
    # Momento viral 1 (0:36 - 0:55)
    (36.0, 41.5, "¿Sabían que el 90% de los proyectos de IA fracasan por un solo error?"),
    (42.0, 48.0, "Construyen durante tres meses sin hablar con un solo usuario real en la calle."),
    (48.5, 54.5, "Si no lo probás en 48 horas, estás construyendo un museo, no un producto!"),
    # Transición (0:58 - 1:32)
    (58.0, 66.0, "Cuando empezamos nuestro primer prototipo cometimos exactamente ese mismo error de manual."),
    (67.5, 76.0, "Pasamos semanas ajustando detalles internos que a nadie le importaban demasiado."),
    (78.0, 88.0, "Después decidimos salir a mostrar la versión rota a diez personas distintas."),
    # Momento viral 2 (1:35 - 1:56)
    (95.0, 101.0, "Acá va el secreto que nadie te cuenta sobre la latencia en productos en vivo!"),
    (101.5, 108.5, "Un modelo 10% más inteligente que tarda 8 segundos pierde siempre contra uno rápido de 1 segundo."),
    (109.0, 115.5, "En tiempo real la velocidad no es un detalle técnico, es toda la experiencia!"),
    # Transición (2:02 - 2:45)
    (122.0, 132.0, "Pensemos en cómo funciona una conversación humana normal en cualquier escenario."),
    (134.0, 145.0, "Cuando alguien hace una pausa larga uno siente inmediatamente que algo se rompió."),
    (147.0, 158.0, "Por eso diseñamos la arquitectura con buffers circulares y decisiones incrementales."),
    # Momento viral 3 (2:50 - 3:10)
    (170.0, 176.5, "¿Por qué el 80% de las charlas técnicas se olvidan a los 5 minutos?"),
    (177.0, 183.5, "Porque nadie retiene diapositivas llenas de texto plano mientras el orador habla rápido."),
    (184.0, 190.0, "Cuando el cerebro ve la idea dibujarse en vivo, la recuerda diez veces más!"),
    # Transición (3:18 - 4:02)
    (198.0, 210.0, "En los últimos meses probamos esto en clases universitarias y en charlas de tecnología."),
    (212.0, 224.0, "La primera versión se trababa cada vez que el hablante corregía una frase sobre la marcha."),
    (226.0, 238.0, "Tuvimos que repensar cómo guardar la memoria de la conversación sin perder contexto."),
    # Momento viral 4 (4:10 - 4:30)
    (250.0, 256.5, "Ojo con esta trampa mortal cuando hacés demos de IA en un hackathon!"),
    (257.0, 263.5, "Nunca dependas de un solo proveedor en la nube sin un plan B local automático."),
    (264.0, 270.0, "El WiFi del evento siempre cae justo dos minutos antes de subir al escenario!"),
    # Transición (4:38 - 5:22)
    (278.0, 290.0, "Ahora veamos cómo se organiza el equipo para llegar bien al final de la jornada."),
    (292.0, 304.0, "Dividimos el trabajo en piezas pequeñas con contratos claros desde la primera hora."),
    (306.0, 318.0, "Así cada persona puede probar su parte sin bloquear al resto del grupo."),
    # Momento viral 5 (5:30 - 5:50)
    (330.0, 336.0, "Escuchen este dato real: un clip publicado en 5 segundos tiene 4 veces más alcance!"),
    (336.5, 343.0, "Si lo subís tres días después, la conversación del evento ya murió por completo."),
    (343.5, 349.5, "El mejor momento para compartir una gran idea es mientras el público todavía aplaude!"),
    # Transición (5:58 - 6:48)
    (358.0, 372.0, "También estuvimos mirando cómo editar subtítulos sin depender de programas pesados."),
    (374.0, 388.0, "Con ffmpeg y archivos ASS podés renderizar texto nítido con borde grueso en menos de dos segundos."),
    (390.0, 404.0, "Lo más importante es no reencodear el video de entrada cuando cortás el segmento."),
    # Momento viral 6 (6:55 - 7:15)
    (415.0, 421.5, "¿La mayor mentira del desarrollo de software hoy en día?"),
    (422.0, 428.5, "Creer que necesitás 20 microservicios antes de tener tus primeros 100 usuarios activos."),
    (429.0, 435.0, "Un buen script simple en producción vale más que diez arquitecturas en un PowerPoint!"),
    # Transición (7:25 - 8:20)
    (445.0, 460.0, "Cuando el producto empieza a crecer ahí sí medís cuellos de botella con números reales."),
    (462.0, 478.0, "Cada milisegundo que ahorrás en el pipeline se nota directamente en la experiencia final."),
    (480.0, 495.0, "Por eso registramos por separado el tiempo de detección, corte y render de cada clip."),
    # Momento viral 7 (8:30 - 8:50)
    (510.0, 516.5, "Atención a la regla de oro para ganar cualquier hackathon en 12 horas!"),
    (517.0, 523.5, "Cortá el 70% de las features y dejá funcionando de punta a punta una sola cosa increíble."),
    (524.0, 530.0, "Una demo viva que sorprende siempre le gana a una promesa perfecta en slides!"),
    # Cierre (9:00 - 9:55)
    (540.0, 555.0, "Muchas gracias a todos por escuchar hasta acá y por compartir esta jornada."),
    (557.0, 572.0, "Si quieren probar el repositorio o sumar ideas, vamos a estar acá todo el día."),
    (575.0, 592.0, "Ahora abrimos espacio para preguntas del público antes de pasar al siguiente equipo."),
]


def build_transcript() -> None:
    segments = []
    for idx, (start, end, text) in enumerate(SCRIPT_BLOCKS, start=1):
        words = estimate_word_timestamps(text, start, end)
        segments.append(
            {
                "id": idx,
                "start": start,
                "end": end,
                "text": text,
                "words": [{"word": w.word, "start": w.start, "end": w.end} for w in words],
            }
        )
    SAMPLE_DIR.mkdir(parents=True, exist_ok=True)
    TRANSCRIPT_PATH.write_text(
        json.dumps({"duration_s": 600.0, "segments": segments}, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"Transcript generado: {TRANSCRIPT_PATH} ({len(segments)} frases)")


def build_video() -> None:
    SAMPLE_DIR.mkdir(parents=True, exist_ok=True)
    if VIDEO_PATH.exists():
        print(f"Video ya existe: {VIDEO_PATH}")
        return
    # Video 16:9 1280x720 30fps de 600 s con keyframes cada 2 s (-g 60) para corte HLS exacto
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=1280x720:rate=30:duration=600",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=220:sample_rate=44100:duration=600",
        "-c:v",
        "h264_videotoolbox",
        "-b:v",
        "1800k",
        "-g",
        "60",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        str(VIDEO_PATH),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        # Fallback a libx264 ultrafast si no hay videotoolbox
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=1280x720:rate=30:duration=600",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=220:sample_rate=44100:duration=600",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            "28",
            "-g",
            "60",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            str(VIDEO_PATH),
        ]
        subprocess.run(cmd, check=True)
    print(f"Video de prueba 10 min generado: {VIDEO_PATH}")


if __name__ == "__main__":
    build_transcript()
    build_video()
