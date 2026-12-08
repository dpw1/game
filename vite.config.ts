import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  base: "./",
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        ziper: resolve(__dirname, "jogos/ziper/index.html"),
        uiKit: resolve(__dirname, "ui-kit.html"),
      },
    },
  },
});
