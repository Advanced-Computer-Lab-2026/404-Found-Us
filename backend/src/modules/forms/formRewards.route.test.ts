import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import {
    EarnTask,
    PointsLedger,
    PointsLock,
    TaskSubmission,
    Sponsor,
    Voucher,
} from "../rewards/rewards.models.js";
import { Form } from "./Form.js";
import { FormResponse } from "./FormResponse.js";

describe("Forms linked to reward points", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let admin: ReturnType<typeof request.agent>;
    let coordinator: ReturnType<typeof request.agent>;
    let student: ReturnType<typeof request.agent>;
    let other: ReturnType<typeof request.agent>;
    const questionId = randomUUID();
    const input = {
        title: "Campus feedback",
        description: "Help improve the campus.",
        questions: [
            {
                id: questionId,
                type: "short_text",
                label: "Your suggestion",
                required: true,
                options: [],
            },
        ],
        audience: { kind: "ids", studentIds: ["64-00011"] },
        closesAt: null,
        allowEdit: true,
        allowMultiple: false,
        rewardPoints: 50,
    };
    const answers = { [questionId]: "More study spaces" };

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret("Password123!");
        await User.create({
            email: "form-rewards.admin@guc.edu.eg",
            fullName: "Admin",
            role: "Administrator",
            password,
        });
        await User.create({
            email: "form-rewards.coordinator@guc.edu.eg",
            fullName: "Coordinator",
            role: "Coordinator",
            password,
        });
        for (const [name, studentId] of [
            ["student", "64-00011"],
            ["other", "64-00012"],
        ]) {
            await User.create({
                email: `${name}@student.guc.edu.eg`,
                fullName: name,
                role: "Normal Student",
                password,
                student: {
                    studentId,
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    workflow: { status: "Schedule Assigned" },
                },
            });
        }
        const signIn = async (email: string) => {
            const agent = request.agent(app);
            await agent
                .post("/api/auth/login")
                .send({ email, password: "Password123!" })
                .expect(200);
            return agent;
        };
        admin = await signIn("form-rewards.admin@guc.edu.eg");
        coordinator = await signIn("form-rewards.coordinator@guc.edu.eg");
        student = await signIn("student@student.guc.edu.eg");
        other = await signIn("other@student.guc.edu.eg");
        await Promise.all([
            EarnTask.init(),
            TaskSubmission.init(),
            PointsLedger.init(),
            FormResponse.init(),
        ]);
    });
    beforeEach(async () => {
        await Promise.all([
            Form.deleteMany({}),
            FormResponse.deleteMany({}),
            EarnTask.deleteMany({}),
            TaskSubmission.deleteMany({}),
            PointsLedger.deleteMany({}),
            PointsLock.deleteMany({}),
            Sponsor.deleteMany({}),
            Voucher.deleteMany({}),
        ]);
    });
    afterAll(async () => stopTestServer(replSet));

    async function publish(change: object = {}) {
        const settings = { ...input, ...change };
        const created = await admin.post("/api/forms").send(settings).expect(201);
        const form = created.body.form as { id: string; publicId: string };
        await admin.post(`/api/forms/${form.id}/publish`).expect(200);
        const task = await EarnTask.findOne({ formId: form.id });
        return { ...form, settings, task };
    }

    it("only lets administrators enable or change rewards, while preserving normal creator edits", async () => {
        await coordinator.post("/api/forms").send(input).expect(403);
        const created = await coordinator
            .post("/api/forms")
            .send({ ...input, rewardPoints: 0 })
            .expect(201);
        const id = created.body.form.id;
        await admin.put(`/api/forms/${id}`).send(input).expect(200);
        await coordinator
            .put(`/api/forms/${id}`)
            .send({ ...input, rewardPoints: 60 })
            .expect(403);
        await coordinator
            .put(`/api/forms/${id}`)
            .send({ ...input, title: "Updated feedback" })
            .expect(200);
        expect((await EarnTask.findOne({ formId: id }))?.points).toBe(50);
        for (const rewardPoints of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
            await admin
                .post("/api/forms")
                .send({ ...input, rewardPoints })
                .expect(400);
        }
    });

    it("lists published form surveys only for their eligible audience and blocks the old submission path", async () => {
        const draft = await admin.post("/api/forms").send(input).expect(201);
        expect((await student.get("/api/rewards/tasks").expect(200)).body.tasks).toEqual([]);
        await admin.post(`/api/forms/${draft.body.form.id}/publish`).expect(200);
        const tasks = (await student.get("/api/rewards/tasks").expect(200)).body.tasks;
        expect(tasks).toHaveLength(1);
        expect(tasks[0].form).toEqual({
            id: draft.body.form.id,
            publicId: draft.body.form.publicId,
        });
        expect((await other.get("/api/rewards/tasks").expect(200)).body.tasks).toEqual([]);
        await other.post(`/api/respond/${draft.body.form.publicId}`).send({ answers }).expect(403);
        await student
            .post(`/api/rewards/tasks/${tasks[0].id}/submissions`)
            .send({ answers: [] })
            .expect(409);
        await admin
            .patch(`/api/rewards/admin/tasks/${tasks[0].id}`)
            .send({ points: 100, isActive: false })
            .expect(409);
        expect(await PointsLedger.countDocuments()).toBe(0);
    });

    it("awards points with the first valid response and never again for edits or repeat responses", async () => {
        const form = await publish({ allowMultiple: true });
        await student.post(`/api/respond/${form.publicId}`).send({ answers: {} }).expect(400);
        expect(await FormResponse.countDocuments()).toBe(0);
        const first = await student
            .post(`/api/respond/${form.publicId}`)
            .send({ answers })
            .expect(201);
        expect(first.body.pointsAwarded).toBe(50);
        const edited = await student
            .put(`/api/respond/${form.publicId}/responses/${first.body.response.id}`)
            .send({ answers: { [questionId]: "Longer library hours" } })
            .expect(200);
        expect(edited.body.pointsAwarded).toBe(0);
        const repeated = await student
            .post(`/api/respond/${form.publicId}`)
            .send({ answers })
            .expect(201);
        expect(repeated.body.pointsAwarded).toBe(0);
        expect(await TaskSubmission.countDocuments({ task: form.task!._id })).toBe(1);
        expect(await PointsLedger.countDocuments()).toBe(1);
        expect((await student.get("/api/rewards/points").expect(200)).body.balance).toBe(50);
        expect(
            (await student.get(`/api/respond/${form.publicId}`).expect(200)).body.rewards
                .awardedPoints,
        ).toBe(50);
        const queue = await admin.get("/api/rewards/admin/submissions?status=approved").expect(200);
        expect(queue.body.submissions[0].task.formId).toBe(form.id);
    });

    it("awards once when two valid repeat submissions arrive together", async () => {
        const form = await publish({ allowMultiple: true });
        const results = await Promise.all([
            student.post(`/api/respond/${form.publicId}`).send({ answers }),
            student.post(`/api/respond/${form.publicId}`).send({ answers }),
        ]);
        expect(results.map((result) => result.status)).toEqual([201, 201]);
        expect(results.map((result) => result.body.pointsAwarded).sort()).toEqual([0, 50]);
        expect(await FormResponse.countDocuments()).toBe(2);
        expect(await PointsLedger.countDocuments()).toBe(1);
    });

    it("keeps ordinary forms and staff responses outside the reward ledger", async () => {
        const normal = await publish({ rewardPoints: 0 });
        await student.post(`/api/respond/${normal.publicId}`).send({ answers }).expect(201);
        expect(await EarnTask.countDocuments()).toBe(0);
        const rewarded = await publish({ audience: { kind: "everyone" } });
        const response = await coordinator
            .post(`/api/respond/${rewarded.publicId}`)
            .send({ answers })
            .expect(201);
        expect(response.body.pointsAwarded).toBe(0);
        expect(await PointsLedger.countDocuments()).toBe(0);
        const studentOnly = await publish();
        await admin.post(`/api/respond/${studentOnly.publicId}`).send({ answers }).expect(403);
    });

    it("uses form rewards for voucher redemption in the existing balance", async () => {
        const form = await publish();
        await student.post(`/api/respond/${form.publicId}`).send({ answers }).expect(201);
        const sponsor = await admin
            .post("/api/rewards/admin/sponsors")
            .send({ name: "Campus cafe" })
            .expect(201);
        const voucher = await admin
            .post("/api/rewards/admin/vouchers")
            .send({
                sponsor: sponsor.body.sponsor.id,
                title: "Free coffee",
                costPoints: 20,
                codes: ["COFFEE-ONE"],
            })
            .expect(201);
        const redeemed = await student
            .post(`/api/rewards/vouchers/${voucher.body.voucher.id}/redeem`)
            .expect(201);
        expect(redeemed.body.balance).toBe(30);
        expect(redeemed.body.redemption.code).toBe("COFFEE-ONE");
    });

    it("locks rewards after responses and preserves completed tasks when the form closes", async () => {
        const form = await publish();
        await student.post(`/api/respond/${form.publicId}`).send({ answers }).expect(201);
        await admin
            .put(`/api/forms/${form.id}`)
            .send({ ...input, rewardPoints: 100 })
            .expect(409);
        await admin
            .put(`/api/forms/${form.id}`)
            .send({ ...input, title: "Renamed survey" })
            .expect(200);
        expect((await EarnTask.findById(form.task!._id))?.title).toBe("Renamed survey");
        await admin.post(`/api/forms/${form.id}/close`).expect(200);
        expect((await EarnTask.findById(form.task!._id))?.isActive).toBe(false);
        const tasks = (await student.get("/api/rewards/tasks").expect(200)).body.tasks;
        expect(tasks[0].isOpen).toBe(false);
        expect(tasks[0].mySubmission.pointsAwarded).toBe(50);
        await student.post(`/api/respond/${form.publicId}`).send({ answers }).expect(409);
    });

    it("rejects submissions against outdated reward settings and removes deleted draft tasks", async () => {
        const form = await publish();
        await admin
            .put(`/api/forms/${form.id}`)
            .send({ ...input, rewardPoints: 75 })
            .expect(200);
        await student
            .post(`/api/respond/${form.publicId}`)
            .send({ answers, structureVersion: 0 })
            .expect(409);
        expect(await PointsLedger.countDocuments()).toBe(0);
        const response = await student
            .post(`/api/respond/${form.publicId}`)
            .send({ answers, structureVersion: 1 })
            .expect(201);
        expect(response.body.pointsAwarded).toBe(75);
        const draft = await admin.post("/api/forms").send(input).expect(201);
        await admin.delete(`/api/forms/${draft.body.form.id}`).expect(204);
        expect(await EarnTask.countDocuments({ formId: draft.body.form.id })).toBe(0);
    });

    it("rolls the response back if its reward cannot be recorded", async () => {
        const form = await publish();
        await EarnTask.deleteOne({ _id: form.task!._id });
        await student.post(`/api/respond/${form.publicId}`).send({ answers }).expect(500);
        expect(await FormResponse.countDocuments()).toBe(0);
        expect(await TaskSubmission.countDocuments()).toBe(0);
        expect(await PointsLedger.countDocuments()).toBe(0);
    });
});
