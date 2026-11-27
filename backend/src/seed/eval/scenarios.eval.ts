import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../../app.js";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { Course } from "../../modules/courses/Course.js";
import { CourseOffering } from "../../modules/offerings/CourseOffering.js";
import { User } from "../../modules/users/User.js";
import { StandardSchedule } from "../../modules/scheduleTemplates/ScheduleTemplate.js";
import { StudentSchedule } from "../../modules/schedules/StudentSchedule.js";
import { GraduationPlan } from "../../modules/graduationPlans/GraduationPlan.js";
import { StudentInstallment } from "../../modules/payments/PaymentRecord.js";
import { AdvisingSchedule } from "../../modules/advising_schedule/AdvisingSchedule.js";
import { DUMMY_BACHELOR_PROJECT } from "../../modules/advising_schedule/bachelorRules.js";
import { EVAL_PASSWORD } from "./users.eval.js";

/**
 * Example data for every request type, created through the REAL API (the same Express app,
 * called in-process with supertest), so documents, notifications, history rows and payment
 * records are exactly what the app makes. A step the API refuses prints
 * "SKIPPED <step>: <status> <error>" and the rest continue.
 *
 *   Templates + swaps (Req 28-39), advising schedules (Req 62-82), mandatory-course removals
 *   (Req 64-69), slot changes (Req 40-48), history (Req 81/82), extra hours (Req 83-102),
 *   graduation plans and exit exams (Req 103-115).
 */

const DAY = 24 * 60 * 60 * 1000;
type Agent = ReturnType<typeof request.agent>;
interface Res {
    status: number;
    body: unknown;
}
interface Session {
    day: string;
    startTime: string;
    endTime: string;
}
interface Slot extends Session {
    id: mongoose.Types.ObjectId;
    type: string;
}
interface Meeting extends Session {
    courseCode: string;
    sessionType: string;
}
interface Alternative {
    slotId: string;
    available: boolean;
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const overlaps = (a: Session, b: Session) =>
    a.day === b.day && minutes(a.startTime) < minutes(b.endTime) && minutes(b.startTime) < minutes(a.endTime);
const field = (body: unknown, ...path: string[]): unknown =>
    path.reduce<unknown>((value, key) => (value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined), body);

/** The id of whatever a create call returned ({ request: {...} }, a presented object or a document). */
function idOf(body: unknown): string | null {
    const value = field(body, "request", "id") ?? field(body, "request", "_id") ?? field(body, "id") ?? field(body, "_id");
    return value ? String(value) : null;
}

/** Gives every nested `id` (and the document) a fresh ObjectId and empties every seat count. */
function freshIds(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(freshIds);
    if (value && typeof value === "object" && !(value instanceof mongoose.Types.ObjectId) && !(value instanceof Date)) {
        const out: Record<string, unknown> = {};
        for (const [key, inner] of Object.entries(value)) {
            out[key] =
                key === "id" || key === "_id"
                    ? new mongoose.Types.ObjectId()
                    : key === "assignedCount"
                      ? 0
                      : freshIds(inner);
        }
        return out;
    }
    return value;
}

export async function seedEvalScenarios(): Promise<void> {
    const app = createApp(mongoose.connection);
    const agents = new Map<string, Agent>();
    const skipped: string[] = [];
    const as = async (email: string): Promise<Agent> => {
        const cached = agents.get(email);
        if (cached) return cached;
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: EVAL_PASSWORD });
        if (res.status !== 200) throw new Error(`Login failed for ${email}: ${res.status}`);
        agents.set(email, agent);
        return agent;
    };
    /** Runs one API call; logs and returns null when the API refuses it. */
    const step = async (name: string, call: PromiseLike<Res>): Promise<unknown> => {
        const res = await call;
        if (res.status >= 200 && res.status < 300) {
            console.log(`  ok   ${name}`);
            return res.body ?? {};
        }
        const why = String(field(res.body, "error") ?? field(res.body, "message") ?? JSON.stringify(res.body).slice(0, 200));
        console.log(`  SKIPPED ${name}: ${res.status} ${why}`);
        skipped.push(name);
        return null;
    };

    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term?.academicYear) throw new Error("seedEvalScenarios runs after the base data");
    const termId = String(term._id);
    const [startYear = 0, endYear = 0] = term.academicYear.split("/").map(Number);
    const code = async (courseCode: string) => {
        const course = await Course.findOne({ courseCode });
        if (!course) throw new Error(`Missing course ${courseCode}`);
        return String(course._id);
    };
    const coordinator = await as("coordinator@guc.edu.eg");

    // ── Term data ──────────────────────────────────────────────────────────────
    console.log("\nScenarios: term data");
    const now = Date.now();
    await AcademicTerm.updateOne(
        { _id: term._id },
        {
            $set: {
                termStart: new Date(now - 60 * DAY),
                teachingStart: new Date(now - 55 * DAY),
                teachingEnd: new Date(now + 50 * DAY),
                termEnd: new Date(now + 60 * DAY),
                advisingDeadline: new Date(now + 21 * DAY),
                swapDeadline: new Date(now + 21 * DAY),
            },
        },
    );
    console.log("  ok   active term dates (advising and swap deadlines in 21 days)");
    await User.updateMany(
        { "student.workflow.pendingRequestTypes.0": { $exists: true } },
        { $set: { "student.workflow.pendingRequestTypes": [] } },
    );

    // Req 24: a previous Winter term with offerings to copy from.
    const previous = await AcademicTerm.findOne({ season: "Winter", academicYear: `${startYear - 1}/${endYear - 1}` });
    if (previous && !(await CourseOffering.exists({ term: previous._id }))) {
        const current = await CourseOffering.find({ term: term._id }).lean();
        const copies = current.map((offering) => {
            const copy = freshIds(offering) as Record<string, unknown>;
            return { ...copy, course: offering.course, term: previous._id, isPublished: true };
        });
        await CourseOffering.collection.insertMany(copies as never[]);
        console.log(`  ok   ${copies.length} offerings copied into the previous Winter term`);
    }

    // Next installment for every active advising student (finance data; no API creates it),
    // so "add to my next installment" (Req 90/92) can be chosen.
    for (const student of await User.find({ role: "Advising Student", isActive: true }).select("_id")) {
        await StudentInstallment.updateOne(
            { student: student._id, label: `Spring ${endYear} installment` },
            { $setOnInsert: { dueAt: new Date(now + 45 * DAY), status: "Unpaid" } },
            { upsert: true },
        );
    }
    console.log("  ok   next installment for every active advising student");

    // ── Templates (Req 28/29) ─────────────────────────────────────────────────
    // One CS semester-3 template per study group (1-6). Group n takes the lectures plus
    // tutorial n of every semester-3 course; offerings.eval.ts timed tutorial n of all
    // courses so they never overlap. Every group has the same 7 courses, which a swap needs.
    console.log("\nScenarios: CS semester-3 templates (groups 1-6)");
    const sem3 = (await CourseOffering.find({ term: term._id, isPublished: true }).lean()).filter((o) =>
        o.eligibleGroups.some(([m, s]) => m === "MET" && s === 3),
    );
    for (let n = 1; n <= 6; n++) {
        const allocatedSlots = sem3.flatMap((o) => {
            const group = o.groups[0];
            if (!group) return [];
            const tutorial = group.tutorials.find((t) => t.tutorialNumber === n);
            return [...group.lectureSlots, ...(tutorial ? [...tutorial.tutorialSlots, ...tutorial.labSlots] : [])].map(
                (s) => ({ offeringId: String(o._id), slotId: String(s.id) }),
            );
        });
        const created = await step(
            `template group ${n}: ${sem3.length} semester-3 courses`,
            coordinator.post("/api/schedule-templates").send({ term: termId, major: "CS", semester: 3, studyGroup: String(n), allocatedSlots }),
        );
        const id = idOf(created) ?? (field(created, "template", "_id") ? String(field(created, "template", "_id")) : null);
        if (id)
            await step(`template group ${n} published`, coordinator.patch(`/api/schedule-templates/${id}/publish`).send({ isPublished: true }));
    }

    // ── Normal students and swaps (Req 30, 34-39) ─────────────────────────────
    console.log("\nScenarios: normal students and swaps");
    const groupOf: Record<string, string> = {
        normal1: "1", normal2: "2", normal3: "2", normal4: "3", normal5: "3", normal6: "6", normal7: "4",
    };
    for (const [user, group] of Object.entries(groupOf)) {
        const student = await User.findOne({ email: `${user}@student.guc.edu.eg` });
        const template = await StandardSchedule.findOne({ term: term._id, major: "CS", semester: 3, studyGroup: group });
        if (!student?.student || !template) {
            console.log(`  SKIPPED assign ${user}: missing student or template`);
            continue;
        }
        await step(
            `assign ${user} to group ${group}`,
            coordinator.patch("/api/schedule-templates/assign").send({ studentId: student.student.studentId, scheduleId: String(template._id) }),
        );
    }
    const swap = async (user: string, desired: string) =>
        idOf(await step(`${user} opens swap asking for group ${desired}`,
            (await as(`${user}@student.guc.edu.eg`)).post("/api/swaps/whole-schedule/requests").send({ desiredGroups: [desired] })));
    await swap("normal2", "3"); // left open: normal4 can complete it live
    const withdrawId = await swap("normal3", "6");
    if (withdrawId)
        await step("normal3 withdraws it", (await as("normal3@student.guc.edu.eg")).post(`/api/swaps/whole-schedule/requests/${withdrawId}/withdraw`));
    const doneId = await swap("normal5", "6");
    if (doneId)
        await step("normal6 completes it", (await as("normal6@student.guc.edu.eg")).post(`/api/swaps/whole-schedule/requests/${doneId}/complete`));

    // ── Advising (Req 62-82) ──────────────────────────────────────────────────
    // advising6 (semester 2: no credit allowance), advising8 (no advisor), advising9/10
    // (inactive) and advising11-17 (bachelor cases) are left without a draft.
    console.log("\nScenarios: advising clean slate");
    {
        const db = mongoose.connection.db;
        if (!db) throw new Error("No database connection");
        const ids = (await User.find({ role: "Advising Student" }).select("_id")).map((u) => u._id);
        // Base-data drafts are replaced by the cases below, built through the API; "current"
        // records would mark this term's courses as already taken.
        await AdvisingSchedule.deleteMany({ termId: term._id, studentId: { $in: ids } });
        await StudentSchedule.deleteMany({ termId: term._id, studentId: { $in: ids } });
        for (const c of ["slotchangerequests", "mandatorycourseremovalrequests", "extrahoursrequests", "advisingschedulehistories"])
            await db.collection(c).deleteMany({});
        await db.collection("academicrecords").deleteMany({ term: term._id, status: "current", student: { $in: ids } });
        await User.updateMany(
            { _id: { $in: ids } },
            {
                $set: { "student.workflow.status": "Not Started", "student.workflow.updatedAt": new Date() },
                $unset: { "student.workflow.termId": "" },
            },
        );
        console.log("  ok   advising drafts, timetables, requests and current records removed");
    }

    const advisor1 = await as("advisor1@guc.edu.eg");
    const studentOf = async (name: string) => {
        const user = await User.findOne({ email: `${name}@student.guc.edu.eg` });
        if (!user?.student) throw new Error(`Missing student ${name}`);
        return { user, sid: user.student.studentId };
    };
    const draftOf = (studentId: mongoose.Types.ObjectId) => AdvisingSchedule.findOne({ studentId, termId: term._id }).lean();
    const hoursOf = async (studentId: mongoose.Types.ObjectId) => {
        const d = await draftOf(studentId);
        return [...(d?.mandatoryCourses ?? []), ...(d?.additionalCourses ?? [])].reduce((s, c) => s + c.creditHours, 0);
    };
    const openDraft = (adv: Agent, sid: string) => step(`${sid} draft created`, adv.post(`/api/advising-schedules/${sid}`).send({ termId }));
    const mandatoryOf = async (adv: Agent, sid: string): Promise<{ courseCode: string }[]> => {
        const r = await adv.get(`/api/advisors/advising-students/${sid}/mandatory-courses`).query({ termId });
        const list = field(r.body, "courses") ?? r.body;
        return Array.isArray(list) ? (list as { courseCode: string }[]) : [];
    };
    const addMandatory = async (adv: Agent, sid: string, c: string) =>
        step(`${sid} mandatory ${c}`, adv.post(`/api/advising-schedules/${sid}/mandatory-courses`).send({ termId, courseId: await code(c) }));
    const addCourse = async (adv: Agent, sid: string, c: string) =>
        step(`${sid} add ${c}`, adv.post(`/api/advising-schedules/${sid}/additional-courses`).send({ termId, courseId: await code(c) }));
    // Per course: the lectures plus the first tutorial whose sessions clash with nothing chosen.
    const assignSlots = async (adv: Agent, sid: string, studentId: mongoose.Types.ObjectId) => {
        const d = await draftOf(studentId);
        if (!d) return;
        const chosen: Slot[] = [];
        for (const entry of [...d.mandatoryCourses, ...d.additionalCourses]) {
            const o = await CourseOffering.findOne({ course: entry.course, term: term._id }).lean();
            const g = o?.groups[0];
            if (!o || !g) {
                console.log(`  SKIPPED ${sid} slots ${entry.courseCode}: no offering`);
                continue;
            }
            const packages: Slot[][] = g.tutorials.length
                ? g.tutorials.map((t) => [...g.lectureSlots, ...t.tutorialSlots, ...t.labSlots])
                : [g.lectureSlots];
            const pick = packages.find((p) => !p.some((s) => chosen.some((c) => overlaps(s, c))));
            if (!pick) {
                console.log(`  SKIPPED ${sid} slots ${entry.courseCode}: no clash-free sessions`);
                continue;
            }
            for (const s of pick)
                await step(
                    `${sid} slot ${entry.courseCode} ${s.type} ${s.day} ${s.startTime}`,
                    adv.post(`/api/advising-schedules/${sid}/slots`).send({ termId, courseId: String(entry.course), offeringId: String(o._id), slotId: String(s.id) }),
                );
            chosen.push(...pick);
        }
    };
    const release = (adv: Agent, sid: string) =>
        step(`${sid} ready for review`, adv.patch(`/api/advising-schedules/${sid}/ready-for-review`).send({ termId }));
    const processIt = (adv: Agent, sid: string) =>
        step(`${sid} processed`, adv.patch(`/api/advising-schedules/${sid}/process`).send({ termId }));
    const requestRemoval = async (adv: Agent, sid: string, c: string) =>
        idOf(await step(`${sid} ${c} removal requested`, adv.post(`/api/advisors/advising-students/${sid}/mandatory-course-removal-requests`)
            .send({ courseId: await code(c), reason: "FIRST_MAKEUP_ELIGIBILITY", explanation: "The student is eligible for the first makeup exam in this course." })));

    // A. advising2 (DMET 6, 30 h): mandatory only (3 failed courses) -> processed.
    console.log("\nScenarios: mandatory only (advising2)");
    {
        const adv = await as("advisor2@guc.edu.eg");
        const { user, sid } = await studentOf("advising2");
        await openDraft(adv, sid);
        for (const c of await mandatoryOf(adv, sid)) await addMandatory(adv, sid, c.courseCode);
        await assignSlots(adv, sid, user._id);
        if (await release(adv, sid)) await processIt(adv, sid);
    }

    // B. advising1 (CS 5, 30 h): additional only, 28 h -> ready for review + every slot-change
    // status. One request stays pending, so "Process" is refused until it is answered.
    console.log("\nScenarios: additional only + slot changes (advising1)");
    {
        const { user, sid } = await studentOf("advising1");
        const me = await as("advising1@student.guc.edu.eg");
        await openDraft(advisor1, sid);
        for (const c of ["CSEN 501", "CSEN 502", "CSEN 503", "MATH 501", "CSEN 605", "DMET 501"]) await addCourse(advisor1, sid, c);
        await assignSlots(advisor1, sid, user._id);
        if (await release(advisor1, sid)) {
            const view = await me.get("/api/schedules/me").query({ termId });
            const meetings = (field(view.body, "meetings") ?? []) as Meeting[];
            const tutorials = meetings.filter((m) => m.sessionType === "tutorial");
            const ask = async (m: Meeting, note: string) =>
                idOf(await step(`slot change asked: ${m.courseCode} ${m.sessionType} (${note})`,
                    me.post("/api/slot-changes").send({ courseCode: m.courseCode, sessionType: m.sessionType, day: m.day, startTime: m.startTime, note })));
            const [first, second] = tutorials;
            if (first && second && tutorials.length >= 3) {
                const w = await ask(first, "I work on this day, could I move?");
                if (w) await step("withdrawn by the student", me.patch(`/api/slot-changes/${w}/withdraw`));
                const r = await ask(first, "Clashes with my German course.");
                if (r)
                    await step("rejected by the advisor", advisor1.patch(`/api/slot-changes/${r}/reject`).send({ message: "No other group has free seats at a suitable time." }));
                // Approved: the first remaining tutorial with a free, clash-free alternative
                // (the backend's own `available` flag); a request without one is withdrawn again.
                let approvedMeeting: Meeting | undefined;
                for (const m of tutorials.slice(2)) {
                    const a = await ask(m, "Transport issue in the early morning.");
                    if (!a) continue;
                    const alts = await advisor1.get(`/api/slot-changes/${a}/alternatives`);
                    const pick = ((field(alts.body, "alternatives") ?? []) as Alternative[]).find((x) => x.available);
                    if (pick && (await step("approved by the advisor", advisor1.patch(`/api/slot-changes/${a}/approve`)
                        .send({ replacementSlotId: String(pick.slotId), message: "Moved to the other tutorial." })))) {
                        approvedMeeting = m;
                        break;
                    }
                    await me.patch(`/api/slot-changes/${a}/withdraw`);
                }
                if (!approvedMeeting) console.log("  SKIPPED approve: no tutorial has an available alternative");

                // Pending: a tutorial with at least one free, clash-free alternative, so the
                // advisor can really approve it. Asked last, after the approval moved a slot.
                let pending = false;
                for (const m of tutorials.slice(1)) {
                    if (m === approvedMeeting) continue;
                    const p = await ask(m, "Could I move to the afternoon tutorial?");
                    if (!p) continue;
                    const alts = await advisor1.get(`/api/slot-changes/${p}/alternatives`);
                    if (((field(alts.body, "alternatives") ?? []) as Alternative[]).some((x) => x.available)) {
                        pending = true;
                        break;
                    }
                    await me.patch(`/api/slot-changes/${p}/withdraw`);
                }
                if (!pending) console.log("  SKIPPED pending: no tutorial has an available alternative");
            } else console.log(`  SKIPPED slot changes: only ${tutorials.length} tutorials`);
        }
    }

    // C. advising3 (CS 5, probation, 23 h): 20 h; a 5th course is refused; removals
    // approved/rejected -> processed.
    console.log("\nScenarios: probation allowance + removals (advising3)");
    {
        const { user, sid } = await studentOf("advising3");
        await openDraft(advisor1, sid);
        for (const c of ["CSEN 501", "CSEN 502", "CSEN 503", "MATH 501"]) await addCourse(advisor1, sid, c);
        const over = await advisor1.post(`/api/advising-schedules/${sid}/additional-courses`).send({ termId, courseId: await code("CSEN 605") });
        console.log(`  ok   CSEN 605 refused as expected (24 h > 23 h): ${over.status} ${String(field(over.body, "error") ?? "")}`);
        const approved = await requestRemoval(advisor1, sid, "MATH 401");
        if (approved) await step("approved", coordinator.patch(`/api/removal-requests/${approved}/approve`).send({ message: "Makeup eligibility confirmed." }));
        const rejected = await requestRemoval(advisor1, sid, "ELCT 401");
        if (rejected) await step("rejected", coordinator.patch(`/api/removal-requests/${rejected}/reject`).send({ message: "Not eligible for a makeup in this course." }));
        await assignSlots(advisor1, sid, user._id);
        if (await release(advisor1, sid)) await processIt(advisor1, sid);
    }

    // D. advising4 (DMET 7, probation, 21 h): mandatory CSEN 605 + additional up to 20 h; the
    // DMET 603 removal is left pending, so the draft stays open (no slots: test them live).
    console.log("\nScenarios: mandatory + additional, pending removal (advising4)");
    {
        const adv = await as("advisor3@guc.edu.eg");
        const { user, sid } = await studentOf("advising4");
        await openDraft(adv, sid);
        for (const c of await mandatoryOf(adv, sid)) await addMandatory(adv, sid, c.courseCode);
        for (const c of ["CSEN 701", "DMET 702", "DMET 704"]) await addCourse(adv, sid, c);
        await requestRemoval(adv, sid, "DMET 603");
        console.log(`  ok   advising4 at ${await hoursOf(user._id)} h of 21`);
    }

    // E. advising7 (CS 4, probation, 26 h): PHYSt 301 removed by an approved request, MATH 301
    // kept -> ready for review (waiting for the student).
    console.log("\nScenarios: approved removal (advising7)");
    {
        const adv = await as("advisor2@guc.edu.eg");
        const { user, sid } = await studentOf("advising7");
        await openDraft(adv, sid);
        const removal = await requestRemoval(adv, sid, "PHYSt 301");
        if (removal) await step("approved", coordinator.patch(`/api/removal-requests/${removal}/approve`).send({ message: "Makeup eligibility confirmed." }));
        for (const c of await mandatoryOf(adv, sid)) await addMandatory(adv, sid, c.courseCode);
        await assignSlots(adv, sid, user._id);
        await release(adv, sid);
    }

    // F. advising5 (CS 9, 24 h): mandatory CSEN 703 + 5 courses -> processed -> reopened by the
    // coordinator (history), left as a draft for the live extra-hours test (max 34).
    console.log("\nScenarios: history + live extra-hours draft (advising5)");
    const advisor4 = await as("advisor4@guc.edu.eg");
    {
        const { user, sid } = await studentOf("advising5");
        await openDraft(advisor4, sid);
        for (const c of await mandatoryOf(advisor4, sid)) await addMandatory(advisor4, sid, c.courseCode);
        for (const c of ["CSEN 901", "CSEN 903", "ELEC 9-I", "ELEC 9-II", "CSEN 911"]) await addCourse(advisor4, sid, c);
        await assignSlots(advisor4, sid, user._id);
        if ((await release(advisor4, sid)) && (await processIt(advisor4, sid)))
            await step("advising5 reopened by the coordinator", coordinator.patch(`/api/advising-schedules/${sid}/reopen`)
                .send({ termId, reason: "Student asked to add an elective before the deadline." }));
    }

    // G. advising18 (CS 9, graduating within a year, max 34): extra hours in every status.
    console.log("\nScenarios: extra hours (advising18)");
    {
        const { sid } = await studentOf("advising18");
        const student18 = await as("advising18@student.guc.edu.eg");
        await openDraft(advisor4, sid);
        for (const c of ["CSEN 901", "CSEN 903", "ELEC 9-I", "ELEC 9-II", "CSEN 911", "CSEN 912"]) await addCourse(advisor4, sid, c);
        const submit = async (label: string) => {
            const options = await step(`${label}: options`, advisor4.get(`/api/extra-hours/options/${sid}`).query({ termId }));
            const course = ((field(options, "courses") ?? []) as { _id: string; courseCode: string }[])[0];
            if (!course) {
                console.log(`  SKIPPED ${label}: no extra-hours course offered (${JSON.stringify(options).slice(0, 160)})`);
                return null;
            }
            return idOf(await step(`${label}: submitted ${course.courseCode} (max ${String(field(options, "maximum"))})`,
                advisor4.post("/api/extra-hours").send({ studentId: sid, termId, courses: [{ courseId: course._id }] })));
        };
        const decide = (id: string, decision: "Approved" | "Rejected", responseNote: string) =>
            step(`${decision.toLowerCase()} by the coordinator`, coordinator.patch(`/api/extra-hours/${id}/decision`).send({ decision, responseNote }));
        const e1 = await submit("request 1");
        if (e1) await decide(e1, "Rejected", "The student should finish the core courses first.");
        const e2 = await submit("request 2");
        if (e2) await step("withdrawn by the advisor", advisor4.post(`/api/extra-hours/${e2}/withdraw`));
        const e3 = await submit("request 3");
        if (e3 && (await decide(e3, "Approved", "Approved: graduating within a year."))) {
            await step("paid from the wallet", student18.post(`/api/payments/${e3}/settle`).send({ method: "Wallet" }));
            await step("refunded by the coordinator", coordinator.post(`/api/extra-hours/${e3}/reversal`)
                .send({ reason: "Student dropped the course", confirm: true }));
        }
        const e4 = await submit("request 4");
        if (e4 && (await decide(e4, "Approved", "Approved within the 34-hour maximum.")))
            await step("deferred to the next installment", student18.post(`/api/payments/${e4}/settle`).send({ method: "Deferred", confirm: true }));
    }

    // H. advising19 (CS 7, all of semesters 1-6 passed): bachelor happy case. The dummy
    // project (0 h, Req 60) is put on the draft through the API; the accompanying courses
    // (at most 2 core + 2 humanities, through extra hours) are left for the live test.
    console.log("\nScenarios: bachelor happy case (advising19)");
    {
        const adv = await as("advisor3@guc.edu.eg");
        const { sid } = await studentOf("advising19");
        await openDraft(adv, sid);
        await step(`${sid} dummy bachelor project added`, adv.post(`/api/advising-schedules/${sid}/bachelor-project`)
            .send({ termId, courseId: String(DUMMY_BACHELOR_PROJECT.course), season: term.season }));
    }

    // ── Graduation plans and exit exams (Req 103-115) ─────────────────────────
    console.log("\nScenarios: graduation plans and exit exams");
    const placementsFor = async (agent: Agent, studentId: string) => {
        const preview = await step(`${studentId} preview`, agent.post(`/api/graduation-plans/students/${studentId}/preview`).send({}));
        if (!preview) return null;
        const terms = (field(preview, "plan", "terms") ?? []) as { key: string; courses: { courseCode: string; fixed?: boolean }[] }[];
        return terms.flatMap((t) => t.courses.filter((c) => !c.fixed).map((c) => ({ courseCode: c.courseCode, termKey: t.key })));
    };
    const planId = async (studentId: string) => {
        const student = await User.findOne({ "student.studentId": studentId });
        return String((await GraduationPlan.findOne({ studentId: student?._id }))?._id ?? "");
    };
    const submitPlan = async (agent: Agent, studentId: string) => {
        const placements = await placementsFor(agent, studentId);
        if (!placements) return null;
        await step(`${studentId} draft saved`, agent.put(`/api/graduation-plans/students/${studentId}`).send({ placements }));
        const ok = await step(`${studentId} submitted`, agent.post(`/api/graduation-plans/students/${studentId}/submit`).send({ placements }));
        return ok ? planId(studentId) : null;
    };
    const exitExam = (studentId: string, justification: string) =>
        step(`${studentId} exit exam requested`, advisor1.post(`/api/exit-exam-requests/students/${studentId}`).send({ justification }));

    const p11 = await submitPlan(advisor1, "61-09311"); // advising11: accepted (Req 114)
    if (p11)
        await step("advising11 plan accepted", coordinator.post(`/api/graduation-plans/submitted/${p11}/accept`)
            .send({ note: "Plan confirmed. The student can graduate within a year." }));
    // advising12: CSEN 701 is only offered in Winter and the graduation Summer leaves it out,
    // so it fits no plan term (Req 108). Exit exam approved, then the plan can be submitted.
    const x12 = idOf(await exitExam("61-09312", "CSEN 701 is only offered in Winter, and no remaining term can hold it."));
    if (x12) {
        await step("advising12 exit exam approved", coordinator.post(`/api/exit-exam-requests/${x12}/decision`)
            .send({ decision: "approved", responseNote: "Approved: the student sits the exit exam for CSEN 701." }));
        await submitPlan(advisor1, "61-09312"); // left submitted
    }
    const p13 = await submitPlan(advisor1, "61-09313"); // advising13: rejected
    if (p13)
        await step("advising13 plan rejected", coordinator.post(`/api/graduation-plans/submitted/${p13}/reject`)
            .send({ note: "DMET 703 must be placed before the Summer term." }));
    const advisor2 = await as("advisor2@guc.edu.eg");
    const p14 = await placementsFor(advisor2, "61-09314"); // advising14: private draft
    if (p14) await step("61-09314 draft saved", advisor2.put("/api/graduation-plans/students/61-09314").send({ placements: p14 }));

    // advising17: a draft plan, then an exit exam rejected once and requested again (pending).
    const p17 = await placementsFor(advisor1, "61-09317");
    if (p17)
        await step("61-09317 draft saved", advisor1.put("/api/graduation-plans/students/61-09317")
            .send({ placements: p17.filter((p) => p.courseCode !== "DMET 703") }));
    const justification17 = "DMET 703 needs DMET 603 first, and no remaining term can hold both in order.";
    const x17 = idOf(await exitExam("61-09317", justification17));
    if (x17) {
        await step("advising17 exit exam rejected", coordinator.post(`/api/exit-exam-requests/${x17}/decision`)
            .send({ decision: "rejected", responseNote: "Attach the student's transcript and resubmit." }));
        await exitExam("61-09317", justification17); // left pending
    }

    // ── Edge cases: template seats and a missing slot ────────────────────────
    // yassin's G1-G6 cases, kept with real seat counts: only the capacity shrinks.
    // Group 2 is full (Req 30 refuses one more student), group 3 has one seat left,
    // and group 6's template points at a slot no offering has.
    console.log("\nScenarios: template edge cases");
    const leaveSeats = async (group: number, free: number) => {
        for (const o of await CourseOffering.find({ _id: { $in: sem3.map((s) => s._id) } })) {
            for (const t of o.groups.flatMap((g) => g.tutorials).filter((t) => t.tutorialNumber === group))
                for (const s of [...t.tutorialSlots, ...t.labSlots]) s.maxCapacity = s.assignedCount + free;
            await o.save();
        }
    };
    await leaveSeats(2, 0);
    await leaveSeats(3, 1);
    console.log("  ok   group 2 full, group 3 one seat left");
    const group6 = await StandardSchedule.findOne({ term: term._id, major: "CS", semester: 3, studyGroup: "6" });
    const anyAllocation = group6?.allocatedSlots[0];
    if (group6 && anyAllocation) {
        group6.allocatedSlots.push({ offeringId: anyAllocation.offeringId, slotId: new mongoose.Types.ObjectId() });
        await group6.save();
        console.log("  ok   group 6 template points at a missing slot");
    }

    console.log(skipped.length ? `\n${skipped.length} scenario step(s) skipped:\n  - ${skipped.join("\n  - ")}` : "\nAll scenario steps succeeded.");
}
