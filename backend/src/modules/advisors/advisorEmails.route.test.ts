import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from "vitest";
import request from "supertest";

import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";

import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";
import { sendAdvisorStatusEmail } from "../../utils/mailer.js";

// Keep the real mailer (the auth routes need sendOtpEmail) but spy on ours
vi.mock("../../utils/mailer.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../../utils/mailer.js")>();
    return {
        ...actual,
        sendAdvisorStatusEmail: vi.fn().mockResolvedValue(undefined),
    };
});

const PASSWORD = "Password123!";

describe("Advisor emails (Req 13)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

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

        await User.create({
            email: "advisor.add@guc.edu.eg",
            password,
            fullName: "Advisor Add",
            role: "Advisor",
            advisor: { inAdvisingSystem: false, membership: [] },
        });

        await User.create({
            email: "advisor.remove@guc.edu.eg",
            password,
            fullName: "Advisor Remove",
            role: "Advisor",
            advisor: {
                inAdvisingSystem: true,
                membership: [{ addedAt: new Date(), addedBy: coordinator._id }],
            },
        });

        await User.create({
            email: "advisor.fail@guc.edu.eg",
            password,
            fullName: "Advisor Fail",
            role: "Advisor",
            advisor: { inAdvisingSystem: false, membership: [] },
        });
    });

    beforeEach(() => {
        vi.mocked(sendAdvisorStatusEmail).mockClear();
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("emails the advisor when they are added", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors")
            .send({ email: "advisor.add@guc.edu.eg" });

        expect(res.status).toBe(201);
        expect(sendAdvisorStatusEmail).toHaveBeenCalledTimes(1);
        expect(sendAdvisorStatusEmail).toHaveBeenCalledWith(
            "advisor.add@guc.edu.eg",
            "Advisor Add",
            "added",
        );
    });

    it("emails the advisor when they are removed", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/remove")
            .send({ email: "advisor.remove@guc.edu.eg" });

        expect(res.status).toBe(200);
        expect(sendAdvisorStatusEmail).toHaveBeenCalledTimes(1);
        expect(sendAdvisorStatusEmail).toHaveBeenCalledWith(
            "advisor.remove@guc.edu.eg",
            "Advisor Remove",
            "removed",
        );
    });

    it("does not send an email when the add is rejected", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors")
            .send({ email: "advisor.add@guc.edu.eg" }); // already added above

        expect(res.status).toBe(409);
        expect(sendAdvisorStatusEmail).not.toHaveBeenCalled();
    });

    it("still adds the advisor when the email fails to send", async () => {
        vi.mocked(sendAdvisorStatusEmail).mockRejectedValueOnce(
            new Error("SMTP down"),
        );

        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors")
            .send({ email: "advisor.fail@guc.edu.eg" });

        expect(res.status).toBe(201);

        const saved = await User.findOne({ email: "advisor.fail@guc.edu.eg" });
        expect(saved?.advisor?.inAdvisingSystem).toBe(true);
    });
});