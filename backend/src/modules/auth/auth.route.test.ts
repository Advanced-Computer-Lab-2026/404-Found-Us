import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { OtpCode } from "./OtpCode.js";
import { hashSecret } from "../../utils/hash.js";

describe("Auth Routes", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret("Password123!");
        await User.create({
            email: "active@student.guc.edu.eg",
            password,
            fullName: "Active Student",
            role: "Normal Student",
            student: {
                studentId: "64-00099",
                studentType: "Normal",
                major: "CS",
                currentSemester: 1,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
            isActive: true,
        });

        await User.create({
            email: "inactive@student.guc.edu.eg",
            password,
            fullName: "Inactive Student",
            role: "Normal Student",
            student: {
                studentId: "64-00098",
                studentType: "Normal",
                major: "CS",
                currentSemester: 1,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
            isActive: false,
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    describe("POST /api/auth/login", () => {
        it("logs in with valid credentials", async () => {
            const res = await request(app)
                .post("/api/auth/login")
                .send({ email: "active@student.guc.edu.eg", password: "Password123!" });

            expect(res.status).toBe(200);
            expect(res.headers["set-cookie"]).toBeDefined();
            expect(res.body.user.email).toBe("active@student.guc.edu.eg");
        });

        it("rejects an incorrect password", async () => {
            const res = await request(app)
                .post("/api/auth/login")
                .send({ email: "active@student.guc.edu.eg", password: "wrong" });

            expect(res.status).toBe(401);
        });

        it("rejects an inactive account", async () => {
            const res = await request(app)
                .post("/api/auth/login")
                .send({ email: "inactive@student.guc.edu.eg", password: "Password123!" });

            expect(res.status).toBe(403);
        });
    });

    describe("POST /api/auth/logout", () => {
        it("logs out and clears session cookie", async () => {
            const agent = request.agent(app);
            await agent
                .post("/api/auth/login")
                .send({ email: "active@student.guc.edu.eg", password: "Password123!" });

            const res = await agent.post("/api/auth/logout");
            expect(res.status).toBe(200);
            expect(res.body.message).toBe("Logged out");
        });
    });

    describe("Password Reset (Req 2)", () => {
        it("requests an OTP and resets password successfully", async () => {
            const reqRes = await request(app)
                .post("/api/auth/forgot-password/request")
                .send({ email: "active@student.guc.edu.eg" });

            expect(reqRes.status).toBe(200);
            expect(reqRes.body.message).toContain("If that email exists");

            const user = await User.findOne({ email: "active@student.guc.edu.eg" });
            expect(user).toBeDefined();

            const otpRecord = await OtpCode.findOne({ userId: user!._id });
            expect(otpRecord).toBeDefined();

            // Set fixed known OTP hash for testing
            const testOtp = "123456";
            otpRecord!.codeHash = await hashSecret(testOtp);
            await otpRecord!.save();

            const verifyRes = await request(app)
                .post("/api/auth/forgot-password/verify")
                .send({
                    email: "active@student.guc.edu.eg",
                    otp: testOtp,
                    newPassword: "NewPassword123!",
                });

            expect(verifyRes.status).toBe(200);
            expect(verifyRes.body.message).toBe("Password updated");

            // Verify can now login with new password
            const loginRes = await request(app)
                .post("/api/auth/login")
                .send({ email: "active@student.guc.edu.eg", password: "NewPassword123!" });
            expect(loginRes.status).toBe(200);
        });

        it("invalidates existing sessions after a password reset", async () => {
            const agent = request.agent(app);
            await agent
                .post("/api/auth/login")
                .send({ email: "active@student.guc.edu.eg", password: "NewPassword123!" })
                .expect(200);
            await agent.get("/api/profile/me").expect(200);

            await request(app)
                .post("/api/auth/forgot-password/request")
                .send({ email: "active@student.guc.edu.eg" });
            const testOtp = "654321";
            const user = await User.findOne({ email: "active@student.guc.edu.eg" });
            await OtpCode.deleteMany({ userId: user!._id });
            await OtpCode.create({
                userId: user!._id,
                codeHash: await hashSecret(testOtp),
                expiresAt: new Date(Date.now() + 60_000),
            });

            await request(app)
                .post("/api/auth/forgot-password/verify")
                .send({
                    email: "active@student.guc.edu.eg",
                    otp: testOtp,
                    newPassword: "AnotherPassword1!",
                })
                .expect(200);

            await agent.get("/api/profile/me").expect(401);
        });
    });
});
