import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
export default defineConfig({
  base: "./",
  server: { watch: { ignored: ["**/ios/Web/**"] } },
  optimizeDeps: {
    entries: ["index.html"],
    include: [
      "three/addons/loaders/GLTFLoader.js",
      "three/addons/loaders/PLYLoader.js",
      "three/addons/loaders/STLLoader.js",
      "three/addons/exporters/STLExporter.js",
    ],
  },
  plugins: [react(), tailwind()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
