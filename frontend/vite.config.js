import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: "..",
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    open: true,
    watch: {
      ignored: [
        "**/backend/**",
        "**/uploads/**",
        "**/storage/**",
        "**/data/**",
        "**/*.db",
        "**/*.sqlite*",
        "**/*.wav",
        "**/*.mp3",
        "**/*.webm",
        "**/*.m4a",
        "**/*.mp4",
        "**/__pycache__/**",
        "**/.venv/**",
        "**/venv/**",
      ],
    },
  },
});
