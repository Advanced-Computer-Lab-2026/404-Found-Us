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

const PASSWORD = "Password123!";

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
            name: "Winter 2025/2026",
            academicYear: "2025/2026",
            season: "Winter",
            isCurrent: true,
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
