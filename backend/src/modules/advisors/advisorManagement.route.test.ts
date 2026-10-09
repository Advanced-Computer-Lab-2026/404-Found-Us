import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import request from "supertest";

import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";

import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";

// Never send real emails from tests
vi.mock("../../utils/mailer.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../../utils/mailer.js")>();
    return {
        ...actual,
        sendAdvisorStatusEmail: vi.fn().mockResolvedValue(undefined),
    };
});

const PASSWORD = "Password123!";

describe("Advisor management (Req 11)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let coordinatorId: string;

    async function loginAs(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        return agent;
    }

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);

        const coordinator = await User.create({
            email: "coordinator@guc.edu.eg",
            password,
            fullName: "Coordinator One",
            role: "Coordinator",
        });
        coordinatorId = coordinator._id.toString();

        // Advisor who can be added
        await User.create({
            email: "advisor.new@guc.edu.eg",
            password,
            fullName: "Advisor New",
            role: "Advisor",
            advisor: { inAdvisingSystem: false, membership: [] },
        });

        // Advisor who is already in the system (also used as a non-coordinator)
        await User.create({
            email: "advisor.in@guc.edu.eg",
            password,
            fullName: "Advisor In",
            role: "Advisor",
            advisor: { inAdvisingSystem: true, membership: [] },
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("shows the advisor's full name for a valid email", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent.get(
            "/api/advisors/lookup?email=advisor.new@guc.edu.eg",
        );

        expect(res.status).toBe(200);
        expect(res.body.fullName).toBe("Advisor New");
        expect(res.body.inAdvisingSystem).toBe(false);
    });

    it("rejects an email that is not a @guc.edu.eg address", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent.get(
            "/api/advisors/lookup?email=someone@student.guc.edu.eg",
        );

        expect(res.status).toBe(400);
    });

    it("returns 404 when no advisor has that email", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent.get(
            "/api/advisors/lookup?email=nobody@guc.edu.eg",
        );

        expect(res.status).toBe(404);
    });

    it("denies a non-coordinator from looking up advisors", async () => {
        const agent = await loginAs("advisor.in@guc.edu.eg");

        const res = await agent.get(
            "/api/advisors/lookup?email=advisor.new@guc.edu.eg",
        );

        expect(res.status).toBe(403);
    });

    it("denies an unauthenticated user", async () => {
        const res = await request(app).get(
            "/api/advisors/lookup?email=advisor.new@guc.edu.eg",
        );

        expect(res.status).toBe(401);
    });

    it("adds an advisor to the advising system and records the membership", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors")
            .send({ email: "advisor.new@guc.edu.eg" });

        expect(res.status).toBe(201);
        expect(res.body.fullName).toBe("Advisor New");
        expect(res.body.inAdvisingSystem).toBe(true);

        const saved = await User.findOne({ email: "advisor.new@guc.edu.eg" });

        expect(saved?.advisor?.inAdvisingSystem).toBe(true);
        expect(saved?.advisor?.membership).toHaveLength(1);
        expect(saved?.advisor?.membership[0]?.addedBy.toString()).toBe(
            coordinatorId,
        );
    });

    it("returns 409 when the advisor is already in the system", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors")
            .send({ email: "advisor.in@guc.edu.eg" });

        expect(res.status).toBe(409);
    });

    it("denies a non-coordinator from adding an advisor", async () => {
        const agent = await loginAs("advisor.in@guc.edu.eg");

        const res = await agent
            .post("/api/advisors")
            .send({ email: "advisor.new@guc.edu.eg" });

        expect(res.status).toBe(403);
    });
});