import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
    const backendDir = fileURLToPath(new URL("../backend/", import.meta.url));
    const backendPort = loadEnv(mode, backendDir, "PORT").PORT || "5001";

    return {
        plugins: [react()],
        server: {
            proxy: {
                "/api": {
                    target: `http://localhost:${backendPort}`,
                    changeOrigin: true,
                },
            },
        },
    };
});
