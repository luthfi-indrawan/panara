import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "https://panara-backend-plum.vercel.app",
        changeOrigin: true,
        secure: true,
      },
      cookieDomainRewrite: "",
      configure: (proxy) => {
        proxy.on("proxyRes", (proxyRes) => {
          const setCookie = proxyRes.headers["set-cookie"];
          if (Array.isArray(setCookie)) {
            proxyRes.headers["set-cookie"] = setCookie.map((c) =>
              c
                .replace(/;\s*Secure/gi, "")
                .replace(/;\s*SameSite=(Strict|None)/gi, "; SameSite=Lax"),
            );
          }
        });
      },
    },
  },
  build: {
    target: "es2022",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": [
            "react",
            "react-dom",
            "react-router-dom",
            "@tanstack/react-query",
          ],
          "vendor-charts": ["echarts"],
          "vendor-motion": ["framer-motion", "gsap", "@gsap/react", "lenis"],
          "vendor-vanta": ["three", "vanta"],
          "vendor-forms": ["react-hook-form", "zod", "@hookform/resolvers"],
        },
      },
    },
  },
});
