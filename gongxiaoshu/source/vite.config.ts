import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import dts from "vite-plugin-dts";

const page = (file: string) => fileURLToPath(new URL(file, import.meta.url));

// https://vitejs.dev/config/
export default defineConfig({
  // Keep the explorer independent of the map editor and the embedded map.
  build: { rollupOptions: { input: { main: page("./index.html"), embed: page("./embed.html"), explore: page("./explore.html") } } },
  plugins: [
    dts({
      insertTypesEntry: true,
      exclude: ["src/**/*.test.ts"],
    }),
    react({
      jsxImportSource: "@emotion/react",
      babel: {
        plugins: ["@emotion/babel-plugin"],
      },
    }),
  ],
  resolve: {
    alias: [{ find: "@", replacement: "/src" }],
  },
});
