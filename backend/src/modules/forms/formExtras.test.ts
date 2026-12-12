import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { Notification } from "../notifications/Notification.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";
import { FormResponse } from "./FormResponse.js";
import { TeamMembership } from "./TeamMembership.js";

const PASSWORD = "Password123!";
const teamQuestion = randomUUID();
const fileQuestion = randomUUID();

const base = {
    title: "Project teams",
    description: "",
    audience: { kind: "roles", roles: ["Normal Student"] },
    closesAt: null,
    allowEdit: true,
    allowMultiple: false,
};
const team = {
    ...base,
    questions: [
        {
            id: teamQuestion,
            type: "team",
            label: "Teammates",
            required: true,
            options: [],
            teamSize: { min: 2, max: 3 },
        },
    ],
};

describe("Form files, teams, templates and announcements", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    async function signIn(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: PASSWORD }).expect(200);
        return agent;
    }
    const student = (n: number) => signIn(`s${n}@student.guc.edu.eg`);

    async function publish(form: object, options?: object) {
        const admin = await signIn("admin@guc.edu.eg");
        const { body } = await admin.post("/api/forms").send(form).expect(201);
        await admin.post(`/api/forms/${body.form.id}/publish`).send(options).expect(200);
        return body.form as { id: string; publicId: string };
    }

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        // The one-team-per-person rule is an index, so it must exist before the tests run.
        await Promise.all([TeamMembership.init(), FormResponse.init()]);
        const password = await hashSecret(PASSWORD);
        await User.create({
            email: "admin@guc.edu.eg",
            password,
            fullName: "Admin",
            role: "Administrator",
        });
        for (const n of [1, 2, 3]) {
            await User.create({
                email: `s${n}@student.guc.edu.eg`,
                password,
                fullName: `Student ${n}`,
                role: "Normal Student",
                student: {
                    studentId: `64-0000${n}`,
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 1,
                    academicStanding: "Good Academic Standing",
                    workflow: { status: "Schedule Assigned" },
                },
            });
        }
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("notifies the audience only when asked to", async () => {
        await publish(team);
        expect(await Notification.countDocuments({ "link.kind": "form" })).toBe(0);
        const { publicId } = await publish(team, { notify: true, email: true });
        expect(await Notification.countDocuments({ "link.id": publicId })).toBe(3);
    });

    it("invites teammates and keeps each person in one team", async () => {
        const { publicId } = await publish(team);
        const url = `/api/respond/${publicId}`;
        const [one, two, three] = [await student(1), await student(2), await student(3)];
        const invite = (ids: string[]) => ({ answers: { [teamQuestion]: ids } });

        await one
            .post(url)
            .send(invite(["64-00001"]))
            .expect(400);
        await one
            .post(url)
            .send(invite(["99-99999"]))
            .expect(400);
        await one
            .post(url)
            .send(invite(["64-00002"]))
            .expect(201);
        await three
            .post(url)
            .send(invite(["64-00002"]))
            .expect(201);

        const seen = await two.get(url).expect(200);
        expect(seen.body.team.invitations).toHaveLength(2);
        const [first, second] = seen.body.team.invitations;
        await two.post(`${url}/invitations/${first.id}`).send({ accept: true }).expect(204);
        // Accepting one answers the other.
        await two.post(`${url}/invitations/${second.id}`).send({ accept: true }).expect(404);
        await two
            .post(url)
            .send(invite(["64-00003"]))
            .expect(409);

        const after = await two.get(url).expect(200);
        expect(after.body.team.joined.leaderName).toBe("Student 1");
        expect(after.body.team.invitations).toHaveLength(0);
        const leader = await one.get(url).expect(200);
        expect(leader.body.team.members[0].status).toBe("Accepted");

        // Leaving frees them to submit their own.
        await two.post(`${url}/invitations/${first.id}`).send({ accept: false }).expect(204);
        expect((await two.get(url)).body.team.joined).toBeNull();
    });

    it("requires team forms to allow editing", async () => {
        const admin = await signIn("admin@guc.edu.eg");
        await admin
            .post("/api/forms")
            .send({ ...team, allowEdit: false })
            .expect(400);
    });

    it("stores an upload that only its owner and the managers can download", async () => {
        const { publicId } = await publish({
            ...base,
            questions: [
                { id: fileQuestion, type: "file", label: "CV", required: true, options: [] },
            ],
        });
        const url = `/api/respond/${publicId}`;
        const [one, two] = [await student(1), await student(2)];

        await one
            .post(`${url}/files/${fileQuestion}`)
            .attach("file", Buffer.from("x"), "run.exe")
            .expect(400);
        await one
            .post(`${url}/files/${fileQuestion}`)
            .attach("file", Buffer.alloc(5 * 1024 * 1024 + 1), "big.pdf")
            .expect(400);
        const { body } = await one
            .post(`${url}/files/${fileQuestion}`)
            .attach("file", Buffer.from("hello"), "cv.pdf")
            .expect(201);

        const answers = { answers: { [fileQuestion]: body.file.id } };
        await two.post(url).send(answers).expect(400);
        await one.post(url).send(answers).expect(201);

        const download = await one.get(`${url}/files/${body.file.id}`).expect(200);
        expect(download.headers["content-disposition"]).toContain("attachment");
        await two.get(`${url}/files/${body.file.id}`).expect(404);
        const admin = await signIn("admin@guc.edu.eg");
        await admin.get(`${url}/files/${body.file.id}`).expect(200);
    });

    it("saves and deletes a creator's own templates", async () => {
        const admin = await signIn("admin@guc.edu.eg");
        const { body } = await admin.post("/api/form-templates").send(team).expect(201);
        expect(body.template.questions[0].teamSize).toEqual({ min: 2, max: 3 });
        expect(body.template.audience).toBeUndefined();
        expect((await admin.get("/api/form-templates")).body.templates).toHaveLength(1);
        await (await student(1)).get("/api/form-templates").expect(403);
        await admin.delete(`/api/form-templates/${body.template.id}`).expect(204);
    });
});
