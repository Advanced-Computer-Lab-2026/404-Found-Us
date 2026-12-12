import react from "@vitejs/plugin-react";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
    const backendDir = fileURLToPath(new URL("../backend/", import.meta.url));
    const backendPort = loadEnv(mode, backendDir, "PORT").PORT || "5001";

    // HTTPS is opt-in per machine: it turns on once mkcert files exist in .cert/.
    const certFile = fileURLToPath(new URL("./.cert/dev.pem", import.meta.url));
    const keyFile = fileURLToPath(new URL("./.cert/dev-key.pem", import.meta.url));
    const https =
        existsSync(certFile) && existsSync(keyFile)
            ? { cert: readFileSync(certFile), key: readFileSync(keyFile) }
            : undefined;

    return {
        plugins: [react()],
        server: {
            https,
            // Port 443 keeps the port out of the URL; fail rather than pick another.
            port: https ? 443 : 5173,
            strictPort: https !== undefined,
            // The leading dot also allows subdomains of the local test host.
            allowedHosts: [".scheduling.guc.edu.eg.test"],
            proxy: {
                "/api": {
                    target: `http://localhost:${backendPort}`,
                    // Keep the browser's Host so the backend can scope the login cookie.
                    changeOrigin: false,
                },
            },
        },
    };
});
