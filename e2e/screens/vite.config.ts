// Screenshot harness: renders the real pages and components with a fixture-backed
// stand-in for the Supabase client (no network, no accounts). Dev-only.
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";

const repo = path.resolve(__dirname, "../..");
const stub = path.resolve(__dirname, "stubSupabase.ts");
export default defineConfig({
  root: __dirname,
  envDir: repo,
  plugins: [react()],
  server: { port: 5198, strictPort: true, host: "127.0.0.1", fs: { allow: [repo, path.resolve(repo, "node_modules"), "/workspace"] } },
  resolve: {
    alias: [
      { find: /^@\/integrations\/supabase\/client$/, replacement: stub },
      { find: /^@\/lib\/supabaseClient$/, replacement: stub },
      { find: "@", replacement: path.resolve(repo, "src") },
    ],
  },
  css: { postcss: path.resolve(repo, "postcss.config.js") },
});
