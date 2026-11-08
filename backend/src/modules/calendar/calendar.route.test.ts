import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import mongoose, { type Types } from "mongoose";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { env } from "../../config/env.js";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { StudentSchedule, type IScheduleMeeting } from "../schedules/StudentSchedule.js";
import { User } from "../users/User.js";
import { CalendarConnection } from "./CalendarConnection.js";
import { CalendarEventLink } from "./CalendarEventLink.js";
import { decryptToken } from "./tokenCrypto.js";

const PASSWORD = "Password123!";
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const NATIVE_FETCH = globalThis.fetch;

const MEETINGS: IScheduleMeeting[] = [
    {
        courseCode: "CSEN 501",
        courseName: "Databases",
        sessionType: "lecture",
        groupNumber: 1,
        day: "Sunday",
        startTime: "08:15",
        endTime: "09:45",
        location: "H1",
        instructor: "Dr. Wael Fouad",
    },
    {
        courseCode: "CSEN 501",
        courseName: "Databases",
        sessionType: "lab",
        groupNumber: 2,
        day: "Tuesday",
        startTime: "10:00",
        endTime: "12:00",
        location: "B3.101",
    },
];

interface StoredEvent {
    id: string;
    summary: string;
    description: string;
    location: string;
    start: { dateTime: string; timeZone: string };
    end: { dateTime: string; timeZone: string };
    recurrence: string[];
    status?: string;
}

/**
 * A stand-in for Google's token and Calendar endpoints that keeps real state, so
 * tests can assert on what the student's calendar ends up containing.
 */
class FakeGoogle {
    calendars = new Map<string, Map<string, StoredEvent>>();
    calls: { method: string; url: string; body?: string; token?: string }[] = [];
    validAccessTokens = new Set<string>();
    revoked: string[] = [];
    grantedScope = `openid email ${CALENDAR_SCOPE}`;
    refreshRejected = false;
    /** Queued status codes returned, one per call, before normal handling resumes. */
    failNextCalendarCalls: number[] = [];
    failEventWritesWith: number | null = null;
    tokenCounter = 0;

    handle = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
        const url = String(input);
        const method = init?.method ?? "GET";
        const body = init?.body?.toString();
        const token = new Headers(init?.headers).get("authorization")?.replace("Bearer ", "");
        this.calls.push({ method, url, ...(body ? { body } : {}), ...(token ? { token } : {}) });

        if (url === "https://oauth2.googleapis.com/token") return this.tokenEndpoint(body ?? "");
        if (url === "https://oauth2.googleapis.com/revoke") {
            this.revoked.push(new URLSearchParams(body).get("token") ?? "");
            return Response.json({});
        }
        return this.calendarEndpoint(url, method, body, token);
    };

    private tokenEndpoint(body: string): Response {
        const params = new URLSearchParams(body);
        if (params.get("grant_type") === "refresh_token" && this.refreshRejected) {
            return Response.json({ error: "invalid_grant" }, { status: 400 });
        }

        this.tokenCounter += 1;
        const accessToken = `access-${this.tokenCounter}`;
        this.validAccessTokens.add(accessToken);

        const claims = Buffer.from(JSON.stringify({ email: "student@gmail.com" })).toString(
            "base64url",
        );
        return Response.json({
            access_token: accessToken,
            expires_in: 3600,
            scope: this.grantedScope,
            ...(params.get("grant_type") === "authorization_code"
                ? { refresh_token: "refresh-1", id_token: `x.${claims}.y` }
                : {}),
        });
    }

    private calendarEndpoint(
        url: string,
        method: string,
        body: string | undefined,
        token: string | undefined,
    ): Response {
        const queued = this.failNextCalendarCalls.shift();
        if (queued === 429) {
            return Response.json({}, { status: 429, headers: { "retry-after": "0" } });
        }
        if (queued) return Response.json({ error: { errors: [{ reason: "x" }] } }, { status: queued });

        if (!token || !this.validAccessTokens.has(token)) {
            return Response.json({}, { status: 401 });
        }

        const path = decodeURIComponent(new URL(url).pathname).replace("/calendar/v3", "");
        const match = /^\/calendars(?:\/([^/]+))?(?:\/events(?:\/([^/]+))?)?$/.exec(path);
        if (!match) return Response.json({}, { status: 404 });
        const [, calendarId, eventId] = match;
        const isEventCall = path.includes("/events");

        if (!isEventCall) {
            if (method === "POST") {
                const id = `calendar-${this.calendars.size + 1}@group.calendar.google.com`;
                this.calendars.set(id, new Map());
                return Response.json({ id });
            }
            if (!this.calendars.has(calendarId!)) return Response.json({}, { status: 404 });
            if (method === "DELETE") {
                this.calendars.delete(calendarId!);
                return new Response(null, { status: 204 });
            }
            return Response.json({ id: calendarId });
        }

        if (this.failEventWritesWith) return Response.json({}, { status: this.failEventWritesWith });

        const events = this.calendars.get(calendarId!);
        if (!events) return Response.json({}, { status: 404 });

        if (method === "POST") {
            const event = JSON.parse(body ?? "{}") as StoredEvent;
            if (events.has(event.id)) return Response.json({}, { status: 409 });
            events.set(event.id, event);
            return Response.json(event);
        }
        if (method === "PUT") {
            if (!events.has(eventId!)) return Response.json({}, { status: 404 });
            events.set(eventId!, JSON.parse(body ?? "{}") as StoredEvent);
            return Response.json({});
        }
        if (method === "DELETE") {
            if (!events.delete(eventId!)) return Response.json({}, { status: 410 });
            return new Response(null, { status: 204 });
        }
        return Response.json({}, { status: 404 });
    }

    allEvents(): StoredEvent[] {
        return [...this.calendars.values()].flatMap((events) => [...events.values()]);
    }
}

describe("Calendar integration (Req 116)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let termId: Types.ObjectId;
    let google: FakeGoogle;
    let studentId: Types.ObjectId;
    let counter = 0;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        env.GOOGLE_CLIENT_ID = "test-client-id";
        env.GOOGLE_CLIENT_SECRET = "test-client-secret";
        env.CALENDAR_TOKEN_KEY = Buffer.alloc(32, 7).toString("base64");

        const term = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2026/2027",
            season: "Winter",
            isActive: true,
            // Thursday 1 Oct 2026, through a date after Egypt's DST ends.
            teachingStart: new Date("2026-10-01T00:00:00Z"),
            teachingEnd: new Date("2026-12-31T00:00:00Z"),
        });
        termId = term._id;
    });

    afterAll(async () => {
        vi.unstubAllGlobals();
        delete env.GOOGLE_CLIENT_ID;
        delete env.GOOGLE_CLIENT_SECRET;
        delete env.CALENDAR_TOKEN_KEY;
        await stopTestServer(replSet);
    });

    beforeEach(async () => {
        google = new FakeGoogle();
        vi.stubGlobal("fetch", google.handle);

        counter += 1;
        const student = await User.create({
            email: `cal${counter}@student.guc.edu.eg`,
            password: await hashSecret(PASSWORD),
            fullName: `Calendar Student ${counter}`,
            role: "Advising Student",
            student: {
                studentId: `66-${String(counter).padStart(5, "0")}`,
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Processed" },
            },
        });
        studentId = student._id;

        await StudentSchedule.create({
            studentId,
            termId,
            kind: "advising",
            status: "processed",
            blockingIssues: [],
            registeredCourses: [{ courseCode: "CSEN 501", courseName: "Databases", creditHours: 6 }],
            requiredSessions: [
                { courseCode: "CSEN 501", courseName: "Databases", sessionType: "lecture", slotCount: 1 },
                { courseCode: "CSEN 501", courseName: "Databases", sessionType: "lab", slotCount: 1 },
            ],
            meetings: MEETINGS,
            meetingsSourcedFromOfferings: true,
        });
    });

    afterEach(() => {
        vi.stubGlobal("fetch", NATIVE_FETCH);
    });

    async function login(email = `cal${counter}@student.guc.edu.eg`) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }

    /** Runs the whole OAuth round trip the way a browser would. */
    async function connect(agent: ReturnType<typeof request.agent>, code = "auth-code") {
        const started = await agent.post("/api/calendar/google/connect");
        expect(started.status).toBe(200);
        const url = new URL(started.body.authorizationUrl);
        const state = url.searchParams.get("state");
        const callback = await agent
            .get("/api/calendar/google/callback")
            .query({ state, code });
        expect(callback.status).toBe(302);
        return { url, callback };
    }

    async function loadConnection() {
        return CalendarConnection.findOne({ userId: studentId }).select(
            "+accessTokenEnc +refreshTokenEnc",
        );
    }

    describe("connecting", () => {
        it("uses the OAuth flow with the narrow scope, PKCE and state, and no password", async () => {
            const agent = await login();
            const { url, callback } = await connect(agent);

            expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
            expect(url.searchParams.get("scope")).toBe(`openid email ${CALENDAR_SCOPE}`);
            expect(url.searchParams.get("response_type")).toBe("code");
            expect(url.searchParams.get("access_type")).toBe("offline");
            expect(url.searchParams.get("code_challenge_method")).toBe("S256");
            expect(url.searchParams.get("code_challenge")).toBeTruthy();
            expect(url.searchParams.get("state")).toBeTruthy();
            expect(callback.headers.location).toContain(
                "/calendar-integration?calendarConnected=google",
            );

            const exchange = google.calls.find((call) => call.url.endsWith("/token"));
            const params = new URLSearchParams(exchange?.body);
            expect(params.get("code")).toBe("auth-code");
            expect(params.get("code_verifier")).toBeTruthy();

            const status = await agent.get("/api/calendar");
            const googleCard = status.body.providers.find(
                (provider: { id: string }) => provider.id === "google",
            );
            expect(googleCard.connection.accountEmail).toBe("student@gmail.com");

            expect(JSON.stringify(status.body)).not.toMatch(/password/i);
            const stored = (await loadConnection())!.toObject();
            expect(Object.keys(stored).join(",")).not.toMatch(/password/i);
        });

        it("stores tokens encrypted and never returns them", async () => {
            const agent = await login();
            await connect(agent);

            const connection = (await loadConnection())!;
            expect(connection.accessTokenEnc).not.toContain("access-1");
            expect(connection.refreshTokenEnc).not.toContain("refresh-1");
            expect(decryptToken(connection.refreshTokenEnc!)).toBe("refresh-1");

            // Excluded from ordinary queries as well as from every response.
            const plain = await CalendarConnection.findOne({ userId: studentId });
            expect(plain!.accessTokenEnc).toBeUndefined();

            const status = await agent.get("/api/calendar");
            const raw = JSON.stringify(status.body);
            expect(raw).not.toContain("access-1");
            expect(raw).not.toContain("refresh-1");
            expect(raw).not.toContain("Enc");
        });

        it("rejects a callback with the wrong state and a replayed one", async () => {
            const agent = await login();
            const started = await agent.post("/api/calendar/google/connect");
            const state = new URL(started.body.authorizationUrl).searchParams.get("state");

            const forged = await agent
                .get("/api/calendar/google/callback")
                .query({ state: "forged", code: "stolen" });
            expect(forged.headers.location).toContain("calendarError=state");

            // The failed attempt used up the stored state, so the real one fails too.
            const replay = await agent
                .get("/api/calendar/google/callback")
                .query({ state, code: "auth-code" });
            expect(replay.headers.location).toContain("calendarError=state");

            expect(await CalendarConnection.countDocuments({ userId: studentId })).toBe(0);
            expect(google.calls.some((call) => call.url.endsWith("/token"))).toBe(false);
        });

        it("reports when the student declines or unticks calendar access", async () => {
            const agent = await login();
            const started = await agent.post("/api/calendar/google/connect");
            const state = new URL(started.body.authorizationUrl).searchParams.get("state");
            const denied = await agent
                .get("/api/calendar/google/callback")
                .query({ state, error: "access_denied" });
            expect(denied.headers.location).toContain("calendarError=denied");

            google.grantedScope = "openid email";
            const { callback } = await connect(agent);
            expect(callback.headers.location).toContain("calendarError=scope");
            expect(await CalendarConnection.countDocuments({ userId: studentId })).toBe(0);
        });

        it("is for students only, and needs a signed-in session on callback", async () => {
            await User.create({
                email: "cal.advisor@guc.edu.eg",
                password: await hashSecret(PASSWORD),
                fullName: "Calendar Advisor",
                role: "Advisor",
            }).catch(() => undefined);
            const advisor = await login("cal.advisor@guc.edu.eg");
            expect((await advisor.get("/api/calendar")).status).toBe(403);
            expect((await advisor.post("/api/calendar/google/connect")).status).toBe(403);
            expect((await advisor.post("/api/calendar/google/sync")).status).toBe(403);

            expect((await request(app).get("/api/calendar")).status).toBe(401);
            const anonymous = await request(app)
                .get("/api/calendar/google/callback")
                .query({ state: "x", code: "y" });
            expect(anonymous.headers.location).toContain("calendarError=session");
        });

        it("shows the provider as unavailable when the server is not configured", async () => {
            const clientId = env.GOOGLE_CLIENT_ID;
            delete env.GOOGLE_CLIENT_ID;
            try {
                const agent = await login();
                const status = await agent.get("/api/calendar");
                expect(status.body.providers).toEqual([
                    expect.objectContaining({ id: "google", available: false }),
                ]);
                expect((await agent.post("/api/calendar/google/connect")).status).toBe(503);
            } finally {
                env.GOOGLE_CLIENT_ID = clientId!;
            }
        });
    });

    describe("syncing", () => {
        it("creates a recurring event per session with every required detail", async () => {
            const agent = await login();
            await connect(agent);

            const res = await agent.post("/api/calendar/google/sync");
            expect(res.status).toBe(200);
            expect(res.body.connection).toMatchObject({
                lastSyncStatus: "success",
                eventCount: 2,
                upToDate: true,
                syncing: false,
            });
            expect(res.body.connection.lastSyncedAt).toBeTruthy();

            expect(google.calendars.size).toBe(1);
            const events = google.allEvents();
            expect(events).toHaveLength(2);

            const lecture = events.find((event) => event.summary.includes("Lecture"))!;
            expect(lecture.summary).toBe("CSEN 501 Lecture - Databases");
            expect(lecture.location).toBe("H1");
            expect(lecture.description).toContain("Course: CSEN 501 - Databases");
            expect(lecture.description).toContain("Type: Lecture");
            expect(lecture.description).toContain("Sunday, 08:15 - 09:45");
            expect(lecture.description).toContain("Room: H1");
            expect(lecture.description).toContain("Instructor: Dr. Wael Fouad");

            // Instructor is left out when unknown, instead of printing a blank.
            const lab = events.find((event) => event.summary.includes("Lab"))!;
            expect(lab.description).not.toContain("Instructor");
        });

        it("covers the teaching period in the university timezone", async () => {
            const agent = await login();
            await connect(agent);
            await agent.post("/api/calendar/google/sync");

            const lecture = google.allEvents().find((event) => event.summary.includes("Lecture"))!;
            // Teaching starts Thursday 1 Oct, so the first Sunday is 4 Oct.
            expect(lecture.start).toEqual({
                dateTime: "2026-10-04T08:15:00",
                timeZone: "Africa/Cairo",
            });
            expect(lecture.end).toEqual({
                dateTime: "2026-10-04T09:45:00",
                timeZone: "Africa/Cairo",
            });
            // End of 31 Dec in Cairo (UTC+2 in winter) expressed in UTC.
            expect(lecture.recurrence).toEqual(["RRULE:FREQ=WEEKLY;UNTIL=20261231T215959Z"]);

            const lab = google.allEvents().find((event) => event.summary.includes("Lab"))!;
            expect(lab.start.dateTime).toBe("2026-10-06T10:00:00");
        });

        it("does not create duplicates or rewrite anything on a repeat sync", async () => {
            const agent = await login();
            await connect(agent);
            await agent.post("/api/calendar/google/sync");
            const before = google.allEvents();
            google.calls = [];

            const again = await agent.post("/api/calendar/google/sync");
            expect(again.status).toBe(200);

            expect(google.allEvents()).toEqual(before);
            expect(google.calendars.size).toBe(1);
            expect(google.calls.filter((call) => call.url.includes("/events"))).toHaveLength(0);
            expect(await CalendarEventLink.countDocuments({ userId: studentId })).toBe(2);
        });

        it("takes over an event left by a sync that died before recording it", async () => {
            const agent = await login();
            await connect(agent);
            await agent.post("/api/calendar/google/sync");

            // The events exist on Google, but our records of them are lost.
            await CalendarEventLink.deleteMany({ userId: studentId });

            const res = await agent.post("/api/calendar/google/sync");
            expect(res.status).toBe(200);
            expect(google.allEvents()).toHaveLength(2);
            expect(await CalendarEventLink.countDocuments({ userId: studentId })).toBe(2);
        });

        it("reflects edited, removed and added sessions, and flags them until synced", async () => {
            const agent = await login();
            await connect(agent);
            await agent.post("/api/calendar/google/sync");
            const originalIds = google.allEvents().map((event) => event.id);

            await StudentSchedule.updateOne(
                { studentId, termId },
                {
                    $set: {
                        meetings: [
                            { ...MEETINGS[0], location: "H9" }, // room changed
                            // lab removed; a tutorial added instead
                            {
                                ...MEETINGS[0],
                                sessionType: "tutorial",
                                day: "Wednesday",
                                location: "C7.201",
                            },
                        ],
                    },
                },
            );

            const stale = await agent.get("/api/calendar");
            expect(stale.body.providers[0].connection.upToDate).toBe(false);

            const res = await agent.post("/api/calendar/google/sync");
            expect(res.status).toBe(200);
            expect(res.body.connection.upToDate).toBe(true);

            const events = google.allEvents();
            expect(events.map((event) => event.summary).sort()).toEqual([
                "CSEN 501 Lecture - Databases",
                "CSEN 501 Tutorial - Databases",
            ]);
            const lecture = events.find((event) => event.summary.includes("Lecture"))!;
            expect(lecture.location).toBe("H9");
            // Edited in place, not deleted and recreated.
            expect(originalIds).toContain(lecture.id);
        });

        it("recreates the calendar and its events if the student deleted it", async () => {
            const agent = await login();
            await connect(agent);
            await agent.post("/api/calendar/google/sync");

            google.calendars.clear();

            const res = await agent.post("/api/calendar/google/sync");
            expect(res.status).toBe(200);
            expect(google.calendars.size).toBe(1);
            expect(google.allEvents()).toHaveLength(2);
        });

        it("syncs a normal student's timetable from their assigned standard schedule", async () => {
            const course = await Course.create({
                courseCode: `CALT ${counter}`,
                courseName: "Template Course",
                creditHours: 4,
                courseType: "core",
                faculty: "MET",
                recommendedSemester: 3,
                offeringSeason: "Winter",
                prerequisites: [],
            });
            const instructor = await User.create({
                email: `cal.instructor${counter}@guc.edu.eg`,
                password: await hashSecret(PASSWORD),
                fullName: "Dr. Template Lecturer",
                role: "Instructor",
            });
            const slotId = new mongoose.Types.ObjectId();
            const offering = await CourseOffering.create({
                course: course._id,
                term: termId,
                assignedInstructors: [instructor._id],
                eligibleGroups: [],
                isPublished: true,
                slots: [
                    {
                        id: slotId,
                        type: "Lecture",
                        groupNumber: "4",
                        day: "Monday",
                        startTime: "11:45",
                        endTime: "13:15",
                        room: "H7",
                        maxCapacity: 30,
                        assignedCount: 1,
                    },
                ],
            });
            const template = await StandardSchedule.create({
                term: termId,
                major: "CS",
                semester: 3,
                studyGroup: `T${counter}`,
                isPublished: true,
                allocatedSlots: [{ offeringId: offering._id, slotId }],
            });

            const normal = await User.create({
                email: `cal.normal${counter}@student.guc.edu.eg`,
                password: await hashSecret(PASSWORD),
                fullName: "Normal Calendar Student",
                role: "Normal Student",
                student: {
                    studentId: `68-${String(counter).padStart(5, "0")}`,
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    assignedScheduleId: template._id,
                    workflow: { status: "Schedule Assigned" },
                },
            });
            // The assign route stores the group; the meetings come from the template.
            await StudentSchedule.create({
                studentId: normal._id,
                termId,
                kind: "standard",
                status: "processed",
                studyGroup: template.studyGroup,
            });

            const agent = await login(normal.email);
            await connect(agent);
            const res = await agent.post("/api/calendar/google/sync");

            expect(res.status).toBe(200);
            const [event, ...others] = google.allEvents();
            expect(others).toEqual([]);
            expect(event).toMatchObject({
                summary: `${course.courseCode} Lecture - Template Course`,
                location: "H7",
                start: { dateTime: "2026-10-05T11:45:00", timeZone: "Africa/Cairo" },
            });
            expect(event!.description).toContain("Instructor: Dr. Template Lecturer");
        });

        it("syncs an older advising schedule from offerings, as My schedule shows it", async () => {
            const course = await Course.create({
                courseCode: `CALO ${counter}`,
                courseName: "Offering Course",
                creditHours: 4,
                courseType: "core",
                faculty: "MET",
                recommendedSemester: 5,
                offeringSeason: "Winter",
                prerequisites: [],
            });
            await CourseOffering.create({
                course: course._id,
                term: termId,
                assignedInstructors: [],
                eligibleGroups: [],
                isPublished: true,
                slots: [
                    {
                        id: new mongoose.Types.ObjectId(),
                        type: "Lecture",
                        groupNumber: "1",
                        day: "Wednesday",
                        startTime: "12:00",
                        endTime: "13:30",
                        room: "H3",
                        maxCapacity: 30,
                        assignedCount: 1,
                    },
                ],
            });
            await StudentSchedule.updateOne(
                { studentId, termId },
                {
                    $set: {
                        meetingsSourcedFromOfferings: false,
                        registeredCourses: [
                            {
                                courseCode: course.courseCode,
                                courseName: course.courseName,
                                creditHours: 4,
                            },
                        ],
                        requiredSessions: [],
                    },
                },
            );

            const agent = await login();
            await connect(agent);
            expect((await agent.post("/api/calendar/google/sync")).status).toBe(200);

            const [event, ...others] = google.allEvents();
            expect(others).toEqual([]);
            expect(event!.summary).toContain(course.courseCode);
            expect(event!.location).toBe("H3");
        });

        it("refuses a schedule that is not processed, without calling Google", async () => {
            const agent = await login();
            await connect(agent);
            await StudentSchedule.updateOne(
                { studentId, termId },
                { $set: { status: "ready_for_review" } },
            );
            google.calls = [];

            const res = await agent.post("/api/calendar/google/sync");
            expect(res.status).toBe(409);
            expect(res.body.error).toContain("processed");
            expect(google.calls).toHaveLength(0);

            const status = await agent.get("/api/calendar");
            expect(status.body.schedule.syncable).toBe(false);
        });

        it("refuses when nothing is connected, and when a sync is already running", async () => {
            const agent = await login();
            expect((await agent.post("/api/calendar/google/sync")).status).toBe(404);

            await connect(agent);
            await CalendarConnection.updateOne(
                { userId: studentId },
                { $set: { syncStartedAt: new Date() } },
            );
            expect((await agent.post("/api/calendar/google/sync")).status).toBe(409);
            expect((await agent.delete("/api/calendar/google/connection")).status).toBe(409);

            // A sync that crashed long ago no longer holds the lock.
            await CalendarConnection.updateOne(
                { userId: studentId },
                { $set: { syncStartedAt: new Date(Date.now() - 60 * 60_000) } },
            );
            expect((await agent.post("/api/calendar/google/sync")).status).toBe(200);
        });
    });

    describe("provider failures", () => {
        it("refreshes an expired access token and carries on", async () => {
            const agent = await login();
            await connect(agent);

            // Google stops accepting the current token before its stated expiry.
            google.validAccessTokens.clear();

            const res = await agent.post("/api/calendar/google/sync");
            expect(res.status).toBe(200);
            expect(google.allEvents()).toHaveLength(2);

            const connection = (await loadConnection())!;
            expect(decryptToken(connection.accessTokenEnc!)).toBe("access-2");
            expect(decryptToken(connection.refreshTokenEnc!)).toBe("refresh-1");
        });

        it("refreshes ahead of time when the stored token is about to expire", async () => {
            const agent = await login();
            await connect(agent);
            await CalendarConnection.updateOne(
                { userId: studentId },
                { $set: { accessTokenExpiresAt: new Date(Date.now() + 1000) } },
            );

            expect((await agent.post("/api/calendar/google/sync")).status).toBe(200);
            const refreshes = google.calls.filter((call) =>
                call.body?.includes("grant_type=refresh_token"),
            );
            expect(refreshes).toHaveLength(1);
        });

        it("asks to reconnect and deletes the tokens when access was revoked", async () => {
            const agent = await login();
            await connect(agent);

            google.validAccessTokens.clear();
            google.refreshRejected = true;

            const res = await agent.post("/api/calendar/google/sync");
            expect(res.status).toBe(502);
            expect(res.body.error).toContain("reconnect");

            const connection = (await loadConnection())!;
            expect(connection.needsReconnect).toBe(true);
            expect(connection.lastSyncStatus).toBe("failed");
            expect(connection.accessTokenEnc).toBeNull();
            expect(connection.refreshTokenEnc).toBeNull();
            expect(connection.syncStartedAt).toBeNull();

            const blocked = await agent.post("/api/calendar/google/sync");
            expect(blocked.status).toBe(409);
        });

        it("keeps the calendar and events when reconnecting after a revocation", async () => {
            const agent = await login();
            await connect(agent);
            await agent.post("/api/calendar/google/sync");

            await CalendarConnection.updateOne(
                { userId: studentId },
                { $set: { needsReconnect: true, accessTokenEnc: null, refreshTokenEnc: null } },
            );

            google.calls = [];
            await connect(agent, "second-code");
            const res = await agent.post("/api/calendar/google/sync");

            expect(res.status).toBe(200);
            expect(google.calendars.size).toBe(1);
            expect(google.allEvents()).toHaveLength(2);
            expect(google.calls.filter((call) => call.url.endsWith("/calendars"))).toHaveLength(0);
        });

        it("retries when rate limited, then reports it without losing progress", async () => {
            const agent = await login();
            await connect(agent);

            google.failNextCalendarCalls = [429, 429];
            expect((await agent.post("/api/calendar/google/sync")).status).toBe(200);
            expect(google.allEvents()).toHaveLength(2);

            await StudentSchedule.updateOne(
                { studentId, termId },
                { $set: { meetings: [{ ...MEETINGS[0], location: "H5" }] } },
            );
            await agent.get("/api/calendar");
            google.failNextCalendarCalls = [429, 429, 429];

            const limited = await agent.post("/api/calendar/google/sync");
            expect(limited.status).toBe(502);
            expect(limited.body.error).toContain("limiting");

            const connection = (await loadConnection())!;
            expect(connection.lastSyncStatus).toBe("failed");
            expect(connection.needsReconnect).toBe(false);
            expect(connection.syncStartedAt).toBeNull();
        });

        it("records a failure and resumes without duplicates on the next sync", async () => {
            const agent = await login();
            await connect(agent);

            google.failEventWritesWith = 400;
            const failed = await agent.post("/api/calendar/google/sync");
            expect(failed.status).toBe(502);

            const status = await agent.get("/api/calendar");
            expect(status.body.providers[0].connection).toMatchObject({
                lastSyncStatus: "failed",
                upToDate: false,
                needsReconnect: false,
            });
            expect(status.body.providers[0].connection.lastSyncedAt).toBeNull();

            google.failEventWritesWith = null;
            expect((await agent.post("/api/calendar/google/sync")).status).toBe(200);
            expect(google.allEvents()).toHaveLength(2);
        });
    });

    describe("disconnecting", () => {
        it("removes the calendar, revokes the token and deletes every record", async () => {
            const agent = await login();
            await connect(agent);
            await agent.post("/api/calendar/google/sync");

            const res = await agent.delete("/api/calendar/google/connection");
            expect(res.status).toBe(200);
            expect(res.body).toEqual({ calendarRemoved: true, tokenRevoked: true });

            expect(google.calendars.size).toBe(0);
            expect(google.revoked).toEqual(["refresh-1"]);
            expect(await CalendarConnection.countDocuments({ userId: studentId })).toBe(0);
            expect(await CalendarEventLink.countDocuments({ userId: studentId })).toBe(0);

            const status = await agent.get("/api/calendar");
            expect(status.body.providers[0].connection).toBeNull();
            expect((await agent.delete("/api/calendar/google/connection")).status).toBe(404);
        });

        it("still removes our records when Google can no longer be reached", async () => {
            const agent = await login();
            await connect(agent);
            await agent.post("/api/calendar/google/sync");

            vi.stubGlobal("fetch", () => Promise.reject(new Error("network down")));

            const res = await agent.delete("/api/calendar/google/connection");
            expect(res.status).toBe(200);
            expect(res.body).toEqual({ calendarRemoved: false, tokenRevoked: false });
            expect(await CalendarConnection.countDocuments({ userId: studentId })).toBe(0);
            expect(await CalendarEventLink.countDocuments({ userId: studentId })).toBe(0);
        });

        it("cannot touch another student's connection", async () => {
            const agent = await login();
            await connect(agent);
            const ownerId = studentId;

            const other = await User.create({
                email: "cal.other@student.guc.edu.eg",
                password: await hashSecret(PASSWORD),
                fullName: "Other Student",
                role: "Normal Student",
                student: {
                    studentId: `69-${String(counter).padStart(5, "0")}`,
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    workflow: { status: "Schedule Assigned" },
                },
            });

            const otherAgent = await login(other.email);
            expect((await otherAgent.delete("/api/calendar/google/connection")).status).toBe(404);
            expect(await CalendarConnection.countDocuments({ userId: ownerId })).toBe(1);

            await User.deleteOne({ _id: other._id });
        });
    });
});
