import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";
import { PointsLedger, Voucher } from "./rewards.models.js";

const PASSWORD = "Password123!";

type Agent = ReturnType<typeof request.agent>;

describe("Sponsor Rewards", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let admin: Agent;
    let advising: Agent;
    let normal: Agent;
    let advisor: Agent;

    let sponsorId: string;
    let surveyId: string;
    let questionIds: { rating: string; text: string; choice: string };
    let aiLogId: string;

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }

    function surveyAnswers(overrides: Partial<Record<keyof typeof questionIds, unknown>> = {}) {
        const values = { rating: 4, text: "Helpful", choice: "Yes", ...overrides };
        return (Object.keys(questionIds) as (keyof typeof questionIds)[]).map((kind) => ({
            questionId: questionIds[kind],
            value: values[kind],
        }));
    }

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);

        // One create() per user, like the wallet test: TypeScript then checks each
        // object against the User model and keeps role values as exact literals.
        await User.create({
            email: "rewards.admin@guc.edu.eg",
            password,
            fullName: "Rewards Admin",
            role: "Administrator",
        });
        await User.create({
            email: "rewards.advisor@guc.edu.eg",
            password,
            fullName: "Rewards Advisor",
            role: "Advisor",
        });
        await User.create({
            email: "rewards.advising@student.guc.edu.eg",
            password,
            fullName: "Rewards Advising",
            role: "Advising Student",
            student: {
                studentId: "64-20001",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Draft" },
            },
        });
        await User.create({
            email: "rewards.normal@student.guc.edu.eg",
            password,
            fullName: "Rewards Normal",
            role: "Normal Student",
            student: {
                studentId: "64-20002",
                studentType: "Normal",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });

        admin = await login("rewards.admin@guc.edu.eg");
        advisor = await login("rewards.advisor@guc.edu.eg");
        advising = await login("rewards.advising@student.guc.edu.eg");
        normal = await login("rewards.normal@student.guc.edu.eg");

        const sponsor = await admin
            .post("/api/rewards/admin/sponsors")
            .send({ name: "Acme Cloud", description: "Cloud credits" });
        expect(sponsor.status).toBe(201);
        sponsorId = sponsor.body.sponsor.id;

        const survey = await admin.post("/api/rewards/admin/tasks").send({
            type: "survey",
            title: "Course tools survey",
            points: 50,
            questions: [
                { prompt: "How useful was the lab?", kind: "rating" },
                { prompt: "What would you change?", kind: "text" },
                { prompt: "Would you recommend it?", kind: "choice", options: ["Yes", "No"] },
            ],
        });
        expect(survey.status).toBe(201);
        surveyId = survey.body.task.id;
        const [rating, text, choice] = survey.body.task.questions;
        questionIds = { rating: rating.id, text: text.id, choice: choice.id };

        const aiLog = await admin.post("/api/rewards/admin/tasks").send({
            type: "ai_log",
            title: "Share an AI coding log",
            points: 80,
        });
        expect(aiLog.status).toBe(201);
        aiLogId = aiLog.body.task.id;
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    describe("access", () => {
        it("lets both kinds of student use the student routes", async () => {
            expect((await advising.get("/api/rewards/tasks")).status).toBe(200);
            expect((await normal.get("/api/rewards/tasks")).status).toBe(200);
        });

        it("keeps staff out of the student routes and students out of admin routes", async () => {
            expect((await advisor.get("/api/rewards/tasks")).status).toBe(403);
            expect((await normal.get("/api/rewards/admin/submissions")).status).toBe(403);
            expect((await advisor.get("/api/rewards/admin/submissions")).status).toBe(403);
        });

        it("requires a login", async () => {
            expect((await request(app).get("/api/rewards/points")).status).toBe(401);
        });
    });

    describe("admin setup rules", () => {
        it("rejects a survey with no questions and a choice question with one option", async () => {
            const empty = await admin
                .post("/api/rewards/admin/tasks")
                .send({ type: "survey", title: "Empty", points: 5 });
            expect(empty.status).toBe(400);

            const oneOption = await admin.post("/api/rewards/admin/tasks").send({
                type: "survey",
                title: "One option",
                points: 5,
                questions: [{ prompt: "Pick", kind: "choice", options: ["Only"] }],
            });
            expect(oneOption.status).toBe(400);
        });

        it("ignores a sponsor sent with a task", async () => {
            const res = await admin.post("/api/rewards/admin/tasks").send({
                sponsor: sponsorId,
                type: "ai_log",
                title: "Inactive log",
                points: 5,
                isActive: false,
            });
            expect(res.status).toBe(201);
            expect(res.body.task).not.toHaveProperty("sponsor");
        });

        it("rejects a duplicate sponsor name", async () => {
            const res = await admin
                .post("/api/rewards/admin/sponsors")
                .send({ name: "Acme Cloud" });
            expect(res.status).toBe(409);
        });
    });

    describe("surveys", () => {
        it("rejects incomplete or invalid answers without awarding points", async () => {
            const missing = await normal
                .post(`/api/rewards/tasks/${surveyId}/submissions`)
                .send({ answers: surveyAnswers().slice(0, 2) });
            expect(missing.status).toBe(400);

            const badRating = await normal
                .post(`/api/rewards/tasks/${surveyId}/submissions`)
                .send({ answers: surveyAnswers({ rating: 9 }) });
            expect(badRating.status).toBe(400);

            const badChoice = await normal
                .post(`/api/rewards/tasks/${surveyId}/submissions`)
                .send({ answers: surveyAnswers({ choice: "Maybe" }) });
            expect(badChoice.status).toBe(400);

            const points = await normal.get("/api/rewards/points");
            expect(points.body.balance).toBe(0);
        });

        it("approves a valid survey on submit and awards its points", async () => {
            const res = await normal
                .post(`/api/rewards/tasks/${surveyId}/submissions`)
                .send({ answers: surveyAnswers() });
            expect(res.status).toBe(201);
            expect(res.body.submission.status).toBe("approved");
            expect(res.body.submission.pointsAwarded).toBe(50);
            expect(res.body.balance).toBe(50);

            const points = await normal.get("/api/rewards/points");
            expect(points.body.balance).toBe(50);
            expect(points.body.entries).toHaveLength(1);
            expect(points.body.entries[0]).toMatchObject({ delta: 50, refType: "task" });
        });

        it("refuses a second submission of the same task", async () => {
            const res = await normal
                .post(`/api/rewards/tasks/${surveyId}/submissions`)
                .send({ answers: surveyAnswers() });
            expect(res.status).toBe(409);
            expect((await normal.get("/api/rewards/points")).body.balance).toBe(50);
        });

        it("shows the student's own submission on the task list", async () => {
            const res = await normal.get("/api/rewards/tasks");
            const survey = res.body.tasks.find((task: { id: string }) => task.id === surveyId);
            expect(survey.mySubmission.status).toBe("approved");
            // Tasks come from the university, so they carry no sponsor.
            expect(survey).not.toHaveProperty("sponsor");
        });
    });

    describe("AI logs", () => {
        let submissionId: string;
        let normalSubmissionId: string;

        it("needs log text, then waits for review without points", async () => {
            const empty = await advising
                .post(`/api/rewards/tasks/${aiLogId}/submissions`)
                .send({ logText: "   " });
            expect(empty.status).toBe(400);

            const nothing = await advising
                .post(`/api/rewards/tasks/${aiLogId}/submissions`)
                .send({ logUrl: "" });
            expect(nothing.status).toBe(400);

            const res = await advising.post(`/api/rewards/tasks/${aiLogId}/submissions`).send({
                logText: "Prompt: write a test\nAnswer: ...",
                logUrl: "https://claude.ai/share/abc",
            });
            expect(res.status).toBe(201);
            expect(res.body.submission.status).toBe("pending");
            expect(res.body.balance).toBe(0);
            submissionId = res.body.submission.id;
        });

        it("appears in the admin review queue", async () => {
            const res = await admin.get("/api/rewards/admin/submissions");
            expect(res.status).toBe(200);
            const entry = res.body.submissions.find((s: { id: string }) => s.id === submissionId);
            expect(entry.student).toEqual({ fullName: "Rewards Advising", studentId: "64-20001" });
            expect(entry.logText).toContain("write a test");
            expect(entry.logUrl).toBe("https://claude.ai/share/abc");
        });

        it("filters the queue by status, type and a search on student or task", async () => {
            const ids = async (query: string) =>
                (await admin.get(`/api/rewards/admin/submissions?${query}`)).body.submissions.map(
                    (s: { id: string }) => s.id,
                );
            expect(await ids("status=all")).toContain(submissionId);
            expect(await ids("status=all&type=ai_log")).toContain(submissionId);
            expect(await ids("status=all&type=survey")).not.toContain(submissionId);
            expect(await ids("status=all&search=rewards%20adv")).toContain(submissionId);
            expect(await ids("status=all&search=64-20001")).toContain(submissionId);
            expect(await ids("status=all&search=nobody%20by%20this%20name")).toEqual([]);
            // Regex characters in a search are matched literally, not as a pattern.
            expect(await ids("status=all&search=.*")).toEqual([]);
        });

        it("accepts only http(s) links, treats an empty link as none, and keeps links off surveys", async () => {
            for (const logUrl of [
                "javascript:alert(1)",
                "ftp://files.example.com/log",
                "not a url",
            ]) {
                const res = await normal
                    .post(`/api/rewards/tasks/${aiLogId}/submissions`)
                    .send({ logText: "My log", logUrl });
                expect(res.status).toBe(400);
            }

            const surveyWithLink = await advising
                .post(`/api/rewards/tasks/${surveyId}/submissions`)
                .send({ answers: surveyAnswers(), logUrl: "https://claude.ai/share/abc" });
            expect(surveyWithLink.status).toBe(400);

            // An empty link box is fine: it is stored as no link at all.
            const emptyLink = await normal
                .post(`/api/rewards/tasks/${aiLogId}/submissions`)
                .send({ logText: "Too short", logUrl: "" });
            expect(emptyLink.status).toBe(201);
            normalSubmissionId = emptyLink.body.submission.id;
            const queue = await admin.get("/api/rewards/admin/submissions");
            const stored = queue.body.submissions.find(
                (s: { id: string }) => s.id === emptyLink.body.submission.id,
            );
            expect(stored.logUrl).toBeNull();
        });

        it("awards the task's points once when approved", async () => {
            const res = await admin
                .post(`/api/rewards/admin/submissions/${submissionId}/review`)
                .send({ decision: "approve", note: "Great log" });
            expect(res.status).toBe(200);
            expect(res.body.submission).toMatchObject({ status: "approved", pointsAwarded: 80 });

            const again = await admin
                .post(`/api/rewards/admin/submissions/${submissionId}/review`)
                .send({ decision: "reject" });
            expect(again.status).toBe(409);

            expect((await advising.get("/api/rewards/points")).body.balance).toBe(80);
        });

        it("awards nothing when rejected", async () => {
            const res = await admin
                .post(`/api/rewards/admin/submissions/${normalSubmissionId}/review`)
                .send({ decision: "reject", note: "Please include the full conversation" });
            expect(res.status).toBe(200);
            expect(res.body.submission).toMatchObject({
                status: "rejected",
                pointsAwarded: 0,
                reviewNote: "Please include the full conversation",
            });
            expect((await normal.get("/api/rewards/points")).body.balance).toBe(50);
        });

        it("lets a rejected log be sent again, as a fresh pending attempt", async () => {
            const res = await normal
                .post(`/api/rewards/tasks/${aiLogId}/submissions`)
                .send({ logText: "The full conversation", logUrl: "https://claude.ai/share/xyz" });
            expect(res.status).toBe(201);
            expect(res.body.submission).toMatchObject({
                id: normalSubmissionId,
                status: "pending",
                pointsAwarded: 0,
                reviewNote: null,
                attempt: 2,
            });

            const queue = await admin.get("/api/rewards/admin/submissions");
            const entry = queue.body.submissions.find(
                (s: { id: string }) => s.id === normalSubmissionId,
            );
            expect(entry).toMatchObject({
                logText: "The full conversation",
                logUrl: "https://claude.ai/share/xyz",
                attempt: 2,
            });

            // Pending again, so it cannot be sent a third time until it is decided.
            const whilePending = await normal
                .post(`/api/rewards/tasks/${aiLogId}/submissions`)
                .send({ logText: "Another try" });
            expect(whilePending.status).toBe(409);

            const rejected = await admin
                .post(`/api/rewards/admin/submissions/${normalSubmissionId}/review`)
                .send({ decision: "reject" });
            expect(rejected.status).toBe(200);
            expect((await normal.get("/api/rewards/points")).body.balance).toBe(50);
        });

        it("accepts a link on its own, without a file", async () => {
            const task = await admin.post("/api/rewards/admin/tasks").send({
                type: "ai_log",
                title: "Link-only log",
                points: 10,
            });
            expect(task.status).toBe(201);

            const res = await normal
                .post(`/api/rewards/tasks/${task.body.task.id}/submissions`)
                .send({ logUrl: "https://claude.ai/share/link-only" });
            expect(res.status).toBe(201);
            expect(res.body.submission.status).toBe("pending");

            const queue = await admin.get("/api/rewards/admin/submissions");
            const entry = queue.body.submissions.find(
                (s: { id: string }) => s.id === res.body.submission.id,
            );
            expect(entry).toMatchObject({
                logText: null,
                logUrl: "https://claude.ai/share/link-only",
            });
        });

        it("keeps a submitted task visible after it closes, but does not reopen it", async () => {
            const created = await admin.post("/api/rewards/admin/tasks").send({
                type: "ai_log",
                title: "Closing log",
                points: 15,
            });
            const taskId = created.body.task.id as string;
            const sent = await normal
                .post(`/api/rewards/tasks/${taskId}/submissions`)
                .send({ logText: "My log" });
            expect(sent.status).toBe(201);

            // The task closes while the log is still waiting, then it is rejected.
            const closed = await admin
                .patch(`/api/rewards/admin/tasks/${taskId}`)
                .send({ endsAt: new Date(Date.now() - 60_000).toISOString() });
            expect(closed.status).toBe(200);
            const review = await admin
                .post(`/api/rewards/admin/submissions/${sent.body.submission.id}/review`)
                .send({ decision: "reject", note: "Too short" });
            expect(review.status).toBe(200);

            const find = async (agent: typeof normal) =>
                (await agent.get("/api/rewards/tasks")).body.tasks.find(
                    (task: { id: string }) => task.id === taskId,
                );
            expect(await find(normal)).toMatchObject({
                isOpen: false,
                mySubmission: { status: "rejected", reviewNote: "Too short" },
            });
            // A student who never sent it does not see the closed task.
            expect(await find(advising)).toBeUndefined();

            const again = await normal
                .post(`/api/rewards/tasks/${taskId}/submissions`)
                .send({ logText: "A better log" });
            expect(again.status).toBe(404);
        });

        it("shows the student the note on an approved log", async () => {
            const res = await advising.get("/api/rewards/tasks");
            const task = res.body.tasks.find((entry: { id: string }) => entry.id === aiLogId);
            expect(task).toMatchObject({
                isOpen: true,
                mySubmission: { status: "approved", reviewNote: "Great log" },
            });
        });

        it("does not let an approved log be sent again", async () => {
            const res = await advising
                .post(`/api/rewards/tasks/${aiLogId}/submissions`)
                .send({ logText: "Again" });
            expect(res.status).toBe(409);
            expect((await advising.get("/api/rewards/points")).body.balance).toBe(80);
        });
    });

    describe("vouchers", () => {
        let voucherId: string;

        it("creates a voucher whose stock matches its codes, without exposing codes", async () => {
            const created = await admin.post("/api/rewards/admin/vouchers").send({
                sponsor: sponsorId,
                title: "Cloud credit",
                costPoints: 30,
                codes: ["ACME-1", "ACME-2"],
            });
            expect(created.status).toBe(201);
            expect(created.body.voucher.stock).toBe(2);
            voucherId = created.body.voucher.id;

            const list = await normal.get("/api/rewards/vouchers");
            expect(list.status).toBe(200);
            expect(JSON.stringify(list.body)).not.toContain("ACME-");
        });

        it("refuses to redeem without enough points", async () => {
            const expensive = await admin.post("/api/rewards/admin/vouchers").send({
                sponsor: sponsorId,
                title: "Big prize",
                costPoints: 1000,
                codes: ["BIG-1"],
            });
            const res = await normal.post(
                `/api/rewards/vouchers/${expensive.body.voucher.id}/redeem`,
            );
            expect(res.status).toBe(409);
            expect(res.body.error).toContain("950 more points");
        });

        it("redeems: gives a code, lowers stock and charges points", async () => {
            const res = await normal.post(`/api/rewards/vouchers/${voucherId}/redeem`);
            expect(res.status).toBe(201);
            expect(res.body.redemption.code).toBe("ACME-1");
            expect(res.body.balance).toBe(20);

            const voucher = await Voucher.findById(voucherId).select("+codes");
            expect(voucher!.stock).toBe(1);
            expect(voucher!.codes).toEqual(["ACME-2"]);

            const mine = await normal.get("/api/rewards/redemptions");
            expect(mine.body.redemptions).toHaveLength(1);
            expect(mine.body.redemptions[0]).toMatchObject({ code: "ACME-1", costPoints: 30 });

            // The history links the spending row to the redemption, so it can show the code,
            // and can list only what was earned or only what was spent.
            const spent = await normal.get("/api/rewards/points?kind=spent");
            expect(spent.body.entries).toHaveLength(1);
            expect(spent.body.entries[0]).toMatchObject({
                delta: -30,
                refType: "redemption",
                refId: res.body.redemption.id,
            });
            const earned = await normal.get("/api/rewards/points?kind=earned");
            expect(earned.body.entries.every((e: { delta: number }) => e.delta > 0)).toBe(true);
            expect(earned.body.balance).toBe(20);
            const searched = await normal.get("/api/rewards/points?search=redeemed");
            expect(searched.body.entries.map((e: { delta: number }) => e.delta)).toEqual([-30]);
        });

        it("reports sold out once the codes run out", async () => {
            const first = await advising.post(`/api/rewards/vouchers/${voucherId}/redeem`);
            expect(first.status).toBe(201);
            expect(first.body.redemption.code).toBe("ACME-2");

            const soldOut = await advising.post(`/api/rewards/vouchers/${voucherId}/redeem`);
            expect(soldOut.status).toBe(409);
            expect(soldOut.body.error).toContain("sold out");
            expect((await advising.get("/api/rewards/points")).body.balance).toBe(50);
        });

        it("refuses codes that were already added or handed out", async () => {
            const res = await admin
                .post(`/api/rewards/admin/vouchers/${voucherId}/codes`)
                .send({ codes: ["ACME-3", "ACME-1"] });
            expect(res.status).toBe(409);

            const ok = await admin
                .post(`/api/rewards/admin/vouchers/${voucherId}/codes`)
                .send({ codes: ["ACME-3"] });
            expect(ok.status).toBe(200);
            expect(ok.body.voucher.stock).toBe(1);
        });

        it("cannot overspend with two redeems at the same time", async () => {
            const user = await User.findOne({ email: "rewards.normal@student.guc.edu.eg" });
            // Top up to exactly one voucher's worth: 20 + 10 = 30.
            await PointsLedger.create({
                student: user!._id,
                delta: 10,
                reason: "Test top-up",
                refType: "adjustment",
            });

            const twin = await admin.post("/api/rewards/admin/vouchers").send({
                sponsor: sponsorId,
                title: "Twin voucher",
                costPoints: 30,
                codes: ["TWIN-1"],
            });

            const results = await Promise.all([
                normal.post(`/api/rewards/vouchers/${voucherId}/redeem`),
                normal.post(`/api/rewards/vouchers/${twin.body.voucher.id}/redeem`),
            ]);
            const statuses = results.map((res) => res.status).sort();
            expect(statuses).toEqual([201, 409]);
            expect((await normal.get("/api/rewards/points")).body.balance).toBe(0);
        });
    });
});
