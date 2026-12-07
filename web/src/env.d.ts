/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
    // Base websocket URL of Rift, e.g. ws://localhost:51001. Defaults to the host serving the page (Conduit).
    readonly VITE_RIFT_URL?: string;
}
