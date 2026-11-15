import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";
import { WalletTransaction } from "./WalletTransaction.js";

const PASSWORD = "Password123!";

describe("Wallet (Req 89)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);

        const student = await User.create({
            email: "wallet.owner@student.guc.edu.eg",
            password,
            fullName: "Wallet Owner",
            role: "Advising Student",
            student: {
                studentId: "64-10101",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Draft" },
                walletBalance: 125,
            },
        });

        await User.create({
            email: "wallet.normal@student.guc.edu.eg",
            password,
            fullName: "Wallet Normal",
            role: "Normal Student",
            student: {
                studentId: "64-10102",
                studentType: "Normal",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
                walletBalance: 40,
            },
        });

        await User.create({
            email: "wallet.advisor@guc.edu.eg",
            password,
            fullName: "Wallet Advisor",
            role: "Advisor",
        });

        await WalletTransaction.create([
            {
                userId: student._id,
                source: "refund",
                amount: 200,
                occurredAt: new Date("2026-01-10T08:00:00.000Z"),
                reference: "REQ-EH-1001",
                referenceKind: "request",
                balanceAfter: 200,
            },
            {
                userId: student._id,
                source: "payment",
                amount: 75,
                occurredAt: new Date("2026-02-01T08:00:00.000Z"),
                reference: "PAY-2026-2001",
                referenceKind: "payment",
                balanceAfter: 125,
            },
        ]);
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }

    it("returns the student's current balance and mixed credit/debit history", async () => {
        const agent = await login("wallet.owner@student.guc.edu.eg");
        const res = await agent.get("/api/wallet");

        expect(res.status).toBe(200);
        expect(res.body.balance).toBe(125);
        expect(res.body.currency).toBe("EGP");
        expect(res.body.transactions).toHaveLength(2);

        const [latest, earlier] = res.body.transactions;
        expect(latest).toMatchObject({
            type: "debit",
            source: "payment",
            amount: 75,
            reference: "PAY-2026-2001",
            balanceAfter: 125,
        });
        expect(latest.date).toBeTruthy();
        expect(earlier).toMatchObject({
            type: "credit",
            source: "refund",
            amount: 200,
            reference: "REQ-EH-1001",
            balanceAfter: 200,
        });
    });

    it("paginates transaction history", async () => {
        const agent = await login("wallet.owner@student.guc.edu.eg");
        const page1 = await agent.get("/api/wallet?page=1&pageSize=1");
        expect(page1.status).toBe(200);
        expect(page1.body.transactions).toHaveLength(1);
        expect(page1.body.transactions[0].reference).toBe("PAY-2026-2001");
        expect(page1.body.pagination).toMatchObject({
            page: 1,
            pageSize: 1,
            total: 2,
            totalPages: 2,
        });

        const page2 = await agent.get("/api/wallet?page=2&pageSize=1");
        expect(page2.body.transactions[0].reference).toBe("REQ-EH-1001");
    });

    it("blocks staff, normal students, and unauthenticated access", async () => {
        const anon = await request(app).get("/api/wallet");
        expect(anon.status).toBe(401);

        const advisor = await login("wallet.advisor@guc.edu.eg");
        expect((await advisor.get("/api/wallet")).status).toBe(403);

        const normal = await login("wallet.normal@student.guc.edu.eg");
        const res = await normal.get("/api/wallet");
        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Wallet access requires an advising account or normal-student bachelor-course charges");
    });
});
