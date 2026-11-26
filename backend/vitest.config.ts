import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        environment: "node",
        globals: false,
        // Each integration worker starts its own MongoDB replica set.
        // Limit concurrency to keep local test runs within the memory budget.
        maxWorkers: 2,
        testTimeout: 20000,
        // mongodb-memory-server downloads a ~120MB binary on first run (cached after
        // that), which can blow past a short hook timeout.
        hookTimeout: 180000,
        // env.ts validates these at import time; the real connection in tests goes to
        // mongodb-memory-server instead (see src/test/testServer.ts), not this URI.
        env: {
            NODE_ENV: "test",
            MONGODB_URI: "mongodb://unused-in-tests/placeholder",
            SESSION_SECRET: "test-session-secret",
        },
    },
});
