import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
    plugins: [
        vue(),
        VitePWA({
            // The web app manifest lives in public/manifest.json and is linked from index.html.
            manifest: false,
            // Keep the service worker at the same URL as the old vue-cli build so installed copies pick up updates.
            filename: "service-worker.js",
            registerType: "autoUpdate",
            injectRegister: "auto",
            workbox: {
                globPatterns: ["**/*.{js,css,html,png,jpg,mp3,ico}"],
                // The map backgrounds are larger than workbox's default 2 MiB precache limit.
                maximumFileSizeToCacheInBytes: 5 * 1024 * 1024
            }
        })
    ],
    resolve: {
        alias: {
            "@": fileURLToPath(new URL("./src", import.meta.url))
        }
    },
    server: {
        port: 8080,
        host: true
    }
});
