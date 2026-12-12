import { vi, beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";

// env.ts reads this at import time, so it must be set before the imports run.
vi.hoisted(() => {
    process.env.SESSION_COOKIE_DOMAIN = "scheduling.guc.edu.eg.test";
});

const credentials = { email: "admin@guc.edu.eg", password: "Password123!" };

describe("Shared login cookie", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        await User.create({
            email: credentials.email,
            password: await hashSecret(credentials.password),
            fullName: "Admin",
            role: "Administrator",
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    async function loginCookie(host: string) {
        const res = await request(app)
            .post("/api/auth/login")
            .set("Host", host)
            .send(credentials)
            .expect(200);
        return String(res.headers["set-cookie"]);
    }

    it("covers subdomains on the configured domain only", async () => {
        for (const host of ["scheduling.guc.edu.eg.test", "forms.scheduling.guc.edu.eg.test"]) {
            expect(await loginCookie(host)).toContain("Domain=scheduling.guc.edu.eg.test");
        }
        for (const host of ["localhost:5001", "notscheduling.guc.edu.eg.test"]) {
            expect(await loginCookie(host)).not.toContain("Domain=");
        }
    });
});
