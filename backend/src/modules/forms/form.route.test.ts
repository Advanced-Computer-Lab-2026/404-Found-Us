import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";
import { Form } from "./Form.js";

const PASSWORD = "Password123!";

const draft = {
    title: "Team project registration",
    description: "",
    questions: [
        {
            id: randomUUID(),
            type: "single_choice",
            label: "Preferred track",
            required: true,
            options: ["Web", "Mobile"],
        },
    ],
    audience: null,
    closesAt: "2099-01-15T12:00:00.000Z",
    allowEdit: true,
    allowMultiple: false,
};

describe("Forms", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    async function signIn(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: PASSWORD }).expect(200);
        return agent;
    }

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);
        for (const [name, role] of [
            ["advisor", "Advisor"],
            ["coordinator", "Coordinator"],
            ["admin", "Administrator"],
        ] as const) {
            await User.create({ email: `${name}@guc.edu.eg`, password, fullName: name, role });
        }
        await User.create({
            email: "student@student.guc.edu.eg",
            password,
            fullName: "Student",
            role: "Normal Student",
            student: {
                studentId: "64-00001",
                studentType: "Normal",
                major: "CS",
                currentSemester: 1,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("refuses signed-out users and students", async () => {
        await request(app).get("/api/forms").expect(401);
        const student = await signIn("student@student.guc.edu.eg");
        await student.get("/api/forms").expect(403);
        await student.post("/api/forms").send(draft).expect(403);
    });

    it("creates, updates and deletes a draft", async () => {
        const advisor = await signIn("advisor@guc.edu.eg");
        const created = await advisor.post("/api/forms").send(draft).expect(201);
        const { form } = created.body;
        expect(form.status).toBe("Draft");
        expect(form.publicId).toMatch(/^[0-9a-f-]{36}$/);
        expect(form.questions).toEqual(draft.questions);

        const updated = await advisor
            .put(`/api/forms/${form.id}`)
            .send({ ...draft, title: "Renamed", closesAt: null })
            .expect(200);
        expect(updated.body.form.title).toBe("Renamed");
        expect(updated.body.form.closesAt).toBeNull();
        expect(updated.body.form.publicId).toBe(form.publicId);

        await advisor.delete(`/api/forms/${form.id}`).expect(204);
        await advisor.get(`/api/forms/${form.id}`).expect(404);
    });

    it("hides a form from other creators but not from administrators", async () => {
        const advisor = await signIn("advisor@guc.edu.eg");
        const { body } = await advisor.post("/api/forms").send(draft).expect(201);

        const coordinator = await signIn("coordinator@guc.edu.eg");
        await coordinator.get(`/api/forms/${body.form.id}`).expect(404);
        await coordinator.delete(`/api/forms/${body.form.id}`).expect(404);
        expect((await coordinator.get("/api/forms")).body.forms).toHaveLength(0);

        const admin = await signIn("admin@guc.edu.eg");
        await admin.get(`/api/forms/${body.form.id}`).expect(200);
    });

    async function publish(change: object) {
        const admin = await signIn("admin@guc.edu.eg");
        const { body } = await admin
            .post("/api/forms")
            .send({ ...draft, audience: { kind: "everyone" }, ...change })
            .expect(201);
        await admin.post(`/api/forms/${body.form.id}/publish`).expect(200);
        return body.form as { id: string; publicId: string };
    }

    const question = draft.questions[0]!.id;

    it("allows all fields to change on a published form before its first response", async () => {
        const { id, publicId } = await publish({});
        const admin = await signIn("admin@guc.edu.eg");
        expect((await admin.get(`/api/forms/${id}`)).body.form.responseCount).toBe(0);
        const replacement = {
            ...draft,
            title: "Updated live survey",
            description: "A new description",
            questions: [
                {
                    ...draft.questions[0],
                    id: randomUUID(),
                    label: "New question",
                    options: ["A", "B"],
                },
            ],
            audience: { kind: "roles", roles: ["Normal Student"] },
            closesAt: null,
            allowEdit: false,
            allowMultiple: true,
        };
        const saved = await admin.put(`/api/forms/${id}`).send(replacement).expect(200);
        expect(saved.body.form).toMatchObject({
            ...replacement,
            publicId,
            status: "Published",
            responseCount: 0,
        });
        const student = await signIn("student@student.guc.edu.eg");
        const opened = await student.get(`/api/respond/${publicId}`).expect(200);
        expect(opened.body.form.questions).toEqual(replacement.questions);
        await student
            .post(`/api/respond/${publicId}`)
            .send({ answers: { [replacement.questions[0]!.id]: "A" } })
            .expect(201);
    });

    it("keeps submitted answers intact while allowing title, description and deadline edits", async () => {
        const { id, publicId } = await publish({});
        const student = await signIn("student@student.guc.edu.eg");
        await student
            .post(`/api/respond/${publicId}`)
            .send({ answers: { [question]: "Web" } })
            .expect(201);
        const admin = await signIn("admin@guc.edu.eg");
        expect((await admin.get(`/api/forms/${id}`)).body.form.responseCount).toBe(1);
        const metadata = {
            ...draft,
            audience: { kind: "everyone" },
            title: "New title",
            description: "New description",
            closesAt: "2100-01-01T12:00:00.000Z",
        };
        const saved = await admin.put(`/api/forms/${id}`).send(metadata).expect(200);
        expect(saved.body.form).toMatchObject({
            title: metadata.title,
            description: metadata.description,
            closesAt: metadata.closesAt,
            status: "Published",
            publicId,
            responseCount: 1,
        });
        await admin
            .put(`/api/forms/${id}`)
            .send({ ...metadata, closesAt: null })
            .expect(200);
        const results = await admin.get(`/api/forms/${id}/results`).expect(200);
        expect(results.body.responses).toHaveLength(1);
        expect(results.body.responses[0].answers).toEqual({ [question]: "Web" });
        expect((await student.get(`/api/respond/${publicId}`)).body.form.closesAt).toBeNull();
    });

    it("rejects question, audience and response-rule changes after a response, including from a stale editor", async () => {
        const { id, publicId } = await publish({});
        const admin = await signIn("admin@guc.edu.eg");
        const original = (await admin.get(`/api/forms/${id}`)).body.form;
        const student = await signIn("student@student.guc.edu.eg");
        await student
            .post(`/api/respond/${publicId}`)
            .send({ answers: { [question]: "Web" } })
            .expect(201);
        const first = draft.questions[0]!;
        const changes = [
            { questions: [] },
            { questions: [{ ...first, id: randomUUID() }] },
            { questions: [{ ...first, label: "Renamed question" }] },
            { questions: [{ ...first, type: "short_text", options: [] }] },
            { questions: [{ ...first, required: false }] },
            { questions: [{ ...first, options: ["Web", "Desktop"] }] },
            { questions: [{ ...first, options: ["Mobile", "Web"] }] },
            { questions: [first, { ...first, id: randomUUID() }] },
            { audience: { kind: "roles", roles: ["Advisor"] } },
            { allowEdit: false },
            { allowMultiple: true },
        ];
        for (const change of changes) {
            const denied = await admin
                .put(`/api/forms/${id}`)
                .send({ ...original, ...change })
                .expect(409);
            expect(denied.body.code).toBe("FORM_STRUCTURE_LOCKED");
        }
        const unchanged = (await admin.get(`/api/forms/${id}`)).body.form;
        expect(unchanged.questions).toEqual(original.questions);
        expect(unchanged.audience).toEqual(original.audience);
        expect(unchanged.allowEdit).toBe(true);
        expect(unchanged.allowMultiple).toBe(false);
    });

    it("counts a submission with no optional answers as a response that locks the structure", async () => {
        const optional = [{ ...draft.questions[0], required: false }];
        const { id, publicId } = await publish({ questions: optional });
        const student = await signIn("student@student.guc.edu.eg");
        await student.post(`/api/respond/${publicId}`).send({ answers: {} }).expect(201);
        const admin = await signIn("admin@guc.edu.eg");
        await admin
            .put(`/api/forms/${id}`)
            .send({ ...draft, audience: { kind: "everyone" } })
            .expect(409);
    });

    it("keeps published forms ready to answer and closed forms read-only", async () => {
        const { id } = await publish({});
        const admin = await signIn("admin@guc.edu.eg");
        const input = { ...draft, audience: { kind: "everyone" } };
        for (const change of [
            { questions: [] },
            { audience: null },
            { audience: { kind: "ids", studentIds: ["missing-student"] } },
        ]) {
            await admin
                .put(`/api/forms/${id}`)
                .send({ ...input, ...change })
                .expect(409);
        }
        expect((await admin.get(`/api/forms/${id}`)).body.form.questions).toEqual(draft.questions);
        await admin.post(`/api/forms/${id}/close`).expect(200);
        await admin
            .put(`/api/forms/${id}`)
            .send({ ...input, title: "No change" })
            .expect(409);
    });

    it("preserves permissions for editing a published form", async () => {
        const { id } = await publish({});
        const coordinator = await signIn("coordinator@guc.edu.eg");
        await coordinator.put(`/api/forms/${id}`).send(draft).expect(404);
        const student = await signIn("student@student.guc.edu.eg");
        await student.put(`/api/forms/${id}`).send(draft).expect(403);
        await request(app).put(`/api/forms/${id}`).send(draft).expect(401);
    });

    it("accepts responses to forms created before structure versioning existed", async () => {
        const { id, publicId } = await publish({});
        await Form.collection.updateOne(
            { _id: new mongoose.Types.ObjectId(id) },
            { $unset: { structureVersion: "" } },
        );
        const student = await signIn("student@student.guc.edu.eg");
        await student
            .post(`/api/respond/${publicId}`)
            .send({ answers: { [question]: "Web" } })
            .expect(201);
    });

    it("serializes a first response and an incompatible schema edit", async () => {
        const admin = await signIn("admin@guc.edu.eg");
        const student = await signIn("student@student.guc.edu.eg");
        for (let attempt = 0; attempt < 3; attempt++) {
            const { id, publicId } = await publish({});
            const changed = {
                ...draft,
                audience: { kind: "everyone" },
                questions: [{ ...draft.questions[0], id: randomUUID() }],
            };
            const [edit, submit] = await Promise.all([
                admin.put(`/api/forms/${id}`).send(changed),
                student.post(`/api/respond/${publicId}`).send({ answers: { [question]: "Web" } }),
            ]);
            expect([200, 409]).toContain(edit.status);
            expect([201, 400, 409]).toContain(submit.status);
            expect(edit.status === 200 && submit.status === 201).toBe(false);
            expect(edit.status === 200 || submit.status === 201).toBe(true);
            const final = (await admin.get(`/api/forms/${id}`)).body.form;
            if (submit.status === 201) expect(final.questions).toEqual(draft.questions);
            else expect(final.questions).toEqual(changed.questions);
        }
    });

    it("still accepts independent simultaneous submissions", async () => {
        const { id, publicId } = await publish({});
        const admin = await signIn("admin@guc.edu.eg");
        const student = await signIn("student@student.guc.edu.eg");
        const results = await Promise.all(
            [admin, student].map((agent) =>
                agent.post(`/api/respond/${publicId}`).send({ answers: { [question]: "Web" } }),
            ),
        );
        expect(results.map((result) => result.status)).toEqual([201, 201]);
        expect((await admin.get(`/api/forms/${id}`)).body.form.responseCount).toBe(2);
    });

    it("asks a respondent to reload if the form changed after they opened it", async () => {
        const { id, publicId } = await publish({});
        const student = await signIn("student@student.guc.edu.eg");
        const opened = await student.get(`/api/respond/${publicId}`).expect(200);
        const admin = await signIn("admin@guc.edu.eg");
        await admin
            .put(`/api/forms/${id}`)
            .send({
                ...draft,
                audience: { kind: "everyone" },
                questions: [{ ...draft.questions[0], label: "A different question" }],
            })
            .expect(200);
        const payload = {
            answers: { [question]: "Web" },
            structureVersion: opened.body.form.structureVersion,
        };
        await student.post(`/api/respond/${publicId}`).send(payload).expect(409);
        expect((await admin.get(`/api/forms/${id}`)).body.form.responseCount).toBe(0);
        const latest = await student.get(`/api/respond/${publicId}`).expect(200);
        await student
            .post(`/api/respond/${publicId}`)
            .send({ ...payload, structureVersion: latest.body.form.structureVersion })
            .expect(201);
        // Metadata edits do not invalidate an open response.
        await admin
            .put(`/api/forms/${id}`)
            .send({
                ...draft,
                audience: { kind: "everyone" },
                title: "Renamed survey",
                questions: latest.body.form.questions,
            })
            .expect(200);
        const afterRename = await student.get(`/api/respond/${publicId}`).expect(200);
        expect(afterRename.body.form.structureVersion).toBe(latest.body.form.structureVersion);
    });

    it("accepts one response per person and lets it be edited", async () => {
        const { publicId } = await publish({});
        const student = await signIn("student@student.guc.edu.eg");

        const opened = await student.get(`/api/respond/${publicId}`).expect(200);
        expect(opened.body.respondent.studentId).toBe("64-00001");
        expect(opened.body.response).toBeNull();

        await student.post(`/api/respond/${publicId}`).send({ answers: {} }).expect(400);
        await student
            .post(`/api/respond/${publicId}`)
            .send({ answers: { [question]: "Desktop" } })
            .expect(400);

        const first = { answers: { [question]: "Web" } };
        const { body } = await student.post(`/api/respond/${publicId}`).send(first).expect(201);
        await student.post(`/api/respond/${publicId}`).send(first).expect(409);
        await student
            .put(`/api/respond/${publicId}/responses/${body.response.id}`)
            .send({ answers: { [question]: "Mobile" } })
            .expect(200);
        const again = await student.get(`/api/respond/${publicId}`).expect(200);
        expect(again.body.response.answers[question]).toBe("Mobile");
    });

    it("takes repeat responses only when allowed, and none once closed", async () => {
        const { id, publicId } = await publish({ allowMultiple: true, allowEdit: false });
        const student = await signIn("student@student.guc.edu.eg");
        const answer = { answers: { [question]: "Web" } };
        const { body } = await student.post(`/api/respond/${publicId}`).send(answer).expect(201);
        await student.post(`/api/respond/${publicId}`).send(answer).expect(201);
        await student
            .put(`/api/respond/${publicId}/responses/${body.response.id}`)
            .send(answer)
            .expect(409);

        const admin = await signIn("admin@guc.edu.eg");
        await admin.post(`/api/forms/${id}/close`).expect(200);
        await student.post(`/api/respond/${publicId}`).send(answer).expect(409);
    });

    it("keeps people outside the audience out, and drafts hidden", async () => {
        const { publicId } = await publish({ audience: { kind: "roles", roles: ["Advisor"] } });
        const student = await signIn("student@student.guc.edu.eg");
        await student.get(`/api/respond/${publicId}`).expect(403);

        const admin = await signIn("admin@guc.edu.eg");
        const preview = await admin.get(`/api/respond/${publicId}`).expect(200);
        expect(preview.body.preview).toBe(true);

        const { body } = await admin.post("/api/forms").send(draft).expect(201);
        await student.get(`/api/respond/${body.form.publicId}`).expect(404);
    });

    it("shows results and exports them safely to the form's managers only", async () => {
        const { id } = await publish({
            title: "Survey",
            questions: [
                {
                    id: question,
                    type: "short_text",
                    label: 'Say "hi"',
                    required: true,
                    options: [],
                },
            ],
        });
        const admin = await signIn("admin@guc.edu.eg");
        const before = await admin.get(`/api/forms/${id}/results`).expect(200);
        const { publicId } = before.body.form;
        expect(before.body.waiting.length).toBe(before.body.audienceCount);

        const student = await signIn("student@student.guc.edu.eg");
        await student
            .post(`/api/respond/${publicId}`)
            .send({ answers: { [question]: "=HYPERLINK(1)" } })
            .expect(201);

        const after = await admin.get(`/api/forms/${id}/results`).expect(200);
        expect(after.body.responses).toHaveLength(1);
        expect(after.body.responses[0].respondent.studentId).toBe("64-00001");
        expect(after.body.waiting.length).toBe(after.body.audienceCount - 1);

        const csv = await admin.get(`/api/forms/${id}/export.csv`).expect(200);
        expect(csv.headers["content-disposition"]).toContain("Survey.csv");
        expect(csv.text).toContain('"Say ""hi"""');
        expect(csv.text).toContain('"\'=HYPERLINK(1)"');

        await student.get(`/api/forms/${id}/results`).expect(403);
        const coordinator = await signIn("coordinator@guc.edu.eg");
        await coordinator.get(`/api/forms/${id}/export.csv`).expect(404);
    });

    it("lets an advisor reach any student, but not staff or everyone", async () => {
        const advisor = await signIn("advisor@guc.edu.eg");
        const send = async (audience: object, status: number) => {
            const { body } = await advisor
                .post("/api/forms")
                .send({ ...draft, audience })
                .expect(201);
            await advisor.post(`/api/forms/${body.form.id}/publish`).expect(status);
        };
        await send({ kind: "everyone" }, 409);
        await send({ kind: "roles", roles: ["Coordinator"] }, 409);
        await send({ kind: "students", filters: [{ field: "myAdvisees" }] }, 409);
        await send({ kind: "students", filters: [] }, 200);
        await send({ kind: "ids", studentIds: ["64-00001"] }, 200);
    });

    it("narrows students by every filter", async () => {
        const course = new mongoose.Types.ObjectId();
        const student = await User.findOne({ email: "student@student.guc.edu.eg" });
        await User.updateOne({ _id: student!._id }, { "student.gpa": 1.5 });
        await AcademicRecord.create({
            student: student!._id,
            course,
            term: new mongoose.Types.ObjectId(),
            status: "completed",
        });

        const admin = await signIn("admin@guc.edu.eg");
        const reaches = async (...filters: object[]) => {
            const { body } = await admin
                .post("/api/forms")
                .send({ ...draft, audience: { kind: "students", filters } })
                .expect(201);
            const summary = await admin.get(`/api/forms/${body.form.id}/audience`).expect(200);
            return summary.body.count as number;
        };
        const done = { field: "course", status: "completed", courseIds: [String(course)] };
        const good = { field: "gpa", max: 2 };

        expect(await reaches(done, good)).toBe(1);
        expect(await reaches(done, { field: "studentType", values: ["Normal"] })).toBe(1);
        expect(await reaches(done, { field: "studentType", values: ["Advising"] })).toBe(0);
        expect(await reaches({ field: "gpa", min: 2 })).toBe(0);
        expect(await reaches({ ...done, status: "taking" })).toBe(0);
        expect(await reaches({ field: "major", values: ["DMET"] }, good)).toBe(0);

        await admin
            .post("/api/forms")
            .send({ ...draft, audience: { kind: "students", filters: [{ field: "gpa" }] } })
            .expect(400);
    });

    it("rejects a choice question with fewer than two options", async () => {
        const advisor = await signIn("advisor@guc.edu.eg");
        const res = await advisor
            .post("/api/forms")
            .send({ ...draft, questions: [{ ...draft.questions[0], options: ["Web"] }] })
            .expect(400);
        expect(res.body.issues[0].path).toBe("questions.0.options");
    });
});
