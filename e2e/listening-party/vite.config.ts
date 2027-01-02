// Harness for the listening-party sync test: mounts the real listen-together
// and player modules against staging Realtime (broadcast + presence only, no
// database rows). Songs are local generated tones, so no storage is touched.
import path from "node:path";
import { defineConfig } from "vite";

const repo = path.resolve(__dirname, "../..");
export default defineConfig({
  root: __dirname,
  envDir: repo,
  publicDir: path.resolve(__dirname, ".audio"),
  server: { port: 5199, strictPort: true, host: "127.0.0.1" },
  resolve: {
    alias: [
      { find: /^@\/integrations\/supabase\/client$/, replacement: path.resolve(repo, "src/lib/supabaseClient.ts") },
      { find: "@", replacement: path.resolve(repo, "src") },
    ],
  },
});
