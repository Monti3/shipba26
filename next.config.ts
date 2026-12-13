import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // El iframe de cada slide tiene origen opaco (sandbox): para cargar el kit y
  // three.js como módulos necesita CORS abierto en esos archivos estáticos.
  async headers() {
    const cors = [
      { key: "Access-Control-Allow-Origin", value: "*" },
      { key: "Cache-Control", value: "public, max-age=3600" },
    ];
    return [
      { source: "/vendor/:path*", headers: cors },
      { source: "/kit/:path*", headers: cors },
    ];
  },
};

export default nextConfig;
