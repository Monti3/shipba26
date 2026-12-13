# Live Reels — Generador de Reels 9:16 en Vivo (< 5 s)

Genera automáticamente reels verticales `1080x1920` (9:16) estilo dopamínico (subtítulos karaoke palabra por palabra `.ass`, palabras clave resaltadas, título hook arriba los primeros 2 s, zoom suave `1.0→1.1` y emoji en la punchline) a partir de una charla en vivo o grabada.

## 1. Modo prueba (archivos locales simulando tiempo real)

Generar charla de prueba de 10 minutos (video + transcript con timestamps por palabra):
```bash
.venv/bin/python scripts/generate_sample.py
```

Correr todo el pipeline + galería web con un solo comando (`--speed 20` simula 10 min en ~30 s; `--speed 1` es tiempo real 1:1):
```bash
.venv/bin/python run.py --mode test --video ./sample_data/charla_10min.mp4 --transcript ./sample_data/charla_10min.json --speed 20 --keep-web-open
```
Abrí **http://localhost:8080** (o desde el celular en la misma WiFi usando la IP de tu Mac `:8080`) para ver los reels en vivo, descargarlos o tocar **"🎬 Clipear últimos 20 s"**. En consola también podés apretar `c` + Enter para clipear al instante.

## 2. Usar LLM rápido para detección (< 1,5 s)

Sin API key corre automáticamente el **detector heurístico local** (< 2 ms). Para usar un LLM real, exportá cualquiera de estas variables antes de correr `run.py`:
```bash
export GROQ_API_KEY="gsk_..."      # recomendado: llama-3.1-8b-instant (~300 ms)
# o
export GEMINI_API_KEY="AIza..."    # gemini-2.0-flash (~500-900 ms)
# o
export OPENAI_API_KEY="sk-..."     # gpt-4o-mini (~700-1200 ms)
```

## 3. Modo en vivo (RTMP / cámara + WebSocket / archivo JSONL)

Stream RTMP + transcript por WebSocket:
```bash
.venv/bin/python run.py --mode live \
  --video-source rtmp://127.0.0.1/live/charla \
  --transcript-ws ws://127.0.0.1:9000/transcript \
  --offset 0.0
```

Cámara local en macOS (`avfoundation`) + transcript escribiéndose en disco (`JSONL`):
```bash
.venv/bin/python run.py --mode live \
  --video-source "0:0" --input-format avfoundation --reencode-input \
  --transcript ./live_transcript.jsonl
```
Cada línea del `.jsonl` o mensaje del WebSocket acepta:
```json
{"start": 12.4, "end": 16.8, "text": "Frase cerrada.", "words": [{"word": "Frase", "start": 12.4, "end": 14.1}, {"word": "cerrada.", "start": 14.2, "end": 16.8}]}
```
*(Si `words` no viene, se alinean automáticamente por duración proporcional o con `--whisperx` si tenés `whisperx` instalado).*
