from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, StreamingResponse
from pydantic import BaseModel

from .bridge import TranscriptBroadcaster
from .live_ingest import WebSocketVideoBuffer
from .luts import DEFAULT_LUTS_DIR, list_available_luts
from .pipeline import LiveReelsPipeline
from .sentient import SentientLiveWatcher

logger = logging.getLogger("live_reels.web")


class LiveTranscriptPayload(BaseModel):
    start: float
    end: float
    text: str
    words: Optional[list[dict]] = None
    auto_detect: bool = True


class LutSelectPayload(BaseModel):
    lut_id: str


class LutUploadPayload(BaseModel):
    filename: str
    content: str


class StudioSettingsPayload(BaseModel):
    framing_preset: Optional[str] = None
    stt_provider: Optional[str] = None
    stt_api_key: Optional[str] = None
    stt_vocab_prompt: Optional[str] = None
    remove_silences: Optional[bool] = None


class SentientConfigPayload(BaseModel):
    enabled: Optional[bool] = None
    min_topic_s: Optional[float] = None
    max_topic_s: Optional[float] = None


GALLERY_HTML = r"""<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Live Reels — Estudio & Galería en Vivo</title>
  <style>
    :root {
      --bg: #0b0d12;
      --card: #141923;
      --card2: #10141d;
      --border: #252e40;
      --fg: #f3f4f6;
      --muted: #9ca3af;
      --accent: #7c3aed;
      --red: #ef4444;
      --ok: #10b981;
      --warn: #f59e0b;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--fg);
      padding: 16px;
    }
    .wrap { max-width: 1160px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--border);
    }
    h1 { margin: 0; font-size: 20px; }
    .sub { margin: 2px 0 0; font-size: 13px; color: var(--muted); }
    .controls { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }

    button {
      font-family: inherit;
      cursor: pointer;
      border: 1px solid transparent;
      border-radius: 10px;
      font-weight: 700;
      font-size: 13.5px;
      padding: 9px 15px;
      transition: filter 0.15s ease, transform 0.08s ease;
    }
    button:hover:not(:disabled) { filter: brightness(1.1); }
    button:active:not(:disabled) { transform: scale(0.98); }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-primary { background: var(--accent); color: #fff; }
    .btn-live { background: var(--ok); color: #052e16; }
    .btn-stop { background: #374151; color: #f9fafb; border-color: #4b5563; }
    .btn-clip {
      background: linear-gradient(135deg, #f97316, #ec4899);
      color: #fff;
      font-size: 15px;
      padding: 12px 18px;
      width: 100%;
    }
    kbd {
      background: rgba(0, 0, 0, 0.35);
      border: 1px solid rgba(255, 255, 255, 0.25);
      border-radius: 5px;
      padding: 1px 6px;
      font-family: ui-monospace, Menlo, monospace;
      font-size: 12px;
    }

    .studio {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 16px;
      display: grid;
      grid-template-columns: minmax(0, 380px) minmax(0, 1fr);
      gap: 18px;
      align-items: start;
    }
    @media (max-width: 900px) {
      .studio { grid-template-columns: 1fr; }
    }
    .cam-wrap {
      position: relative;
      width: 100%;
      max-width: 100%;
      align-self: start;
      background: #000;
      border-radius: 12px;
      overflow: hidden;
      contain: layout paint;
      aspect-ratio: 16 / 9;
      border: 1px solid var(--border);
    }
    .cam-wrap video {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
      object-fit: cover;
      transform: scaleX(-1);
    }
    .crop-guide {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 50%;
      transform: translateX(-50%);
      aspect-ratio: 9 / 16;
      height: 100%;
      border-left: 2px dashed rgba(250, 204, 21, 0.7);
      border-right: 2px dashed rgba(250, 204, 21, 0.7);
      pointer-events: none;
    }
    .rec-badge {
      position: absolute;
      top: 10px;
      left: 10px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
      background: rgba(0, 0, 0, 0.72);
      color: #e5e7eb;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .rec-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #6b7280;
    }
    .rec-badge.on .rec-dot {
      background: var(--red);
      box-shadow: 0 0 8px var(--red);
    }
    .studio-right {
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      gap: 12px;
      min-width: 0;
    }
    .studio-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .transcript-box {
      background: var(--card2);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 12px;
      min-height: 92px;
      max-height: 130px;
      overflow-y: auto;
      font-size: 13px;
      line-height: 1.5;
    }
    .transcript-interim { color: #facc15; font-style: italic; }
    .transcript-final { color: var(--fg); }
    .toast {
      font-size: 12.5px;
      padding: 8px 12px;
      border-radius: 8px;
      background: rgba(124, 58, 237, 0.16);
      color: #ddd6fe;
      display: none;
    }
    .toast.show { display: block; }
    .toast.ok { background: rgba(16, 185, 129, 0.16); color: #6ee7b7; }
    .toast.err { background: rgba(239, 68, 68, 0.18); color: #fca5a5; }

    .toggle-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      color: var(--muted);
      cursor: pointer;
    }
    .mic-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .mic-row > label:first-child { min-width: 118px; white-space: nowrap; }
    .panel-group {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px;
      background: var(--card2);
      border: 1px solid var(--border);
      border-radius: 12px;
    }
    .panel-title {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
      margin: 0;
    }
    .panel-group .mic-select { background: var(--card); }
    .panel-group .mic-row { flex-wrap: nowrap; }
    .panel-group .mic-select { min-width: 0 !important; }
    .panel-group .vu-wrap { width: 56px; }
    .panel-group label.btn-stop { white-space: nowrap; }
    .mic-select {
      flex: 1;
      min-width: 190px;
      background: var(--card2);
      color: var(--fg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 7px 10px;
      font-size: 12.5px;
      font-family: inherit;
    }
    .vu-wrap {
      width: 90px;
      height: 10px;
      background: var(--card2);
      border: 1px solid var(--border);
      border-radius: 999px;
      overflow: hidden;
      flex-shrink: 0;
    }
    .vu-bar {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #10b981, #facc15, #ef4444);
      transition: width 0.06s linear;
    }
    .pill {
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      background: #1f2937;
      color: var(--fg);
    }
    .pill.ok { background: rgba(16, 185, 129, 0.16); color: #34d399; }
    .pill.warn { background: rgba(245, 158, 11, 0.16); color: #fbbf24; }

    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .section-head h2 { margin: 0; font-size: 16px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
      gap: 16px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .video-box {
      position: relative;
      background: #000;
      aspect-ratio: 9 / 16;
      width: 100%;
      overflow: hidden;
      contain: layout paint;
    }
    .video-box video {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
      object-fit: cover;
    }
    .meta { padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
    .title { font-size: 14.5px; font-weight: 700; margin: 0; }
    .row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .lat { font-family: ui-monospace, Menlo, monospace; font-size: 11.5px; color: var(--muted); }
    .transcript { font-size: 12px; color: var(--muted); margin: 0; line-height: 1.4; }
    a.dl-btn {
      display: block;
      text-align: center;
      text-decoration: none;
      background: #2563eb;
      color: #fff;
      font-weight: 700;
      padding: 9px 12px;
      border-radius: 8px;
      margin-top: 4px;
      font-size: 13.5px;
    }
    .empty {
      text-align: center;
      color: var(--muted);
      padding: 40px 16px;
      border: 1px dashed var(--border);
      border-radius: 14px;
      grid-column: 1 / -1;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Live Reels — Demo en Vivo</h1>
        <p class="sub">Hablá frente a la cámara: genera reels automáticos o apretá <kbd>R</kbd> para clipear los últimos 10 s.</p>
      </div>
      <div class="controls">
        <span class="pill" id="count-pill">0 reels</span>
      </div>
    </header>

    <!-- ESTUDIO EN VIVO (CÁMARA + MICRÓFONO) -->
    <section class="studio">
      <div class="cam-wrap">
        <video id="cam-preview" autoplay muted playsinline></video>
        <div class="crop-guide" title="Guía de encuadre vertical 9:16"></div>
        <div id="rec-badge" class="rec-badge"><span class="rec-dot"></span><span id="rec-text">Cámara apagada</span></div>
      </div>

      <div class="studio-right">
        <div class="studio-top">
          <div class="controls">
            <button id="btn-start-live" class="btn-live" type="button">🎥 Iniciar Cámara y Micrófono</button>
            <button id="btn-stop-live" class="btn-stop" type="button" disabled>Detener</button>
          </div>
          <div class="controls">
            <label class="toggle-label">
              <input id="chk-silences" type="checkbox" checked />
              ✂️ Sacar silencios y muletillas
            </label>
            <label class="toggle-label">
              <input id="chk-auto" type="checkbox" checked />
              Auto-detectar
            </label>
          </div>
        </div>

        <div class="panel-group">
        <p class="panel-title">Entrada</p>
        <div class="mic-row">
          <label for="mic-select" style="font-size: 12.5px; color: var(--muted); font-weight: 600;">🎙️ Micrófono:</label>
          <select id="mic-select" class="mic-select">
            <option value="">Micrófono predeterminado del sistema</option>
          </select>
          <button id="btn-refresh-mics" class="btn-stop" type="button" style="padding: 6px 10px; font-size: 12px;" title="Actualizar lista de micrófonos">↻</button>
          <div class="vu-wrap" title="Nivel de entrada del micrófono">
            <div id="vu-bar" class="vu-bar"></div>
          </div>
        </div>

        <div class="mic-row">
          <label for="lut-select" style="font-size: 12.5px; color: var(--muted); font-weight: 600;">🎨 LUT / Imagen:</label>
          <select id="lut-select" class="mic-select">
            <option value="clean">✨ Limpio Broadcast (Denoise + Nitidez)</option>
          </select>
          <label class="btn-stop" style="padding: 6px 10px; font-size: 12px; border-radius: 10px; font-weight: 700; cursor: pointer;">
            + Subir .cube
            <input id="lut-upload" type="file" accept=".cube" style="display: none;" />
          </label>
        </div>

        </div>

        <div class="panel-group">
        <p class="panel-title">Salida y subtítulos</p>
        <div class="mic-row">
          <label for="framing-select" style="font-size: 12.5px; color: var(--muted); font-weight: 600;">📐 Encuadre:</label>
          <select id="framing-select" class="mic-select" style="min-width: 150px;">
            <option value="portrait">Retrato / Webcam (ojos arriba)</option>
            <option value="closeup">Primer plano (más cerca)</option>
            <option value="centered">Centrado clásico 9:16</option>
          </select>
        </div>
        <div class="mic-row">
          <label for="stt-provider" style="font-size: 12.5px; color: var(--muted); font-weight: 600;">🧠 STT:</label>
          <select id="stt-provider" class="mic-select" style="min-width: 155px;">
            <option value="local">Whisper Local (offline)</option>
            <option value="elevenlabs">ElevenLabs Scribe v1</option>
            <option value="groq">Groq Whisper v3 Turbo</option>
          </select>
        </div>

        <div class="mic-row">
          <input id="stt-vocab" class="mic-select" type="text" placeholder="Vocabulario del tema (ej: impresora 3D, G-code, slicer, SolidWorks)" />
          <input id="stt-key" class="mic-select" type="password" placeholder="API Key (ElevenLabs o Groq)" style="display: none; max-width: 210px;" />
        </div>
        </div>

        <div class="mic-row" style="background: rgba(124, 58, 237, 0.12); border: 1px solid rgba(124, 58, 237, 0.35); border-radius: 10px; padding: 8px 10px;">
          <label class="toggle-label" style="color: #e9d5ff; font-weight: 700;">
            <input id="chk-sentient" type="checkbox" />
            🧠 Modo Sentient (30s+ por tópico)
          </label>
          <select id="sentient-range" class="mic-select" style="max-width: 175px;">
            <option value="30:65">30 – 65 s por tópico</option>
            <option value="45:90">45 – 90 s (profundo)</option>
            <option value="20:45">20 – 45 s (dinámico)</option>
          </select>
          <span class="pill" id="sentient-pill" style="background: rgba(124,58,237,0.28); color: #e9d5ff;">Apagado</span>
        </div>

        <div class="row">
          <span class="pill ok" id="stt-pill">Subtítulos: Whisper Local (es) listo</span>
          <span class="pill" id="buf-pill">Buffer HLS: 0 s</span>
          <span class="pill" id="topic-pill" style="display: none;">Tópico: —</span>
        </div>

        <div id="transcript-box" class="transcript-box">
          <span style="color: var(--muted)">Iniciá la cámara y empezá a hablar. Lo que digas va a aparecer acá con subtítulos karaoke automáticos...</span>
        </div>

        <div id="toast" class="toast"></div>

        <div class="mic-row">
          <select id="clip-mode" class="mic-select" style="max-width: 245px;">
            <option value="smart_22">✨ Auto-extender idea (10→22 s)</option>
            <option value="smart_45">🧠 Tópico largo (30→60 s)</option>
            <option value="smart_30">✨ Auto-extender (15→30 s)</option>
            <option value="fixed_15">15 s exactos</option>
            <option value="fixed_20">20 s exactos</option>
            <option value="fixed_10">10 s exactos</option>
          </select>
          <button id="btn-clip-10" class="btn-clip" type="button" style="flex: 1; width: auto;">
            ⚡ Generar Reel &nbsp;<kbd>R</kbd>
          </button>
        </div>
      </div>
    </section>

    <div class="section-head">
      <h2>Reels generados (actualización en vivo)</h2>
      <span class="sub" id="status-line">Actualizando cada 2 s...</span>
    </div>

    <div id="grid" class="grid"></div>
  </div>

  <script>
    let renderedIds = new Set();
    let mediaStream = null;
    let mediaRecorder = null;
    let videoWs = null;
    let recognition = null;
    let liveActive = false;
    let sessionStartMs = 0;
    let phraseStartS = 0;
    let timerInterval = null;
    let finalLines = [];
    let audioCtx = null;
    let vuRaf = null;
    const MIC_LS_KEY = 'live_reels_mic_device_id';
    const LUT_LS_KEY = 'live_reels_lut_id';
    const STUDIO_LS_KEY = 'live_reels_studio_settings_v1';

    const $ = (id) => document.getElementById(id);

    async function syncStudioSettings(showMsg = false) {
      const framing_preset = $('framing-select').value;
      const stt_provider = $('stt-provider').value;
      const stt_vocab_prompt = $('stt-vocab').value.trim();
      const stt_api_key = $('stt-key').value.trim();
      const remove_silences = $('chk-silences').checked;
      $('stt-key').style.display = stt_provider === 'local' ? 'none' : 'block';
      try {
        localStorage.setItem(STUDIO_LS_KEY, JSON.stringify({
          framing_preset, stt_provider, stt_vocab_prompt, stt_api_key, remove_silences
        }));
      } catch {}
      try {
        await fetch('/api/studio/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ framing_preset, stt_provider, stt_vocab_prompt, stt_api_key, remove_silences }),
        });
        const label = stt_provider === 'elevenlabs'
          ? 'Subtítulos: ElevenLabs Scribe v1'
          : stt_provider === 'groq'
            ? 'Subtítulos: Groq Whisper v3 Turbo'
            : 'Subtítulos: Whisper Local (es) listo';
        $('stt-pill').textContent = label;
        if (showMsg) showToast('Configuración de encuadre y subtítulos aplicada.', 'ok');
      } catch {}
    }

    function restoreStudioSettings() {
      try {
        const raw = localStorage.getItem(STUDIO_LS_KEY);
        if (raw) {
          const s = JSON.parse(raw);
          if (s.framing_preset) $('framing-select').value = s.framing_preset;
          if (s.stt_provider) $('stt-provider').value = s.stt_provider;
          if (s.stt_vocab_prompt) $('stt-vocab').value = s.stt_vocab_prompt;
          if (s.stt_api_key) $('stt-key').value = s.stt_api_key;
          if (typeof s.remove_silences === 'boolean') $('chk-silences').checked = s.remove_silences;
        }
      } catch {}
      syncStudioSettings(false);
    }

    function applyPreviewFilter(lutId) {
      const cam = $('cam-preview');
      if (!cam) return;
      if (lutId === 'clean') cam.style.filter = 'contrast(1.06) brightness(1.03) saturate(1.10)';
      else if (lutId === 'cine_teal') cam.style.filter = 'contrast(1.10) saturate(1.12) hue-rotate(-4deg)';
      else if (lutId === 'punchy') cam.style.filter = 'contrast(1.12) brightness(1.03) saturate(1.20)';
      else if (lutId === 'natural') cam.style.filter = 'none';
      else cam.style.filter = 'contrast(1.05) saturate(1.08)';
    }

    async function loadLuts() {
      try {
        const res = await fetch('/api/luts');
        const data = await res.json();
        const sel = $('lut-select');
        const saved = localStorage.getItem(LUT_LS_KEY) || data.active || 'clean';
        sel.innerHTML = '';
        for (const item of (data.luts || [])) {
          const opt = document.createElement('option');
          opt.value = item.id;
          opt.textContent = item.label;
          sel.appendChild(opt);
        }
        if ([...sel.options].some(o => o.value === saved)) {
          sel.value = saved;
          if (saved !== data.active) {
            fetch('/api/luts/select', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ lut_id: saved }),
            }).catch(() => {});
          }
        }
        applyPreviewFilter(sel.value);
      } catch (e) {
        console.warn('No se pudieron cargar LUTs:', e);
      }
    }

    async function refreshMicrophones(preserveSelected = true) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const mics = devices.filter(d => d.kind === 'audioinput');
        const sel = $('mic-select');
        const prevVal = preserveSelected ? (sel.value || localStorage.getItem(MIC_LS_KEY) || '') : '';
        sel.innerHTML = '<option value="">Micrófono predeterminado del sistema</option>';
        mics.forEach((m, idx) => {
          const opt = document.createElement('option');
          opt.value = m.deviceId;
          opt.textContent = m.label || `Micrófono ${idx + 1}`;
          sel.appendChild(opt);
        });
        if (prevVal && [...sel.options].some(o => o.value === prevVal)) {
          sel.value = prevVal;
        }
      } catch (e) {
        console.warn('No se pudieron listar micrófonos:', e);
      }
    }

    function startAudioMeter(stream) {
      stopAudioMeter();
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
        const src = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!liveActive) return;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          const pct = Math.min(100, Math.round(rms * 340));
          $('vu-bar').style.width = `${pct}%`;
          vuRaf = requestAnimationFrame(tick);
        };
        tick();
      } catch {}
    }

    function stopAudioMeter() {
      if (vuRaf) cancelAnimationFrame(vuRaf);
      vuRaf = null;
      if (audioCtx) { try { audioCtx.close(); } catch {} audioCtx = null; }
      const bar = $('vu-bar');
      if (bar) bar.style.width = '0%';
    }

    function showToast(msg, kind = 'info') {
      const el = $('toast');
      el.textContent = msg;
      el.className = `toast show ${kind === 'ok' ? 'ok' : kind === 'err' ? 'err' : ''}`;
    }

    function renderTranscript(interimText = '') {
      const box = $('transcript-box');
      const recent = finalLines.slice(-4).map(l => `<div class="transcript-final">${l}</div>`).join('');
      const interim = interimText ? `<div class="transcript-interim">${interimText}</div>` : '';
      box.innerHTML = recent + interim || '<span style="color: var(--muted)">Escuchando...</span>';
      box.scrollTop = box.scrollHeight;
    }

    function pickRecorderMime() {
      const candidates = [
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=h264,opus',
        'video/webm',
        'video/mp4',
      ];
      for (const m of candidates) {
        if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
      }
      return '';
    }

    function startSpeechRecognition() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        $('stt-pill').textContent = 'Transcript: no soportado en este navegador (usá Chrome)';
        $('stt-pill').className = 'pill warn';
        return;
      }
      recognition = new SR();
      recognition.lang = 'es-AR';
      recognition.continuous = true;
      recognition.interimResults = true;
      phraseStartS = (Date.now() - sessionStartMs) / 1000;

      recognition.onstart = () => {
        $('stt-pill').textContent = 'Transcript en vivo (es-AR): Activo';
        $('stt-pill').className = 'pill ok';
      };

      recognition.onresult = async (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          const text = (res[0]?.transcript || '').trim();
          if (!text) continue;
          if (res.isFinal) {
            const nowS = Math.max(0.2, (Date.now() - sessionStartMs) / 1000);
            const estDur = Math.max(1.0, Math.min(8.0, text.split(/\s+/).length * 0.38));
            const segStart = Math.max(0, Math.min(phraseStartS, nowS - estDur));
            phraseStartS = nowS;
            finalLines.push(text);
            renderTranscript('');
            try {
              await fetch('/api/live/transcript', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  start: Number(segStart.toFixed(3)),
                  end: Number(nowS.toFixed(3)),
                  text,
                  auto_detect: $('chk-auto').checked,
                }),
              });
            } catch (e) {
              console.error('Error enviando transcript:', e);
            }
          } else {
            if (!interim) {
              phraseStartS = Math.max(0, (Date.now() - sessionStartMs) / 1000 - 0.5);
            }
            interim += (interim ? ' ' : '') + text;
          }
        }
        if (interim) renderTranscript(interim);
      };

      recognition.onerror = (ev) => {
        if (ev.error === 'not-allowed') {
          $('stt-pill').textContent = 'Transcript: permiso de micrófono denegado';
          $('stt-pill').className = 'pill warn';
        }
      };

      recognition.onend = () => {
        if (liveActive) {
          try { recognition.start(); } catch {}
        }
      };

      try {
        recognition.start();
      } catch (e) {
        console.warn('No se pudo iniciar SpeechRecognition:', e);
      }
    }

    async function startLive() {
      try {
        showToast('Pidiendo acceso a cámara y micrófono...');
        const selectedMic = $('mic-select').value || '';
        const audioConstraints = selectedMic
          ? { deviceId: { exact: selectedMic }, echoCancellation: true, noiseSuppression: true }
          : { echoCancellation: true, noiseSuppression: true };
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
          audio: audioConstraints,
        });
        await refreshMicrophones(true);
        $('cam-preview').srcObject = mediaStream;

        const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        videoWs = new WebSocket(`${wsProto}//${location.host}/ws/live-video`);
        videoWs.binaryType = 'arraybuffer';

        await new Promise((resolve, reject) => {
          videoWs.onopen = resolve;
          videoWs.onerror = () => reject(new Error('No se pudo conectar el WebSocket de video'));
        });

        const mime = pickRecorderMime();
        mediaRecorder = mime ? new MediaRecorder(mediaStream, { mimeType: mime, videoBitsPerSecond: 2500000 }) : new MediaRecorder(mediaStream);
        mediaRecorder.ondataavailable = async (ev) => {
          if (ev.data && ev.data.size > 0 && videoWs && videoWs.readyState === WebSocket.OPEN) {
            const buf = await ev.data.arrayBuffer();
            videoWs.send(buf);
          }
        };
        mediaRecorder.start(500);

        liveActive = true;
        sessionStartMs = Date.now();
        finalLines = [];
        renderTranscript('');
        startAudioMeter(mediaStream);
        syncSentient(false);

        $('btn-start-live').disabled = true;
        $('btn-stop-live').disabled = false;
        $('rec-badge').classList.add('on');
        startSpeechRecognition();

        timerInterval = setInterval(async () => {
          const secs = Math.floor((Date.now() - sessionStartMs) / 1000);
          $('rec-text').textContent = `EN VIVO · ${secs}s`;
          try {
            const r = await fetch('/api/live/status');
            const st = await r.json();
            $('buf-pill').textContent = `Buffer HLS: ${st.buffered_s.toFixed(0)} s`;
            $('buf-pill').className = st.buffered_s >= 4 ? 'pill ok' : 'pill';
            if (st.sentient) {
              $('sentient-pill').textContent = st.sentient.status || (st.sentient.enabled ? 'Escuchando...' : 'Apagado');
              if (st.sentient.enabled) {
                $('topic-pill').style.display = 'inline-block';
                $('topic-pill').textContent = `Tópico: ${st.sentient.topic_label} (${st.sentient.topic_duration_s}s)`;
                if (st.sentient.recent_lines && st.sentient.recent_lines.length > 0) {
                  finalLines = st.sentient.recent_lines;
                  renderTranscript('');
                }
              } else {
                $('topic-pill').style.display = 'none';
              }
            }
          } catch {}
        }, 1000);

        showToast('¡En vivo! Hablá tranquilo y apretá R en cualquier momento para generar un reel de los últimos 10 s.', 'ok');
      } catch (err) {
        showToast(`Error iniciando cámara/mic: ${err.message || err}`, 'err');
      }
    }

    async function stopLive() {
      liveActive = false;
      stopAudioMeter();
      if (timerInterval) clearInterval(timerInterval);
      if (recognition) { try { recognition.stop(); } catch {} recognition = null; }
      if (mediaRecorder && mediaRecorder.state !== 'inactive') { try { mediaRecorder.stop(); } catch {} }
      if (videoWs) { try { videoWs.close(); } catch {} videoWs = null; }
      if (mediaStream) { mediaStream.getTracks().forEach(t => t.stop()); mediaStream = null; }
      $('cam-preview').srcObject = null;
      $('btn-start-live').disabled = false;
      $('btn-stop-live').disabled = true;
      $('rec-badge').classList.remove('on');
      $('rec-text').textContent = 'Cámara apagada';
      $('stt-pill').textContent = 'Transcript: detenido';
      $('stt-pill').className = 'pill';
      showToast('Sesión en vivo detenida.');
    }

    async function clipLast10s() {
      const btn = $('btn-clip-10');
      if (btn.disabled) return;
      const mode = $('clip-mode')?.value || 'smart_22';
      let dur = 10, smart = true, maxExt = 22;
      if (mode === 'smart_45') { dur = 30; smart = true; maxExt = 60; }
      else if (mode === 'smart_30') { dur = 15; smart = true; maxExt = 30; }
      else if (mode === 'fixed_15') { dur = 15; smart = false; maxExt = 15; }
      else if (mode === 'fixed_20') { dur = 20; smart = false; maxExt = 20; }
      else if (mode === 'fixed_10') { dur = 10; smart = false; maxExt = 10; }

      btn.disabled = true;
      btn.innerHTML = '⏳ Armando reel coherente...';
      showToast(smart
        ? `Buscando inicio natural de tu idea en el buffer (hasta ${maxExt} s) y renderizando...`
        : `Cortando últimos ${dur} s del buffer HLS y quemando subtítulos...`);
      try {
        const res = await fetch(`/api/clip-now?duration_s=${dur}&smart_extend=${smart}&max_extend_s=${maxExt}`, { method: 'POST' });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.detail || 'Esperá al menos 3-4 segundos de cámara en vivo antes de clipear.', 'err');
        } else {
          showToast('¡Reel disparado! En ~2 s aparece abajo en la galería.', 'ok');
          setTimeout(loadReels, 1600);
          setTimeout(loadReels, 3200);
        }
      } catch (e) {
        showToast(`Error generando clip: ${e.message}`, 'err');
      } finally {
        setTimeout(() => {
          btn.disabled = false;
          btn.innerHTML = '⚡ Generar Reel &nbsp;<kbd>R</kbd>';
        }, 1200);
      }
    }

    async function loadReels() {
      try {
        const res = await fetch('/api/reels');
        const data = await res.json();
        const reels = data.reels || [];
        $('count-pill').textContent = `${reels.length} reel${reels.length === 1 ? '' : 's'}`;
        $('status-line').textContent = `Carpeta: ${data.output_dir}`;

        const grid = $('grid');
        if (reels.length === 0) {
          if (!grid.querySelector('.empty')) {
            grid.innerHTML = '<div class="empty">Todavía no hay reels. Iniciá la cámara y apretá R para crear el primero.</div>';
          }
          return;
        }
        const empty = grid.querySelector('.empty');
        if (empty) empty.remove();

        // Render newest first without reloading already-mounted videos
        for (const r of [...reels].reverse()) {
          if (renderedIds.has(r.id)) continue;
          renderedIds.add(r.id);
          const lat = r.latencia || {};
          const totalS = ((lat.total_ms || 0) / 1000).toFixed(2);
          const isFast = (lat.total_ms || 0) < 5000;
          const card = document.createElement('article');
          card.className = 'card';
          card.innerHTML = `
            <div class="video-box">
              <video controls playsinline preload="metadata" src="/reels/${encodeURIComponent(r.filename)}"></video>
            </div>
            <div class="meta">
              <h2 class="title">${r.emoji || '🔥'} ${r.titulo_hook || r.filename}</h2>
              <div class="row">
                <span class="pill ${isFast ? 'ok' : 'warn'}">Total ${totalS}s</span>
                <span class="pill">${Number(r.duracion_s || 0).toFixed(1)}s</span>
                <span class="pill">${r.source === 'sentient' ? '🧠 Sentient' : (r.source === 'manual' ? 'Tecla R' : 'Auto')}</span>
              </div>
              <div class="lat">
                Corte ${Math.round(lat.corte_ms || 0)}ms · STT ${Math.round(lat.alineacion_ms || 0)}ms · Render ${Math.round(lat.render_ms || 0)}ms
              </div>
              <p class="transcript">${(r.transcript_text || '').slice(0, 160)}</p>
              <a class="dl-btn" href="/reels/${encodeURIComponent(r.filename)}" download="${r.filename}">Descargar MP4</a>
            </div>
          `;
          grid.prepend(card);
        }
      } catch (e) {
        console.error(e);
      }
    }

    $('btn-start-live').addEventListener('click', startLive);
    $('btn-stop-live').addEventListener('click', stopLive);
    $('btn-clip-10').addEventListener('click', clipLast10s);
    $('btn-refresh-mics').addEventListener('click', () => refreshMicrophones(true));
    $('mic-select').addEventListener('change', async () => {
      try { localStorage.setItem(MIC_LS_KEY, $('mic-select').value); } catch {}
      if (liveActive) {
        showToast('Cambiando micrófono en vivo...');
        await stopLive();
        await startLive();
      }
    });
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', () => refreshMicrophones(true));
    }
    refreshMicrophones(true);
    loadLuts();
    restoreStudioSettings();

    $('framing-select').addEventListener('change', () => syncStudioSettings(true));
    $('stt-provider').addEventListener('change', () => syncStudioSettings(true));
    $('stt-vocab').addEventListener('change', () => syncStudioSettings(true));
    $('stt-key').addEventListener('change', () => syncStudioSettings(true));
    $('chk-silences').addEventListener('change', () => syncStudioSettings(true));

    async function syncSentient(showMsg = false) {
      const enabled = $('chk-sentient').checked;
      const rangeVal = $('sentient-range').value || '30:65';
      const [minS, maxS] = rangeVal.split(':').map(Number);
      try {
        localStorage.setItem('live_reels_sentient_v1', JSON.stringify({ enabled, rangeVal }));
      } catch {}
      try {
        const res = await fetch('/api/sentient/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled, min_topic_s: minS, max_topic_s: maxS }),
        });
        const data = await res.json();
        if (data.sentient) {
          $('sentient-pill').textContent = data.sentient.status;
          $('topic-pill').style.display = enabled ? 'inline-block' : 'none';
        }
        if (showMsg) {
          showToast(
            enabled
              ? `🧠 Modo Sentient ACTIVADO: escuchando tópicos completos de ${minS}–${maxS} s automáticamente.`
              : 'Modo Sentient desactivado.',
            enabled ? 'ok' : 'info'
          );
        }
      } catch {}
    }
    try {
      const savedSent = JSON.parse(localStorage.getItem('live_reels_sentient_v1') || 'null');
      if (savedSent) {
        if (typeof savedSent.enabled === 'boolean') $('chk-sentient').checked = savedSent.enabled;
        if (savedSent.rangeVal) $('sentient-range').value = savedSent.rangeVal;
      }
    } catch {}
    syncSentient(false);
    $('chk-sentient').addEventListener('change', () => syncSentient(true));
    $('sentient-range').addEventListener('change', () => syncSentient(true));

    $('lut-select').addEventListener('change', async () => {
      const lutId = $('lut-select').value;
      try { localStorage.setItem(LUT_LS_KEY, lutId); } catch {}
      applyPreviewFilter(lutId);
      await fetch('/api/luts/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lut_id: lutId }),
      });
      showToast(`Look / LUT activo: ${$('lut-select').selectedOptions[0]?.textContent || lutId}`, 'ok');
    });

    $('lut-upload').addEventListener('change', async (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        const content = await file.text();
        const res = await fetch('/api/luts/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, content }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || 'Error subiendo LUT');
        localStorage.setItem(LUT_LS_KEY, data.lut_id);
        await loadLuts();
        showToast(`LUT ${file.name} cargado y activado para tus próximos reels.`, 'ok');
      } catch (err) {
        showToast(`Error subiendo .cube: ${err.message}`, 'err');
      } finally {
        ev.target.value = '';
      }
    });

    // Atajo de teclado: tecla 'R' en cualquier momento genera reel de los últimos 10 segundos
    window.addEventListener('keydown', (ev) => {
      const tag = (ev.target && ev.target.tagName) || '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (!ev.metaKey && !ev.ctrlKey && !ev.altKey && ev.key.toLowerCase() === 'r') {
        ev.preventDefault();
        clipLast10s();
      }
    });

    loadReels();
    setInterval(loadReels, 2000);
  </script>
</body>
</html>
"""


def create_web_app(
    output_dir: Path,
    pipeline: Optional[LiveReelsPipeline] = None,
    live_buffer: Optional[WebSocketVideoBuffer] = None,
) -> FastAPI:
    app = FastAPI(title="Live Reels Studio & Gallery")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    reels_dir = Path(output_dir).resolve()
    reels_dir.mkdir(parents=True, exist_ok=True)
    broadcaster = TranscriptBroadcaster(session_id="live-reels")
    sentient_watcher = (
        SentientLiveWatcher(pipeline, live_buffer, broadcaster=broadcaster)
        if (pipeline and live_buffer)
        else None
    )

    @app.get("/", response_class=HTMLResponse)
    async def index() -> str:
        return GALLERY_HTML

    @app.get("/api/reels")
    async def list_reels() -> dict:
        items = []
        for jf in sorted(reels_dir.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
            try:
                items.append(json.loads(jf.read_text(encoding="utf-8")))
            except Exception:
                continue
        return {"output_dir": str(reels_dir), "reels": items}

    @app.post("/api/studio/settings")
    async def update_studio_settings(payload: StudioSettingsPayload) -> dict:
        if pipeline:
            if payload.framing_preset:
                pipeline.config.framing_preset = payload.framing_preset
            if payload.stt_provider:
                pipeline.config.stt_provider = payload.stt_provider
            if payload.stt_api_key is not None:
                pipeline.config.stt_api_key = payload.stt_api_key
            if payload.stt_vocab_prompt is not None:
                pipeline.config.stt_vocab_prompt = payload.stt_vocab_prompt
            if payload.remove_silences is not None:
                pipeline.config.remove_silences = payload.remove_silences
        return {
            "ok": True,
            "framing_preset": pipeline.config.framing_preset if pipeline else "portrait",
            "stt_provider": pipeline.config.stt_provider if pipeline else "local",
        }

    @app.get("/api/luts")
    async def get_luts() -> dict:
        luts_dir = pipeline.config.luts_dir if pipeline else DEFAULT_LUTS_DIR
        active = pipeline.config.lut_preset if pipeline else "clean"
        return {"active": active, "luts": list_available_luts(luts_dir)}

    @app.post("/api/luts/select")
    async def select_lut(payload: LutSelectPayload) -> dict:
        if pipeline:
            pipeline.config.lut_preset = payload.lut_id
        return {"ok": True, "active": payload.lut_id}

    @app.post("/api/luts/upload")
    async def upload_lut(payload: LutUploadPayload) -> dict:
        fname = Path(payload.filename).name
        if not fname.lower().endswith(".cube"):
            raise HTTPException(status_code=400, detail="Solo se admiten archivos .cube")
        if "LUT_3D_SIZE" not in payload.content and "LUT_1D_SIZE" not in payload.content:
            raise HTTPException(status_code=400, detail="El archivo no parece un LUT .cube válido")
        luts_dir = pipeline.config.luts_dir if pipeline else DEFAULT_LUTS_DIR
        luts_dir.mkdir(parents=True, exist_ok=True)
        dest = luts_dir / fname
        dest.write_text(payload.content, encoding="utf-8")
        lut_id = f"custom:{fname}"
        if pipeline:
            pipeline.config.lut_preset = lut_id
        return {"ok": True, "lut_id": lut_id}

    @app.post("/api/sentient/config")
    async def configure_sentient(payload: SentientConfigPayload) -> dict:
        if not sentient_watcher:
            raise HTTPException(status_code=503, detail="Sentient no disponible en este modo")
        sentient_watcher.tracker.configure(
            enabled=payload.enabled,
            min_topic_s=payload.min_topic_s,
            max_topic_s=payload.max_topic_s,
        )
        return {"ok": True, "sentient": sentient_watcher.tracker.state.to_dict()}

    @app.get("/api/live/status")
    async def live_status() -> dict:
        if not live_buffer:
            return {"active": False, "buffered_s": 0.0}
        b_start, b_end = live_buffer.get_buffered_range()
        return {
            "active": live_buffer.is_running,
            "elapsed_s": round(live_buffer.elapsed_s, 1),
            "buffered_s": round(max(0.0, b_end - b_start), 1),
            "range": [round(b_start, 2), round(b_end, 2)],
            "sentient": sentient_watcher.tracker.state.to_dict() if sentient_watcher else None,
        }

    @app.websocket("/ws/live-video")
    async def ws_live_video(websocket: WebSocket) -> None:
        await websocket.accept()
        if not live_buffer:
            await websocket.close(code=1011)
            return
        if pipeline:
            pipeline.reset_live_session()
        broadcaster.reset()
        await live_buffer.start_pipe_ingest()
        if sentient_watcher:
            sentient_watcher.start()
        logger.info("Cliente conectado a /ws/live-video")
        try:
            while True:
                data = await websocket.receive_bytes()
                if data:
                    await live_buffer.feed_chunk(data)
        except WebSocketDisconnect:
            logger.info("Cliente desconectado de /ws/live-video")
        finally:
            if sentient_watcher:
                await sentient_watcher.stop()
            await live_buffer.stop()

    @app.post("/api/live/transcript")
    async def post_live_transcript(payload: LiveTranscriptPayload) -> dict:
        if not pipeline:
            raise HTTPException(status_code=503, detail="Pipeline no conectado")
        sentient_on = bool(sentient_watcher and sentient_watcher.tracker.state.enabled)
        # Si Sentient está encendido, alimentamos Sentient con el transcript limpio del navegador
        # y evitamos que el detector corto compita con el tópico largo de 30s+
        task = await pipeline.ingest_live_segment(
            start=payload.start,
            end=payload.end,
            text=payload.text,
            words=payload.words,
            auto_detect=(payload.auto_detect and not sentient_on),
        )
        if pipeline.window.segments:
            latest_seg = pipeline.window.segments[-1]
            await broadcaster.publish_segment(latest_seg)
            if sentient_on and sentient_watcher:
                await sentient_watcher.on_browser_segment(latest_seg)
        return {"ok": True, "auto_triggered": task is not None}

    @app.get("/api/transcript")
    async def get_transcript_lg26(since_ms: int = 0) -> dict:
        """Devuelve la transcripción acumulada en formato exacto LG-26 (`TranscripcionSchema`)."""
        return broadcaster.get_snapshot(since_ms=since_ms)

    @app.get("/api/transcript/stream")
    async def stream_transcript_sse() -> StreamingResponse:
        """Stream SSE en vivo de objetos `Segmento` (LG-26) para el motor de diapositivas."""
        q = broadcaster.subscribe_sse()

        async def _gen():
            try:
                for seg in broadcaster.get_snapshot()["segmentos"]:
                    yield f"data: {json.dumps(seg, ensure_ascii=False)}\n\n"
                while True:
                    seg = await q.get()
                    yield f"data: {json.dumps(seg, ensure_ascii=False)}\n\n"
            finally:
                broadcaster.unsubscribe_sse(q)

        return StreamingResponse(
            _gen(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "Connection": "keep-alive"},
        )

    @app.websocket("/ws/transcript")
    async def ws_transcript_lg26(websocket: WebSocket) -> None:
        """WebSocket en vivo que emite cada `Segmento` (LG-26) al motor de diapositivas."""
        await websocket.accept()
        broadcaster.add_ws(websocket)
        try:
            for seg in broadcaster.get_snapshot()["segmentos"]:
                await websocket.send_text(json.dumps(seg, ensure_ascii=False))
            while True:
                # Mantener la conexión abierta (ignora pings/mensajes del cliente)
                await websocket.receive_text()
        except WebSocketDisconnect:
            pass
        finally:
            broadcaster.remove_ws(websocket)

    @app.get("/reels/{filename}")
    async def get_reel_file(filename: str) -> FileResponse:
        safe_name = Path(filename).name
        target = reels_dir / safe_name
        if not target.exists() or not target.is_file():
            raise HTTPException(status_code=404, detail="Reel no encontrado")
        return FileResponse(target, media_type="video/mp4", filename=safe_name)

    @app.post("/api/clip-now")
    async def clip_now(
        duration_s: float = 10.0,
        smart_extend: bool = True,
        max_extend_s: float = 22.0,
    ) -> dict:
        if not pipeline:
            raise HTTPException(status_code=503, detail="Pipeline no conectado")
        task = pipeline.trigger_manual_clip(
            duration_s=duration_s,
            smart_extend=smart_extend,
            max_extend_s=max_extend_s,
        )
        if task is None:
            raise HTTPException(
                status_code=400,
                detail="Esperá 3–4 segundos con la cámara encendida antes de disparar el primer reel.",
            )
        return {
            "ok": True,
            "message": f"Generando reel ({'auto-extensión hasta ' + str(int(max_extend_s)) + 's' if smart_extend else str(int(duration_s)) + 's'})",
        }

    return app
