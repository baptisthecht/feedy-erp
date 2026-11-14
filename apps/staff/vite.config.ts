import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const design = fileURLToPath(new URL("../../design", import.meta.url));

/** L'app de l'équipe. Le système de design est lu tel quel dans design/ ; l'API est derrière /api. */
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@design": design } },
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: [fileURLToPath(new URL("../..", import.meta.url))] },
    proxy: { "/api": { target: "http://localhost:3000", changeOrigin: true, rewrite: (chemin) => chemin.replace(/^\/api/, "") } },
  },
});
