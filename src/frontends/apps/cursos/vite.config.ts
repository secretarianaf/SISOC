import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/v2/cursos/",
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    hmr: { protocol: "ws", host: "localhost", clientPort: 5178 },
  },
});
