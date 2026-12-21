/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { viteSingleFile } from "vite-plugin-singlefile";

// Modo "demo-single": gera um único index.html autocontido (somente ambiente
// de demonstração), útil para testar o app sem servidor.
export default defineConfig(({ mode }) => {
  const single = mode === "demo-single";
  return {
    plugins: [
      react(),
      tailwindcss(),
      single
        ? viteSingleFile()
        : VitePWA({
            registerType: "autoUpdate",
            // O app fica atrás do Cloudflare Access: sem o cookie, o navegador recebe a tela de login no lugar do manifesto e não deixa instalar.
            useCredentials: true,
            includeAssets: ["icons/*.svg", "icons/*.png"],
            manifest: {
              name: "Frequência — Estaca Pirituba",
              short_name: "Frequência",
              description: "Acompanhamento da frequência das reuniões dominicais das alas da Estaca Pirituba.",
              lang: "pt-BR",
              start_url: "/",
              display: "standalone",
              orientation: "portrait",
              background_color: "#ffffff",
              theme_color: "#0f6b6b",
              icons: [
                { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
                { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
                { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
              ],
            },
            workbox: {
              navigateFallback: "/index.html",
              navigateFallbackDenylist: [/^\/api\//],
              globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
              maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
            },
          }),
    ],
    define: { __SINGLE_FILE__: JSON.stringify(single) },
    build: single ? { outDir: "dist-demo", assetsInlineLimit: 100_000_000 } : { outDir: "dist" },
    server: { proxy: { "/api": "http://127.0.0.1:8787" } },
    test: {
      environment: "jsdom",
      setupFiles: ["tests/setup.ts"],
      include: ["tests/**/*.test.{ts,tsx}"],
    },
  };
});
