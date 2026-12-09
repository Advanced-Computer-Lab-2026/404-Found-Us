import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course, type IElectiveProfile } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { ElectiveWindow } from "./ElectiveWindow.js";
import { ElectivePriority } from "./ElectivePriority.js";
import { ElectiveSurveyQuestion } from "./ElectiveSurveyQuestion.js";

const PASSWORD = "Password123!";
const DAY = 24 * 60 * 60 * 1000;

const aiProject: IElectiveProfile = {
    description: "Learning from data",
    topicAreas: ["AI"],
    teachingStyle: "project-based",
    assessmentStyle: "projects",
    workload: "heavy",
    relatedCourses: [],
};
const securityTheory: IElectiveProfile = {
    description: "Locks and keys",
    topicAreas: ["Security"],
    teachingStyle: "theory-based",
    assessmentStyle: "exams",
    workload: "medium",
    relatedCourses: [],
};

function groups(capacity: number, assigned: number) {
    const id = () => new mongoose.Types.ObjectId();
    return [
        {
            id: id(),
            groupNumber: 1,
            lectureSlots: [
                {
                    id: id(),
                    type: "Lecture" as const,
                    groupNumber: "1",
                    day: "Sunday" as const,
                    startTime: "08:30",
                    endTime: "10:00",
                    room: "H1",
                    maxCapacity: capacity,
                    assignedCount: assigned,
                },
            ],
            tutorials: [
                {
                    id: id(),
                    tutorialNumber: 1,
                    tutorialSlots: [
                        {
                            id: id(),
                            type: "Tutorial" as const,
                            groupNumber: "1",
                            day: "Monday" as const,
                            startTime: "08:30",
                            endTime: "10:00",
                            room: "C1",
                            maxCapacity: capacity,
                            assignedCount: assigned,
                        },
                    ],
                    labSlots: [],
                },
            ],
        },
    ];
}

describe("Electives: survey, eligibility and recommendations (Req 129-135, 138)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let termId: mongoose.Types.ObjectId;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);

        const term = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2026/2027",
            season: "Winter",
            isActive: true,
        });
        termId = term._id;
        const past = await AcademicTerm.create({
            name: "Spring 2026",
            academicYear: "2025/2026",
            season: "Spring",
        });
        await ElectiveWindow.create({
            term: termId,
            opensAt: new Date(Date.now() - DAY),
            closesAt: new Date(Date.now() + 7 * DAY),
            electivesRequired: 1,
        });

        const base = {
            creditHours: 4,
            courseType: "core",
            faculty: "CSEN",
            recommendedSemester: 3,
            offeringSeason: "Winter",
            lectureHours: 2,
            tutorialHours: 2,
            labHours: 0,
        } as const;
        const ds = await Course.create({
            ...base,
            courseCode: "CSEN 301",
            courseName: "Data Structures",
        });
        const math = await Course.create({
            ...base,
            courseCode: "MATH 401",
            courseName: "Probability",
        });
        const elective = (courseCode: string, extra: Record<string, unknown>) =>
            Course.create({
                ...base,
                courseType: "elective",
                faculty: "CSEN/DMET",
                recommendedSemester: 9,
                courseCode,
                courseName: `Elective ${courseCode}`,
                ...extra,
            });
        const ai = await elective("ELC 1", {
            prerequisites: ["CSEN 301"],
            electiveProfile: aiProject,
        });
        const unmet = await elective("ELC 2", {
            prerequisites: ["MATH 401"],
            electiveProfile: aiProject,
        });
        const done = await elective("ELC 3", { electiveProfile: aiProject });
        const draft = await elective("ELC 4", { electiveProfile: aiProject });
        const dmetOnly = await elective("ELC 5", { electiveProfile: aiProject });
        const full = await elective("ELC 6", { electiveProfile: securityTheory });
        const security = await elective("ELC 7", { electiveProfile: securityTheory });
        const placeholder = await elective("ELEC 9-I", {});

        const seniors: [string, number][] = [
            ["CS", 9],
            ["CS", 10],
        ];
        const offer = (
            course: { _id: mongoose.Types.ObjectId },
            extra: Record<string, unknown> = {},
        ) =>
            CourseOffering.create({
                course: course._id,
                term: termId,
                isPublished: true,
                eligibleGroups: seniors,
                groups: groups(40, 20),
                ...extra,
            });
        await offer(ai);
        await offer(unmet);
        await offer(done);
        await offer(draft, { isPublished: false });
        await offer(dmetOnly, { eligibleGroups: [["DMET", 9]] });
        await offer(full, { groups: groups(40, 40) });
        const securityOffering = await offer(security, { groups: groups(40, 30) });
        await offer(ds);
        await offer(placeholder);
        await ElectivePriority.create({
            offering: securityOffering._id,
            isPriority: true,
            targetEnrollment: 40,
        });

        await ElectiveSurveyQuestion.create([
            {
                key: "learning",
                order: 1,
                text: "Favourite way to learn?",
                type: "single",
                required: true,
                reasonLabel: "Fits how you like to learn",
                options: [
                    {
                        value: "hands-on",
                        label: "Building things",
                        attributes: ["teaching:project-based"],
                    },
                    { value: "theory", label: "Theory", attributes: ["teaching:theory-based"] },
                ],
            },
            {
                key: "topics",
                order: 2,
                text: "Topics?",
                type: "multiple",
                required: false,
                maxChoices: 1,
                reasonLabel: "Covers a topic you like",
                options: [
                    { value: "ai", label: "AI", attributes: ["topic:AI"] },
                    { value: "security", label: "Security", attributes: ["topic:Security"] },
                ],
            },
        ]);

        const studentProfile = (
            studentId: string,
            type: "Normal" | "Advising",
            semester: number,
        ) => ({
            studentId,
            studentType: type,
            major: "CS" as const,
            currentSemester: semester,
            academicStanding: "Good Academic Standing" as const,
            gpa: 2.0,
            workflow: { status: type === "Normal" ? "Schedule Assigned" : "Draft" },
        });
        const senior = await User.create({
            email: "senior@student.guc.edu.eg",
            password,
            fullName: "Senior Student",
            role: "Normal Student",
            student: studentProfile("58-00001", "Normal", 9),
        });
        await User.create({
            email: "junior@student.guc.edu.eg",
            password,
            fullName: "Junior Student",
            role: "Normal Student",
            student: studentProfile("64-00001", "Normal", 5),
        });
        await User.create({
            email: "advising.senior@student.guc.edu.eg",
            password,
            fullName: "Advising Senior",
            role: "Advising Student",
            student: studentProfile("58-00002", "Advising", 10),
        });
        await User.create({
            email: "advising.junior@student.guc.edu.eg",
            password,
            fullName: "Advising Junior",
            role: "Advising Student",
            student: studentProfile("64-00002", "Advising", 5),
        });
        await User.create({
            email: "advisor@guc.edu.eg",
            password,
            fullName: "An Advisor",
            role: "Advisor",
        });
        await User.create({
            email: "admin@guc.edu.eg",
            password,
            fullName: "An Admin",
            role: "Administrator",
        });

        await AcademicRecord.create([
            {
                student: senior._id,
                course: ds._id,
                term: past._id,
                status: "completed",
                grade: "A",
            },
            {
                student: senior._id,
                course: done._id,
                term: past._id,
                status: "completed",
                grade: "B",
            },
            { student: senior._id, course: math._id, term: past._id, status: "failed", grade: "F" },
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

    it("tells the home page whether to prompt for the survey (Req 129)", async () => {
        const senior = await login("senior@student.guc.edu.eg");
        const res = await senior.get("/api/electives/window");
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({
            eligible: true,
            status: "open",
            electivesRequired: 1,
            survey: { status: "not_started" },
        });

        const junior = await login("junior@student.guc.edu.eg");
        expect((await junior.get("/api/electives/window")).body.eligible).toBe(false);
        const advisor = await login("advisor@guc.edu.eg");
        expect((await advisor.get("/api/electives/window")).body.eligible).toBe(false);
    });

    it("keeps elective selection to 9th- and 10th-semester students", async () => {
        expect((await request(app).get("/api/electives")).status).toBe(401);
        const junior = await login("junior@student.guc.edu.eg");
        const res = await junior.get("/api/electives");
        expect(res.status).toBe(403);
        expect(res.body.error).toMatch(/9th or 10th semester/);
        const advisor = await login("advisor@guc.edu.eg");
        expect((await advisor.get("/api/electives/survey")).status).toBe(403);
    });

    it("lists only eligible electives, ranked, with full ones last (Req 132-133)", async () => {
        const senior = await login("senior@student.guc.edu.eg");
        const res = await senior.get("/api/electives");
        expect(res.status).toBe(200);
        expect(res.body.surveyUsed).toBe(false);
        // ELC 2: unmet prerequisite; ELC 3: completed; ELC 4: unpublished; ELC 5: other
        // major; ELEC 9-I: a curriculum placeholder, not a course.
        const codes = res.body.electives.map((e: { courseCode: string }) => e.courseCode);
        expect(codes.sort()).toEqual(["ELC 1", "ELC 6", "ELC 7"]);

        const last = res.body.electives.at(-1);
        expect(last).toMatchObject({
            courseCode: "ELC 6",
            isFull: true,
            rank: null,
            recommended: false,
        });
        expect(last.seats).toEqual({ capacity: 40, remaining: 0 });
        expect(last.cautions[0]).toBe("No seats left");

        const ai = res.body.electives.find((e: { courseCode: string }) => e.courseCode === "ELC 1");
        expect(ai.prerequisites).toEqual([
            {
                courseCode: "CSEN 301",
                courseName: "Data Structures",
                grade: "A",
                status: "completed",
            },
        ]);
        expect(ai.reasons).toContain("You scored A in CSEN 301 Data Structures");
        // Priority is internal: the score parts never expose it.
        expect(ai.parts).not.toHaveProperty("priority");
        // The parts shown always add up to the score, so the hidden boost can't be spotted.
        for (const elective of res.body.electives) {
            expect(elective.parts.survey).toBeNull();
            expect(elective.parts.academic).toBe(elective.score);
        }
        expect(JSON.stringify(res.body)).not.toMatch(/enrol/i);
        // The seat logic is internal: no reason mentions seats (full courses only get "No seats left").
        for (const elective of res.body.electives) {
            expect(elective.reasons.join(" ")).not.toMatch(/seat/i);
        }
    });

    it("saves drafts, checks answers and submits the survey (Req 130)", async () => {
        const senior = await login("senior@student.guc.edu.eg");

        const draft = await senior
            .put("/api/electives/survey")
            .send({ answers: [{ questionKey: "topics", values: ["ai"] }] });
        expect(draft.status).toBe(200);
        expect(draft.body.status).toBe("draft");
        // A draft is not used for recommendations.
        expect((await senior.get("/api/electives")).body.surveyUsed).toBe(false);

        const missing = await senior
            .put("/api/electives/survey")
            .send({ answers: [{ questionKey: "topics", values: ["ai"] }], submit: true });
        expect(missing.status).toBe(400);
        expect(missing.body.error).toMatch(/required/);

        const badOption = await senior
            .put("/api/electives/survey")
            .send({ answers: [{ questionKey: "learning", values: ["dancing"] }] });
        expect(badOption.status).toBe(400);

        const tooMany = await senior
            .put("/api/electives/survey")
            .send({ answers: [{ questionKey: "topics", values: ["ai", "security"] }] });
        expect(tooMany.status).toBe(400);

        const submitted = await senior.put("/api/electives/survey").send({
            answers: [
                { questionKey: "learning", values: ["hands-on"] },
                { questionKey: "topics", values: ["ai"] },
            ],
            submit: true,
        });
        expect(submitted.status).toBe(200);
        expect(submitted.body.status).toBe("submitted");
        expect(submitted.body.submittedAt).toBeTruthy();

        const list = await senior.get("/api/electives");
        expect(list.body.surveyUsed).toBe(true);
        expect(list.body.electives[0].courseCode).toBe("ELC 1");
        expect(list.body.electives[0].reasons).toContain(
            "Fits how you like to learn: building things",
        );
    });

    it("lets a submitted survey be updated but not turned back into a draft (Req 131)", async () => {
        const senior = await login("senior@student.guc.edu.eg");
        const asDraft = await senior
            .put("/api/electives/survey")
            .send({ answers: [{ questionKey: "learning", values: ["theory"] }] });
        expect(asDraft.status).toBe(409);

        const updated = await senior.put("/api/electives/survey").send({
            answers: [
                { questionKey: "learning", values: ["theory"] },
                { questionKey: "topics", values: ["security"] },
            ],
            submit: true,
        });
        expect(updated.status).toBe(200);
        const survey = await senior.get("/api/electives/survey");
        expect(survey.body.questions[0].answer).toEqual(["theory"]);
        // The theory-and-security answers now favour ELC 7 over ELC 1.
        const list = await senior.get("/api/electives");
        expect(list.body.electives[0].courseCode).toBe("ELC 7");

        expect((await senior.post("/api/electives/survey/skip")).status).toBe(409);
    });

    it("lets a student skip the survey and still get recommendations (Req 129)", async () => {
        const student = await login("advising.senior@student.guc.edu.eg");
        expect((await student.post("/api/electives/survey/skip")).status).toBe(204);
        expect((await student.get("/api/electives/window")).body.survey.status).toBe("skipped");
        const list = await student.get("/api/electives");
        expect(list.body.surveyUsed).toBe(false);
        expect(list.body.electives.some((e: { recommended: boolean }) => e.recommended)).toBe(true);
    });

    it("searches and filters without losing the recommended order (Req 134)", async () => {
        const senior = await login("senior@student.guc.edu.eg");
        const codes = async (query: string) =>
            (await senior.get(`/api/electives?${query}`)).body.electives.map(
                (e: { courseCode: string }) => e.courseCode,
            );
        expect(await codes("search=elc%206")).toEqual(["ELC 6"]);
        expect(await codes("topic=AI")).toEqual(["ELC 1"]);
        expect(await codes("workload=medium")).toEqual(["ELC 7", "ELC 6"]);
        expect(await codes("recommended=true")).toEqual(["ELC 7", "ELC 1"]);
        expect((await senior.get("/api/electives")).body.topics).toEqual(["AI", "Security"]);
    });

    it("shows one elective in full, only when the student can take it (Req 135)", async () => {
        const senior = await login("senior@student.guc.edu.eg");
        const res = await senior.get(`/api/electives/${encodeURIComponent("ELC 1")}`);
        expect(res.status).toBe(200);
        expect(res.body.elective).toMatchObject({
            courseCode: "ELC 1",
            description: "Learning from data",
            teachingStyle: "project-based",
        });
        expect((await senior.get(`/api/electives/${encodeURIComponent("ELC 2")}`)).status).toBe(
            404,
        );
    });

    it("shows staff an advising student's answers and recommendations (Req 138)", async () => {
        const student = await login("advising.senior@student.guc.edu.eg");
        await student.put("/api/electives/survey").send({
            answers: [{ questionKey: "learning", values: ["hands-on"] }],
            submit: true,
        });

        const advisor = await login("advisor@guc.edu.eg");
        const res = await advisor.get("/api/electives/students/58-00002");
        expect(res.status).toBe(200);
        expect(res.body.surveyUsed).toBe(true);
        expect(res.body.survey.questions[0].answerLabels).toEqual(["Building things"]);
        expect(res.body.electives.length).toBeGreaterThan(0);

        expect((await advisor.get("/api/electives/students/64-00002")).status).toBe(409);
        expect((await advisor.get("/api/electives/students/58-00001")).status).toBe(404);
        expect((await student.get("/api/electives/students/58-00002")).status).toBe(403);
        const admin = await login("admin@guc.edu.eg");
        expect((await admin.get("/api/electives/students/58-00002")).status).toBe(403);
    });

    it("blocks survey changes once the window closes", async () => {
        await ElectiveWindow.updateOne(
            { term: termId },
            { opensAt: new Date(Date.now() - 9 * DAY), closesAt: new Date(Date.now() - DAY) },
        );
        try {
            const senior = await login("senior@student.guc.edu.eg");
            const survey = await senior.get("/api/electives/survey");
            expect(survey.body.editable).toBe(false);
            const res = await senior.put("/api/electives/survey").send({
                answers: [{ questionKey: "learning", values: ["theory"] }],
                submit: true,
            });
            expect(res.status).toBe(409);
            expect(res.body.error).toMatch(/closed/);
        } finally {
            await ElectiveWindow.updateOne(
                { term: termId },
                { opensAt: new Date(Date.now() - DAY), closesAt: new Date(Date.now() + 7 * DAY) },
            );
        }
    });
});
