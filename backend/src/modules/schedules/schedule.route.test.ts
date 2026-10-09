import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import type { Types } from "mongoose";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { User, type UserRole } from "../users/User.js";
import { StudentSchedule, type IScheduleMeeting } from "./StudentSchedule.js";
import { SchedulingPreference } from "../preferences/SchedulingPreference.js";

const PASSWORD = "Password123!";

// Req 57: one week from now, so preference submissions are open
const OPEN_DEADLINE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

function meeting(
    overrides: Partial<IScheduleMeeting> &
        Pick<IScheduleMeeting, "courseCode" | "sessionType" | "day">,
): IScheduleMeeting {
    return {
        courseName: "Sample Course",
        groupNumber: 1,
        startTime: "08:15",
        endTime: "09:45",
        location: "H1",
        ...overrides,
    };
}

async function createUser(input: {
    email: string;
    fullName: string;
    role: UserRole;
    password: string;
    studentId?: string;
    studentType?: "Normal" | "Advising";
    workflowStatus?: string;
}) {
    return User.create({
        email: input.email,
        password: input.password,
        fullName: input.fullName,
        role: input.role,
        ...(input.role === "Advisor"
            ? { advisor: { inAdvisingSystem: true, membership: [] } }
            : {}),
        ...(input.studentId
            ? {
                  student: {
                      studentId: input.studentId,
                      studentType: input.studentType,
                      major: "CS",
                      currentSemester: 5,
                      academicStanding: "Good Academic Standing",
                      workflow: { status: input.workflowStatus ?? "Not Started" },
                  },
              }
            : {}),
    });
}

describe("Weekly schedule (Req 31)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let termId: Types.ObjectId;
    let password: string;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        password = await hashSecret(PASSWORD);

        const term = await AcademicTerm.create({
            name: "Winter 2025",
            academicYear: "2025/2026",
            season: "Winter",
            isActive: true,
        });
        termId = term._id;

        const normal = await createUser({
            email: "normal.schedule@student.guc.edu.eg",
            fullName: "Normal Schedule",
            role: "Normal Student",
            password,
            studentId: "64-10001",
            studentType: "Normal",
            workflowStatus: "Schedule Assigned",
        });
        const advisingReady = await createUser({
            email: "advising.ready@student.guc.edu.eg",
            fullName: "Advising Ready",
            role: "Advising Student",
            password,
            studentId: "64-10002",
            studentType: "Advising",
            workflowStatus: "Ready for Student Review",
        });
        const advisingDraft = await createUser({
            email: "advising.draft@student.guc.edu.eg",
            fullName: "Advising Draft",
            role: "Advising Student",
            password,
            studentId: "64-10003",
            studentType: "Advising",
            workflowStatus: "Draft",
        });
        const advisingFinal = await createUser({
            email: "advising.final@student.guc.edu.eg",
            fullName: "Advising Final",
            role: "Advising Student",
            password,
            studentId: "64-10004",
            studentType: "Advising",
            workflowStatus: "Processed",
        });
        const advisingComplete = await createUser({
            email: "advising.complete@student.guc.edu.eg",
            fullName: "Advising Complete Draft",
            role: "Advising Student",
            password,
            studentId: "64-10005",
            studentType: "Advising",
            workflowStatus: "Draft",
        });
        const advisingEditable = await createUser({
            email: "advising.editable@student.guc.edu.eg",
            fullName: "Advising Editable Draft",
            role: "Advising Student",
            password,
            studentId: "64-10006",
            studentType: "Advising",
            workflowStatus: "Draft",
        });
        const advisingAccept = await createUser({
            email: "advising.accept@student.guc.edu.eg",
            fullName: "Advising Accept",
            role: "Advising Student",
            password,
            studentId: "64-10007",
            studentType: "Advising",
            workflowStatus: "Ready for Student Review",
        });
        const advisingChange = await createUser({
            email: "advising.change@student.guc.edu.eg",
            fullName: "Advising Change",
            role: "Advising Student",
            password,
            studentId: "64-10008",
            studentType: "Advising",
            workflowStatus: "Ready for Student Review",
        });

        await createUser({
            email: "advisor.schedule@guc.edu.eg",
            fullName: "Advisor Schedule",
            role: "Advisor",
            password,
        });
        await createUser({
            email: "coordinator.schedule@guc.edu.eg",
            fullName: "Coordinator Schedule",
            role: "Coordinator",
            password,
        });
        await createUser({
            email: "admin.schedule@guc.edu.eg",
            fullName: "Admin Schedule",
            role: "Administrator",
            password,
        });

        await StudentSchedule.create({
            studentId: normal._id,
            termId,
            kind: "standard",
            status: "processed",
            blockingIssues: [],
            requiredSessions: [
                {
                    courseCode: "CSEN 301",
                    courseName: "Data Structures and Algorithms",
                    sessionType: "lecture",
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "CSEN 301",
                    courseName: "Data Structures and Algorithms",
                    sessionType: "lecture",
                    day: "Sunday",
                    location: "H1",
                }),
                meeting({
                    courseCode: "CSEN 301",
                    courseName: "Data Structures and Algorithms",
                    sessionType: "tutorial",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "11:30",
                    location: "C7.201",
                }),
            ],
        });

        await StudentSchedule.create({
            studentId: advisingReady._id,
            termId,
            kind: "advising",
            status: "ready_for_review",
            blockingIssues: [],
            requiredSessions: [
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    slotCount: 1,
                },
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lab",
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    day: "Sunday",
                    location: "H4",
                }),
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lab",
                    day: "Wednesday",
                    startTime: "08:15",
                    endTime: "10:15",
                    location: "B3.101",
                }),
            ],
        });

        await StudentSchedule.create({
            studentId: advisingDraft._id,
            termId,
            kind: "advising",
            status: "draft",
            blockingIssues: ["CSEN 501 lab is not assigned"],
            requiredSessions: [
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    slotCount: 1,
                },
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lab",
                    slotCount: 1,
                },
                {
                    courseCode: "MATH 501",
                    courseName: "Mathematics V (Discrete Math)",
                    sessionType: "lecture",
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    day: "Sunday",
                    startTime: "10:00",
                    endTime: "11:30",
                    location: "H4",
                }),
                meeting({
                    courseCode: "MATH 501",
                    courseName: "Mathematics V (Discrete Math)",
                    sessionType: "lecture",
                    day: "Sunday",
                    startTime: "10:00",
                    endTime: "11:30",
                    location: "H5",
                }),
            ],
        });

        await StudentSchedule.create({
            studentId: advisingEditable._id,
            termId,
            kind: "advising",
            status: "draft",
            blockingIssues: [],
            requiredSessions: [
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    slotCount: 1,
                },
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lab",
                    slotCount: 1,
                },
                {
                    courseCode: "MATH 501",
                    courseName: "Mathematics V (Discrete Math)",
                    sessionType: "lecture",
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    day: "Sunday",
                    startTime: "10:00",
                    endTime: "11:30",
                    location: "H4",
                }),
                meeting({
                    courseCode: "MATH 501",
                    courseName: "Mathematics V (Discrete Math)",
                    sessionType: "lecture",
                    day: "Sunday",
                    startTime: "10:00",
                    endTime: "11:30",
                    location: "H5",
                }),
            ],
        });

        await StudentSchedule.create({
            studentId: advisingComplete._id,
            termId,
            kind: "advising",
            status: "draft",
            blockingIssues: [],
            requiredSessions: [
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    day: "Monday",
                    location: "H4",
                }),
            ],
        });

        const reviewable = {
            kind: "advising" as const,
            status: "ready_for_review" as const,
            blockingIssues: [],
            requiredSessions: [
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture" as const,
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    day: "Tuesday",
                    location: "H2",
                }),
            ],
        };
        await StudentSchedule.create({ studentId: advisingAccept._id, termId, ...reviewable });
        await StudentSchedule.create({ studentId: advisingChange._id, termId, ...reviewable });

        await StudentSchedule.create({
            studentId: advisingFinal._id,
            termId,
            kind: "advising",
            status: "processed",
            blockingIssues: [],
            requiredSessions: [],
            meetings: [
                meeting({
                    courseCode: "CSEN 503",
                    courseName: "Introduction to Communication Networks",
                    sessionType: "lecture",
                    day: "Thursday",
                    location: "H5",
                }),
            ],
        });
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

    it("shows a normal student only their processed schedule, including days off", async () => {
        const agent = await login("normal.schedule@student.guc.edu.eg");
        const res = await agent.get("/api/schedules/me");

        expect(res.status).toBe(200);
        expect(res.body.kind).toBe("standard");
        expect(res.body.status).toBe("processed");
        expect(res.body.meetings).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    courseCode: "CSEN 301",
                    courseName: "Data Structures and Algorithms",
                    sessionType: "lecture",
                    location: "H1",
                    day: "Sunday",
                    startTime: "08:15",
                    endTime: "09:45",
                }),
            ]),
        );
        expect(res.body.daysOff).toEqual(
            expect.arrayContaining(["Tuesday", "Wednesday", "Thursday"]),
        );
        expect(res.body.week.find((day: { day: string }) => day.day === "Tuesday").isDayOff).toBe(
            true,
        );
        expect(res.body.blockingIssues).toBeUndefined();
    });

    it("hides an incomplete advising draft from the student and shows a completed draft", async () => {
        const hidden = await login("advising.draft@student.guc.edu.eg");
        const hiddenRes = await hidden.get("/api/schedules/me");
        expect(hiddenRes.status).toBe(404);
        expect(hiddenRes.body.error).toBe("Your schedule is not available yet");
        expect(JSON.stringify(hiddenRes.body)).not.toContain("CSEN 501");

        const ready = await login("advising.ready@student.guc.edu.eg");
        const readyRes = await ready.get("/api/schedules/me");
        expect(readyRes.status).toBe(200);
        expect(readyRes.body.status).toBe("ready_for_review");
        expect(readyRes.body.meetings[0].courseCode).toBe("CSEN 501");
        expect(readyRes.body.meetings[0].location).toBe("H4");

        const finalStudent = await login("advising.final@student.guc.edu.eg");
        const finalRes = await finalStudent.get("/api/schedules/me");
        expect(finalRes.status).toBe(200);
        expect(finalRes.body.status).toBe("processed");
    });

    it("lets advisors and coordinators view an advising draft that the student cannot see", async () => {
        const advisor = await login("advisor.schedule@guc.edu.eg");
        const draft = await advisor.get("/api/schedules/students/64-10003");
        expect(draft.status).toBe(200);
        expect(draft.body.status).toBe("draft");
        expect(draft.body.readOnly).toBe(false);
        expect(draft.body.canEdit).toBe(true);
        expect(draft.body.blockingIssues).toContain("CSEN 501 lab is not assigned");
        expect(draft.body.blockingIssues).toContain(
            "CSEN 501 lecture clashes with MATH 501 lecture",
        );
        expect(draft.body.missingSessions).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    courseCode: "CSEN 501",
                    sessionType: "lab",
                    assigned: 0,
                }),
            ]),
        );

        const normalAttempt = await advisor.get("/api/schedules/students/64-10001");
        expect(normalAttempt.status).toBe(403);

        const coordinator = await login("coordinator.schedule@guc.edu.eg");
        const ready = await coordinator.get("/api/schedules/students/64-10002");
        expect(ready.status).toBe(200);
        expect(ready.body.statusLabel).toBe("Ready for Student Review");
    });

    it("gives administrators read-only access to advising drafts and processed normal schedules", async () => {
        const admin = await login("admin.schedule@guc.edu.eg");

        const draft = await admin.get("/api/schedules/students/64-10003");
        expect(draft.status).toBe(200);
        expect(draft.body.readOnly).toBe(true);
        expect(draft.body.meetings[0].courseName).toBe("Database I");

        const normal = await admin.get("/api/schedules/students/64-10001");
        expect(normal.status).toBe(200);
        expect(normal.body.readOnly).toBe(true);
        expect(normal.body.kind).toBe("standard");

        const own = await admin.get("/api/schedules/me");
        expect(own.status).toBe(403);
    });

    it("lists hidden advising drafts for staff and processed normal schedules for administrators", async () => {
        const coordinator = await login("coordinator.schedule@guc.edu.eg");
        const coordinatorList = await coordinator.get("/api/schedules/students");
        expect(coordinatorList.status).toBe(200);
        const coordinatorIds = coordinatorList.body.students.map(
            (student: { studentId: string }) => student.studentId,
        );
        expect(coordinatorIds).toContain("64-10003");
        expect(coordinatorIds).not.toContain("64-10001");
        expect(
            coordinatorList.body.students.find(
                (student: { studentId: string }) => student.studentId === "64-10003",
            ),
        ).toMatchObject({ schedulePhase: "draft", visibleToStudent: false });

        const admin = await login("admin.schedule@guc.edu.eg");
        const adminList = await admin.get("/api/schedules/students");
        expect(adminList.status).toBe(200);
        const adminIds = adminList.body.students.map(
            (student: { studentId: string }) => student.studentId,
        );
        expect(adminIds).toEqual(expect.arrayContaining(["64-10001", "64-10002", "64-10003"]));
    });

    it("lets an advisor release a completed draft and then the student can see it", async () => {
        const student = await login("advising.complete@student.guc.edu.eg");
        const beforeRelease = await student.get("/api/schedules/me");
        expect(beforeRelease.status).toBe(404);

        const advisor = await login("advisor.schedule@guc.edu.eg");
        const draft = await advisor.get("/api/schedules/students/64-10005");
        expect(draft.body.canMarkReadyForReview).toBe(true);

        const released = await advisor.patch("/api/schedules/students/64-10005/ready-for-review");
        expect(released.status).toBe(200);
        expect(released.body.status).toBe("ready_for_review");
        expect(released.body.canMarkReadyForReview).toBe(false);

        const afterRelease = await student.get("/api/schedules/me");
        expect(afterRelease.status).toBe(200);
        expect(afterRelease.body.statusLabel).toBe("Ready for Student Review");

        const again = await advisor.patch("/api/schedules/students/64-10005/ready-for-review");
        expect(again.status).toBe(409);
    });

    it("refuses to release an incomplete draft and blocks students and administrators", async () => {
        const advisor = await login("advisor.schedule@guc.edu.eg");
        const incomplete = await advisor.patch("/api/schedules/students/64-10003/ready-for-review");
        expect(incomplete.status).toBe(409);
        expect(incomplete.body.error).toBe(
            "Resolve every blocking issue and assign all required slots first",
        );

        const stillHidden = await login("advising.draft@student.guc.edu.eg");
        expect((await stillHidden.get("/api/schedules/me")).status).toBe(404);

        const admin = await login("admin.schedule@guc.edu.eg");
        expect(
            (await admin.patch("/api/schedules/students/64-10003/ready-for-review")).status,
        ).toBe(403);

        const student = await login("normal.schedule@student.guc.edu.eg");
        expect(
            (await student.patch("/api/schedules/students/64-10003/ready-for-review")).status,
        ).toBe(403);
    });

    it("lets an advisor move a clash and assign a missing lab, then release the draft", async () => {
        const advisor = await login("advisor.schedule@guc.edu.eg");
        const before = await advisor.get("/api/schedules/students/64-10006");
        expect(before.body.canMarkReadyForReview).toBe(false);
        expect(before.body.canEdit).toBe(true);

        const moved = await advisor.patch("/api/schedules/students/64-10006/meetings/1").send({
            day: "Monday",
            startTime: "10:00",
            endTime: "11:30",
            location: "H5",
        });
        expect(moved.status).toBe(200);
        expect(moved.body.meetings[1]).toMatchObject({
            courseCode: "MATH 501",
            day: "Monday",
            startTime: "10:00",
        });
        expect(moved.body.blockingIssues).not.toEqual(
            expect.arrayContaining(["CSEN 501 lecture clashes with MATH 501 lecture"]),
        );
        expect(moved.body.canMarkReadyForReview).toBe(false);

        const assigned = await advisor.post("/api/schedules/students/64-10006/meetings").send({
            courseCode: "CSEN 501",
            sessionType: "lab",
            day: "Wednesday",
            startTime: "08:15",
            endTime: "10:15",
            location: "B3.104",
        });
        expect(assigned.status).toBe(200);
        expect(assigned.body.missingSessions).toEqual([]);
        expect(assigned.body.blockingIssues).toEqual([]);
        expect(assigned.body.canMarkReadyForReview).toBe(true);

        const released = await advisor.patch("/api/schedules/students/64-10006/ready-for-review");
        expect(released.status).toBe(200);
        expect(released.body.status).toBe("ready_for_review");
        expect(released.body.canEdit).toBe(false);
        expect(released.body.canMarkReadyForReview).toBe(false);

        const student = await login("advising.editable@student.guc.edu.eg");
        const visible = await student.get("/api/schedules/me");
        expect(visible.status).toBe(200);
        expect(visible.body.status).toBe("ready_for_review");
    });

    it("blocks students and administrators from editing a draft", async () => {
        const advisor = await login("advisor.schedule@guc.edu.eg");
        const ready = await advisor.patch("/api/schedules/students/64-10002/meetings/0").send({
            day: "Tuesday",
            startTime: "08:15",
            endTime: "09:45",
            location: "H4",
        });
        expect(ready.status).toBe(403);

        const admin = await login("admin.schedule@guc.edu.eg");
        expect(
            (
                await admin.patch("/api/schedules/students/64-10003/meetings/0").send({
                    day: "Tuesday",
                    startTime: "08:15",
                    endTime: "09:45",
                    location: "H4",
                })
            ).status,
        ).toBe(403);

        const student = await login("normal.schedule@student.guc.edu.eg");
        expect(
            (
                await student.post("/api/schedules/students/64-10003/meetings").send({
                    courseCode: "CSEN 501",
                    sessionType: "lab",
                    day: "Wednesday",
                    startTime: "08:15",
                    endTime: "10:15",
                    location: "B3.104",
                })
            ).status,
        ).toBe(403);
    });

    it("lets an advising student accept a completed draft into a processed schedule", async () => {
        const student = await login("advising.accept@student.guc.edu.eg");
        const before = await student.get("/api/schedules/me");
        expect(before.status).toBe(200);
        expect(before.body.canRespond).toBe(true);
        expect(before.body.daysOff).toEqual(
            expect.arrayContaining(["Sunday", "Monday", "Wednesday", "Thursday"]),
        );

        const accepted = await student.post("/api/schedules/me/accept");
        expect(accepted.status).toBe(200);
        expect(accepted.body.status).toBe("processed");
        expect(accepted.body.statusLabel).toBe("Processed");
        expect(accepted.body.canRespond).toBe(false);

        const again = await student.post("/api/schedules/me/accept");
        expect(again.status).toBe(409);

        const saved = await User.findOne({ email: "advising.accept@student.guc.edu.eg" });
        expect(saved?.student?.workflow.status).toBe("Processed");
    });

    it("lets an advising student send the draft back with a comment", async () => {
        const student = await login("advising.change@student.guc.edu.eg");
        const empty = await student
            .post("/api/schedules/me/change-request")
            .send({ comment: "  " });
        expect(empty.status).toBe(400);

        const sent = await student
            .post("/api/schedules/me/change-request")
            .send({ comment: "Please move the Tuesday lecture to Thursday morning." });
        expect(sent.status).toBe(200);
        expect(sent.body).toMatchObject({
            message: "Your change request was sent to your advisor",
            status: "draft",
        });

        const hidden = await student.get("/api/schedules/me");
        expect(hidden.status).toBe(404);

        const advisor = await login("advisor.schedule@guc.edu.eg");
        const draft = await advisor.get("/api/schedules/students/64-10008");
        expect(draft.status).toBe(200);
        expect(draft.body.status).toBe("draft");
        expect(draft.body.statusLabel).toBe("Needs revision");
        expect(draft.body.canEdit).toBe(true);
        expect(draft.body.revisionComments).toEqual([
            expect.objectContaining({
                body: "Please move the Tuesday lecture to Thursday morning.",
            }),
        ]);

        const saved = await User.findOne({ email: "advising.change@student.guc.edu.eg" });
        expect(saved?.student?.workflow.status).toBe("Change Request Pending");
    });

    it("refuses review actions from other roles and from schedules that are not ready", async () => {
        const normal = await login("normal.schedule@student.guc.edu.eg");
        expect((await normal.post("/api/schedules/me/accept")).status).toBe(403);

        const draft = await login("advising.draft@student.guc.edu.eg");
        expect(
            (await draft.post("/api/schedules/me/change-request").send({ comment: "No" })).status,
        ).toBe(409);

        const advisor = await login("advisor.schedule@guc.edu.eg");
        expect((await advisor.post("/api/schedules/me/accept")).status).toBe(403);
    });

    it("rejects unauthenticated and student access to another student's schedule", async () => {
        const anon = await request(app).get("/api/schedules/me");
        expect(anon.status).toBe(401);

        const student = await login("normal.schedule@student.guc.edu.eg");
        const other = await student.get("/api/schedules/students/64-10002");
        expect(other.status).toBe(403);
    });
});

describe("Scheduling preferences (Req 57)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let termId: Types.ObjectId;

    const fullPreferences = {
        preferredDays: ["Sunday", "Monday"],
        avoidedDays: ["Wednesday"],
        preferredTimeRanges: ["10:00-13:00"],
        avoidedTimeRanges: ["08:15-09:45"],
        preferredGroups: ["T12"],
        desiredDaysOff: ["Thursday"],
        priorityOrder: ["desiredDaysOff", "avoidedTimeRanges", "preferredDays"],
        notes: "I work on Thursdays.",
    };

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);

        const term = await AcademicTerm.create({
            name: "Winter 2025/2026",
            academicYear: "2025/2026",
            season: "Winter",
            isCurrent: true,
            advisingDeadline: OPEN_DEADLINE,
        });
        termId = term._id;

        await createUser({
            email: "advising.prefs@student.guc.edu.eg",
            fullName: "Advising Prefs",
            role: "Advising Student",
            password,
            studentId: "64-20001",
            studentType: "Advising",
        });
        await createUser({
            email: "normal.prefs@student.guc.edu.eg",
            fullName: "Normal Prefs",
            role: "Normal Student",
            password,
            studentId: "64-20002",
            studentType: "Normal",
        });
        await createUser({
            email: "advisor.prefs@guc.edu.eg",
            fullName: "Advisor Prefs",
            role: "Advisor",
            password,
        });
        await createUser({
            email: "coordinator.prefs@guc.edu.eg",
            fullName: "Coordinator Prefs",
            role: "Coordinator",
            password,
        });
        await createUser({
            email: "admin.prefs@guc.edu.eg",
            fullName: "Admin Prefs",
            role: "Administrator",
            password,
        });

        // Draft whose two lectures clash on Sunday 10:00-11:30
        const clashStudent = await createUser({
            email: "advising.clash@student.guc.edu.eg",
            fullName: "Advising Clash",
            role: "Advising Student",
            password,
            studentId: "64-20003",
            studentType: "Advising",
            workflowStatus: "Draft",
        });
        await StudentSchedule.create({
            studentId: clashStudent._id,
            termId,
            kind: "advising",
            status: "draft",
            blockingIssues: [],
            requiredSessions: [
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    slotCount: 1,
                },
                {
                    courseCode: "MATH 501",
                    courseName: "Mathematics V (Discrete Math)",
                    sessionType: "lecture",
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    day: "Sunday",
                    startTime: "10:00",
                    endTime: "11:30",
                    location: "H4",
                }),
                meeting({
                    courseCode: "MATH 501",
                    courseName: "Mathematics V (Discrete Math)",
                    sessionType: "lecture",
                    day: "Sunday",
                    startTime: "10:00",
                    endTime: "11:30",
                    location: "H5",
                }),
            ],
        });

        // Schedule already released to the student
        const releasedStudent = await createUser({
            email: "advising.released@student.guc.edu.eg",
            fullName: "Advising Released",
            role: "Advising Student",
            password,
            studentId: "64-20005",
            studentType: "Advising",
            workflowStatus: "Ready for Student Review",
        });
        await StudentSchedule.create({
            studentId: releasedStudent._id,
            termId,
            kind: "advising",
            status: "ready_for_review",
            blockingIssues: [],
            requiredSessions: [],
            meetings: [
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    day: "Sunday",
                    startTime: "08:15",
                    endTime: "09:45",
                    location: "H4",
                }),
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lab",
                    day: "Wednesday",
                    startTime: "08:15",
                    endTime: "10:15",
                    location: "B3.104",
                }),
                meeting({
                    courseCode: "MATH 501",
                    courseName: "Mathematics V (Discrete Math)",
                    sessionType: "lecture",
                    day: "Wednesday",
                    startTime: "10:30",
                    endTime: "12:00",
                    location: "H5",
                }),
            ],
        });

        // Req 58: complete draft that misses some of the student's preferences
        const conflictStudent = await createUser({
            email: "advising.conflict@student.guc.edu.eg",
            fullName: "Advising Conflict",
            role: "Advising Student",
            password,
            studentId: "64-20006",
            studentType: "Advising",
            workflowStatus: "Draft",
        });
        await StudentSchedule.create({
            studentId: conflictStudent._id,
            termId,
            kind: "advising",
            status: "draft",
            blockingIssues: [],
            requiredSessions: [
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    slotCount: 1,
                },
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lab",
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    day: "Sunday",
                    startTime: "08:15",
                    endTime: "09:45",
                    location: "H4",
                }),
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lab",
                    day: "Wednesday",
                    startTime: "08:15",
                    endTime: "10:15",
                    location: "B3.104",
                }),
            ],
        });
        await SchedulingPreference.create({
            student: conflictStudent._id,
            term: termId,
            avoidedDays: ["Thursday"],
            avoidedTimeRanges: ["09:00-10:00"],
            desiredDaysOff: ["Wednesday"],
            priorityOrder: ["desiredDaysOff", "avoidedTimeRanges", "avoidedDays"],
        });

        // Req 58: complete draft for a student who submitted no preferences
        const noPrefsStudent = await createUser({
            email: "advising.noprefs@student.guc.edu.eg",
            fullName: "Advising No Prefs",
            role: "Advising Student",
            password,
            studentId: "64-20007",
            studentType: "Advising",
            workflowStatus: "Draft",
        });
        await StudentSchedule.create({
            studentId: noPrefsStudent._id,
            termId,
            kind: "advising",
            status: "draft",
            blockingIssues: [],
            requiredSessions: [
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    day: "Wednesday",
                    location: "H4",
                }),
            ],
        });

        // Draft missing its required Wednesday lab
        const missingStudent = await createUser({
            email: "advising.missing@student.guc.edu.eg",
            fullName: "Advising Missing",
            role: "Advising Student",
            password,
            studentId: "64-20004",
            studentType: "Advising",
            workflowStatus: "Draft",
        });
        await StudentSchedule.create({
            studentId: missingStudent._id,
            termId,
            kind: "advising",
            status: "draft",
            blockingIssues: [],
            requiredSessions: [
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    slotCount: 1,
                },
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lab",
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lecture",
                    day: "Sunday",
                    location: "H4",
                }),
            ],
        });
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

    async function setDeadline(deadline: Date | undefined) {
        await AcademicTerm.updateOne(
            { _id: termId },
            deadline ? { $set: { advisingDeadline: deadline } } : { $unset: { advisingDeadline: 1 } },
        );
    }

    it("shows an open window and no preferences before the student submits", async () => {
        const student = await login("advising.prefs@student.guc.edu.eg");
        const res = await student.get("/api/schedules/me/preferences");

        expect(res.status).toBe(200);
        expect(res.body.isOpen).toBe(true);
        expect(new Date(res.body.advisingDeadline).getTime()).toBe(OPEN_DEADLINE.getTime());
        expect(res.body.term.name).toBe("Winter 2025/2026");
        expect(res.body.preferences).toBeNull();
    });

    it("lets an advising student submit and then update their preferences", async () => {
        const student = await login("advising.prefs@student.guc.edu.eg");

        const submitted = await student.put("/api/schedules/me/preferences").send(fullPreferences);
        expect(submitted.status).toBe(200);
        expect(submitted.body).toMatchObject(fullPreferences);
        expect(submitted.body.updatedAt).toBeDefined();

        const updated = await student.put("/api/schedules/me/preferences").send({
            preferredDays: ["Tuesday"],
            priorityOrder: ["preferredDays"],
        });
        expect(updated.status).toBe(200);
        expect(updated.body.preferredDays).toEqual(["Tuesday"]);
        // Fields left out are cleared, so the saved preferences match the form
        expect(updated.body.desiredDaysOff).toEqual([]);
        expect(updated.body.notes).toBe("");

        const read = await student.get("/api/schedules/me/preferences");
        expect(read.body.preferences.preferredDays).toEqual(["Tuesday"]);
        expect(read.body.preferences.priorityOrder).toEqual(["preferredDays"]);

        // Still one preferences document per student per term
        const advisor = await login("advisor.prefs@guc.edu.eg");
        const advisorView = await advisor.get("/api/advisors/advising-students/64-20001/preferences");
        expect(advisorView.body.preferredDays).toEqual(["Tuesday"]);
    });

    it("refuses submissions after the advising deadline", async () => {
        const student = await login("advising.prefs@student.guc.edu.eg");
        // Deadlines close at the end of their day, so use one from two days ago.
        await setDeadline(new Date(Date.now() - 2 * 24 * 60 * 60 * 1000));

        try {
            const read = await student.get("/api/schedules/me/preferences");
            expect(read.status).toBe(200);
            expect(read.body.isOpen).toBe(false);

            const late = await student.put("/api/schedules/me/preferences").send(fullPreferences);
            expect(late.status).toBe(403);
            expect(late.body.error).toBe("The advising deadline has passed");
        } finally {
            await setDeadline(OPEN_DEADLINE);
        }
    });

    it("refuses submissions when the term has no advising deadline", async () => {
        const student = await login("advising.prefs@student.guc.edu.eg");
        await setDeadline(undefined);

        try {
            const res = await student.put("/api/schedules/me/preferences").send(fullPreferences);
            expect(res.status).toBe(403);
            expect(res.body.error).toBe("No advising deadline is set for the current term");
        } finally {
            await setDeadline(OPEN_DEADLINE);
        }
    });

    it("rejects invalid preferences", async () => {
        const student = await login("advising.prefs@student.guc.edu.eg");

        const cases: [Record<string, unknown>, string][] = [
            [{ preferredDays: ["Funday"] }, "preferredDays.0"],
            [{ preferredDays: ["Sunday", "Sunday"] }, "preferredDays"],
            [{ preferredTimeRanges: ["11:30-10:00"] }, "preferredTimeRanges.0"],
            [{ preferredTimeRanges: ["morning"] }, "preferredTimeRanges.0"],
            [{ priorityOrder: ["preferredGroups"] }, "priorityOrder.0"],
            [
                { preferredDays: ["Monday"], priorityOrder: ["preferredDays", "preferredDays"] },
                "priorityOrder",
            ],
            [{ preferredDays: ["Monday"], avoidedDays: ["Monday"] }, "avoidedDays"],
            [{ preferredDays: ["Monday"], desiredDaysOff: ["Monday"] }, "desiredDaysOff"],
            [{ notes: "x".repeat(501) }, "notes"],
        ];

        for (const [body, path] of cases) {
            const res = await student.put("/api/schedules/me/preferences").send(body);
            expect(res.status, JSON.stringify(body)).toBe(400);
            expect(
                res.body.issues.map((issue: { path: string }) => issue.path),
                JSON.stringify(body),
            ).toContain(path);
        }
    });

    it("blocks everyone except advising students", async () => {
        const normal = await login("normal.prefs@student.guc.edu.eg");
        expect((await normal.get("/api/schedules/me/preferences")).status).toBe(403);
        expect(
            (await normal.put("/api/schedules/me/preferences").send(fullPreferences)).status,
        ).toBe(403);

        const advisor = await login("advisor.prefs@guc.edu.eg");
        expect(
            (await advisor.put("/api/schedules/me/preferences").send(fullPreferences)).status,
        ).toBe(403);

        const anon = await request(app).put("/api/schedules/me/preferences").send(fullPreferences);
        expect(anon.status).toBe(401);
    });

    // Preferences are not guaranteed and cannot override scheduling rules.
    it("keeps a clashing draft blocked even when the student prefers the clashing slot", async () => {
        const advisor = await login("advisor.prefs@guc.edu.eg");
        const before = await advisor.get("/api/schedules/students/64-20003");
        expect(before.status).toBe(200);

        // The student asks for exactly the slot where the two lectures clash
        const student = await login("advising.clash@student.guc.edu.eg");
        const submitted = await student.put("/api/schedules/me/preferences").send({
            preferredDays: ["Sunday"],
            preferredTimeRanges: ["10:00-11:30"],
            desiredDaysOff: ["Monday", "Tuesday", "Wednesday", "Thursday"],
            priorityOrder: ["preferredTimeRanges", "preferredDays", "desiredDaysOff"],
            notes: "Please keep both lectures on Sunday morning.",
        });
        expect(submitted.status).toBe(200);

        // Submitting preferences does not change the draft
        const draft = await advisor.get("/api/schedules/students/64-20003");
        expect(draft.body.meetings).toEqual(before.body.meetings);
        expect(draft.body.blockingIssues).toContain(
            "CSEN 501 lecture clashes with MATH 501 lecture",
        );
        expect(draft.body.canMarkReadyForReview).toBe(false);

        const release = await advisor.patch("/api/schedules/students/64-20003/ready-for-review");
        expect(release.status).toBe(409);
        expect((await student.get("/api/schedules/me")).status).toBe(404);

        // Fixing the clash means using a day the student wanted off; the rule wins
        const moved = await advisor.patch("/api/schedules/students/64-20003/meetings/1").send({
            day: "Monday",
            startTime: "10:00",
            endTime: "11:30",
            location: "H5",
        });
        expect(moved.status).toBe(200);
        expect(moved.body.blockingIssues).toEqual([]);
        expect(moved.body.canMarkReadyForReview).toBe(true);

        const released = await advisor.patch(
            "/api/schedules/students/64-20003/ready-for-review",
        );
        expect(released.status).toBe(200);

        // The student's preferences are kept as submitted
        const preferences = await student.get("/api/schedules/me/preferences");
        expect(preferences.body.preferences.desiredDaysOff).toEqual([
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
        ]);
    });

    it("keeps a draft blocked when a desired day off would leave out a required session", async () => {
        // The missing lab can only go on Wednesday, which the student wants off
        const student = await login("advising.missing@student.guc.edu.eg");
        const submitted = await student.put("/api/schedules/me/preferences").send({
            desiredDaysOff: ["Wednesday"],
            priorityOrder: ["desiredDaysOff"],
        });
        expect(submitted.status).toBe(200);

        const advisor = await login("advisor.prefs@guc.edu.eg");
        const draft = await advisor.get("/api/schedules/students/64-20004");
        expect(draft.body.missingSessions).toEqual([
            expect.objectContaining({ courseCode: "CSEN 501", sessionType: "lab", assigned: 0 }),
        ]);
        expect(draft.body.canMarkReadyForReview).toBe(false);
        expect(
            (await advisor.patch("/api/schedules/students/64-20004/ready-for-review")).status,
        ).toBe(409);

        const assigned = await advisor.post("/api/schedules/students/64-20004/meetings").send({
            courseCode: "CSEN 501",
            sessionType: "lab",
            day: "Wednesday",
            startTime: "08:15",
            endTime: "10:15",
            location: "B3.104",
        });
        expect(assigned.status).toBe(200);
        expect(assigned.body.missingSessions).toEqual([]);
        expect(assigned.body.canMarkReadyForReview).toBe(true);
    });

    it("does not warn about unmet preferences while the draft is hidden", async () => {
        // 64-20004 wants Wednesday off and its unreleased draft now has a Wednesday lab
        const student = await login("advising.missing@student.guc.edu.eg");
        const res = await student.get("/api/schedules/me/preferences");

        expect(res.status).toBe(200);
        expect(res.body.unmetPreferences).toEqual([]);
        expect(JSON.stringify(res.body)).not.toContain("CSEN 501");
    });

    it("warns the student about avoided days and times their released schedule still uses", async () => {
        const student = await login("advising.released@student.guc.edu.eg");
        const saved = await student.put("/api/schedules/me/preferences").send({
            avoidedDays: ["Sunday"],
            avoidedTimeRanges: ["09:00-10:00", "12:00-13:00"],
            desiredDaysOff: ["Wednesday"],
            priorityOrder: ["desiredDaysOff", "avoidedDays", "avoidedTimeRanges"],
        });
        expect(saved.status).toBe(200);

        const res = await student.get("/api/schedules/me/preferences");
        expect(res.status).toBe(200);
        expect(res.body.unmetPreferences).toEqual([
            {
                preference: "desiredDaysOff",
                value: "Wednesday",
                sessions: [
                    expect.objectContaining({ courseCode: "CSEN 501", sessionType: "lab" }),
                    expect.objectContaining({ courseCode: "MATH 501", sessionType: "lecture" }),
                ],
                message:
                    "Wednesday: CSEN 501 lab and MATH 501 lecture are scheduled on this day. They cannot be avoided or replaced.",
            },
            {
                preference: "avoidedDays",
                value: "Sunday",
                sessions: [
                    {
                        courseCode: "CSEN 501",
                        sessionType: "lecture",
                        day: "Sunday",
                        startTime: "08:15",
                        endTime: "09:45",
                    },
                ],
                message:
                    "Sunday: CSEN 501 lecture is scheduled on this day. It cannot be avoided or replaced.",
            },
            {
                preference: "avoidedTimeRanges",
                value: "09:00-10:00",
                sessions: [
                    expect.objectContaining({ courseCode: "CSEN 501", day: "Sunday" }),
                    expect.objectContaining({ courseCode: "CSEN 501", day: "Wednesday" }),
                ],
                message:
                    "09:00-10:00: CSEN 501 lecture and CSEN 501 lab are scheduled during this time. They cannot be avoided or replaced.",
            },
            // 12:00-13:00 only touches the end of MATH 501, so it is met
        ]);
    });

    it("shows no warnings when every avoided day and time is respected", async () => {
        const student = await login("advising.released@student.guc.edu.eg");
        await student.put("/api/schedules/me/preferences").send({
            avoidedDays: ["Monday"],
            avoidedTimeRanges: ["13:00-15:00"],
            desiredDaysOff: ["Thursday"],
            preferredDays: ["Tuesday"],
        });

        const res = await student.get("/api/schedules/me/preferences");
        expect(res.body.unmetPreferences).toEqual([]);
    });

    // =========================
    // Req 58
    // =========================

    it("shows the advisor where the draft misses the student's preferences", async () => {
        const advisor = await login("advisor.prefs@guc.edu.eg");
        const draft = await advisor.get("/api/schedules/students/64-20006");

        expect(draft.status).toBe(200);
        expect(draft.body.blockingIssues).toEqual([]);
        expect(draft.body.preferenceConflicts).toEqual([
            {
                preference: "desiredDaysOff",
                value: "Wednesday",
                sessions: [
                    {
                        courseCode: "CSEN 501",
                        sessionType: "lab",
                        day: "Wednesday",
                        startTime: "08:15",
                        endTime: "10:15",
                    },
                ],
                message:
                    "Wednesday (desired day off): CSEN 501 lab (Wednesday 08:15-10:15) is scheduled on this day.",
            },
            {
                preference: "avoidedTimeRanges",
                value: "09:00-10:00",
                sessions: [
                    expect.objectContaining({ courseCode: "CSEN 501", sessionType: "lecture" }),
                    expect.objectContaining({ courseCode: "CSEN 501", sessionType: "lab" }),
                ],
                message:
                    "09:00-10:00 (avoided time): CSEN 501 lecture (Sunday 08:15-09:45) and CSEN 501 lab (Wednesday 08:15-10:15) are scheduled during this time.",
            },
        ]);

        // Preference conflicts are warnings only, not blocking issues
        expect(draft.body.canMarkReadyForReview).toBe(true);

        // The conflicts follow every move the advisor makes
        const toThursday = await advisor.patch("/api/schedules/students/64-20006/meetings/1").send({
            day: "Thursday",
            startTime: "10:30",
            endTime: "12:30",
            location: "B3.104",
        });
        expect(toThursday.status).toBe(200);
        expect(
            toThursday.body.preferenceConflicts.map(
                (conflict: { preference: string; value: string }) =>
                    `${conflict.preference}:${conflict.value}`,
            ),
        ).toEqual(["avoidedDays:Thursday", "avoidedTimeRanges:09:00-10:00"]);

        const toMonday = await advisor.patch("/api/schedules/students/64-20006/meetings/1").send({
            day: "Monday",
            startTime: "10:30",
            endTime: "12:30",
            location: "B3.104",
        });
        expect(toMonday.body.preferenceConflicts).toEqual([
            expect.objectContaining({
                preference: "avoidedTimeRanges",
                sessions: [expect.objectContaining({ sessionType: "lecture", day: "Sunday" })],
            }),
        ]);

        // A coordinator sees the same conflicts
        const coordinator = await login("coordinator.prefs@guc.edu.eg");
        const coordinatorView = await coordinator.get("/api/schedules/students/64-20006");
        expect(coordinatorView.body.preferenceConflicts).toHaveLength(1);

        // The lecture cannot move, so the advisor releases it with the conflict left in
        const released = await advisor.patch("/api/schedules/students/64-20006/ready-for-review");
        expect(released.status).toBe(200);
        expect(released.body.status).toBe("ready_for_review");
    });

    it("lets a student with no preferences still receive a schedule", async () => {
        const advisor = await login("advisor.prefs@guc.edu.eg");
        const draft = await advisor.get("/api/schedules/students/64-20007");

        expect(draft.status).toBe(200);
        expect(draft.body.preferenceConflicts).toEqual([]);
        expect(draft.body.canMarkReadyForReview).toBe(true);

        const released = await advisor.patch("/api/schedules/students/64-20007/ready-for-review");
        expect(released.status).toBe(200);
    });

    it("does not give preference conflicts to administrators", async () => {
        const admin = await login("admin.prefs@guc.edu.eg");
        const view = await admin.get("/api/schedules/students/64-20006");

        expect(view.status).toBe(200);
        expect(view.body.preferenceConflicts).toBeUndefined();
    });
});
