import type { NextConfig } from "next";

/**
 * Headers de seguridad para todas las respuestas.
 *
 * La CSP es deliberadamente parcial: los iframes de las slides (srcdoc + sandbox) heredan
 * la CSP de la página y ya traen la suya, estricta, en src/lib/documento.ts. Acá solo van
 * directivas que no tocan scripts ni estilos, para no romper las slides generadas ni los
 * scripts en línea de Next. El paso siguiente (script-src con nonce) está en los pendientes.
 */
const seguridad = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Cámara y micrófono solo para nuestras páginas (el estudio); nunca para un iframe.
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    // El proxy guarda el cuerpo en memoria para que la ruta lo pueda leer: por defecto corta en
    // 10 MB. /api/transcribir acepta audios de hasta 25 MB (src/server/guardia.ts).
    proxyClientMaxBodySize: "26mb",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    // El iframe de cada slide tiene origen opaco (sandbox): para cargar el kit y
    // three.js como módulos necesita CORS abierto en esos archivos estáticos.
    const cors = [
      { key: "Access-Control-Allow-Origin", value: "*" },
      { key: "Cache-Control", value: "public, max-age=3600" },
    ];
    return [
      { source: "/:path*", headers: seguridad },
      { source: "/vendor/:path*", headers: cors },
      { source: "/kit/:path*", headers: cors },
    ];
  },
};

export default nextConfig;
