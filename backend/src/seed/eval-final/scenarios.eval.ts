import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../../app.js";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { Course } from "../../modules/courses/Course.js";
import { CourseOffering } from "../../modules/offerings/CourseOffering.js";
import { User } from "../../modules/users/User.js";
import { StandardSchedule } from "../../modules/scheduleTemplates/ScheduleTemplate.js";
import { StudentSchedule } from "../../modules/schedules/StudentSchedule.js";
import { PaymentRecord, StudentInstallment } from "../../modules/payments/PaymentRecord.js";
import ExtraHoursRequest from "../../modules/advising_requests/ExtraHoursRequest.js";
import { historyEntry } from "../../modules/advising_requests/extraHoursHistory.js";
import { AdvisingSchedule } from "../../modules/advising_schedule/AdvisingSchedule.js";
import { AdvisingScheduleHistory } from "../../modules/advising_schedule/AdvisingScheduleHistory.js";
import { ADVISOR_OF, EVAL_PASSWORD } from "./users.eval.js";

/**
 * Example data for every request type, created through the REAL API (the same Express app,
 * called in-process with supertest), so documents, notifications, history rows and payment
 * records are exactly what the app makes. A step the API refuses prints
 * "SKIPPED <step>: <status> <error>" and the rest continue.
 *
 *   Templates + swaps (Req 28-39), and the starting state of each advising flow in
 *   "Advising System – Flow Test Scenarios.xlsx": an open draft and a last seat (advising2),
 *   an extra-hours draft (advising3), slot changes (advising7), history (advising8) and
 *   extra-hours payments in every state (advising9).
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

    // ── Advising (Req 62-102) ─────────────────────────────────────────────────
    // Starting states for "Advising System – Flow Test Scenarios.xlsx". advising1 (S1),
    // advising4 (S4/S6), advising5 (S5), advising6 (no advisor) and advising10 (records
    // only) are left with no draft: their flows start from nothing.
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

    const studentOf = async (name: string) => {
        const user = await User.findOne({ email: `${name}@student.guc.edu.eg` });
        if (!user?.student) throw new Error(`Missing student ${name}`);
        return { user, sid: user.student.studentId };
    };

    // Req 14/119: advisors are assigned through the real route, so each advisor gets the
    // "New advising student assigned" notification and advisorHistory names the coordinator.
    console.log("\nScenarios: advisor assignments");
    for (const [name, advisorName] of Object.entries(ADVISOR_OF)) {
        const { sid } = await studentOf(name);
        const advisor = await User.findOne({ email: `${advisorName}@guc.edu.eg` });
        if (!advisor) {
            console.log(`  SKIPPED assign ${name}: missing ${advisorName}`);
            continue;
        }
        await step(`${name} assigned to ${advisorName}`,
            coordinator.post("/api/advisors/assign").send({ studentId: sid, advisorId: String(advisor._id) }));
    }

    const draftOf =(studentId: mongoose.Types.ObjectId) => AdvisingSchedule.findOne({ studentId, termId: term._id }).lean();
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
    // Courses in `skip` are left without slots.
    const assignSlots = async (adv: Agent, sid: string, studentId: mongoose.Types.ObjectId, skip: string[] = []) => {
        const d = await draftOf(studentId);
        if (!d) return;
        const chosen: Slot[] = [];
        for (const entry of [...d.mandatoryCourses, ...d.additionalCourses]) {
            if (skip.includes(entry.courseCode)) continue;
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

    const advisor1 = await as("advisor1@guc.edu.eg");

    // advising2 (S2, CS 5): an open draft, MATH 501 without slots. One MATH 501 tutorial
    // keeps a single free seat, for S1 and S2 to race for (F08.22). S2 cannot ask for a
    // slot change while the schedule is a draft (F09.15).
    console.log("\nScenarios: open draft + last seat (advising2)");
    {
        const { user, sid } = await studentOf("advising2");
        await openDraft(advisor1, sid);
        for (const c of ["MATH 501", "CSEN 501", "CSEN 503", "DMET 501"]) await addCourse(advisor1, sid, c);
        await assignSlots(advisor1, sid, user._id, ["MATH 501"]);
        const math = await CourseOffering.findOne({ course: await code("MATH 501"), term: term._id });
        const tutorial = math?.groups[0]?.tutorials[0]?.tutorialSlots[0];
        if (math && tutorial) {
            tutorial.maxCapacity = tutorial.assignedCount + 1;
            await math.save();
            console.log(`  ok   MATH 501 tutorial 1 (${tutorial.day} ${tutorial.startTime}): one seat left`);
        } else console.log("  SKIPPED last seat: MATH 501 has no tutorial");
        console.log(`  ok   advising2 at ${await hoursOf(user._id)} h of 30`);
    }

    // advising3 (S3, CS 7, allowance 28, not graduating within a year): 17 h mandatory +
    // CSEN 701 + CSEN 702 = 27 h. One more 4 h course (CSEN 703 or 704) makes 31, the most
    // allowed (+3); both make 35 and are refused (F11.02/03).
    console.log("\nScenarios: extra-hours starting draft (advising3)");
    {
        const adv = await as("advisor3@guc.edu.eg");
        const { user, sid } = await studentOf("advising3");
        await openDraft(adv, sid);
        for (const c of await mandatoryOf(adv, sid)) await addMandatory(adv, sid, c.courseCode);
        for (const c of ["CSEN 701", "CSEN 702"]) await addCourse(adv, sid, c);
        const options = await step(`${sid} extra-hours options`, adv.get(`/api/extra-hours/options/${sid}`).query({ termId }));
        const offered = ((field(options, "courses") ?? []) as { courseCode: string }[]).map((c) => c.courseCode);
        console.log(`  ok   advising3 at ${await hoursOf(user._id)} h; extra hours up to ${String(field(options, "maximum"))}: ${offered.join(", ") || "none"}`);
    }

    // advising7 (CS 3, 33 h): Ready for Student Review with one approved, one rejected and
    // one pending slot change. The pending one has a free, clash-free alternative (the
    // backend's own `available` flag), so the advisor can really approve it.
    console.log("\nScenarios: slot changes (advising7)");
    {
        const adv = await as("advisor5@guc.edu.eg");
        const { user, sid } = await studentOf("advising7");
        const me = await as("advising7@student.guc.edu.eg");
        await openDraft(adv, sid);
        for (const c of ["MATH 301", "PHYSp 301", "PHYSt 301", "ELCT 301", "CSEN 301", "CPS 402", "DE 303"]) await addCourse(adv, sid, c);
        await assignSlots(adv, sid, user._id);
        if (await release(adv, sid)) {
            const tutorialsNow = async () => {
                const view = await me.get("/api/schedules/me").query({ termId });
                return ((field(view.body, "meetings") ?? []) as Meeting[]).filter((m) => m.sessionType === "tutorial");
            };
            const ask = async (m: Meeting, note: string) =>
                idOf(await step(`slot change asked: ${m.courseCode} ${m.sessionType} ${m.day} ${m.startTime}`,
                    me.post("/api/slot-changes").send({ courseCode: m.courseCode, sessionType: m.sessionType, day: m.day, startTime: m.startTime, note })));
            const freeAlternative = async (id: string) => {
                const alts = await adv.get(`/api/slot-changes/${id}/alternatives`);
                return ((field(alts.body, "alternatives") ?? []) as Alternative[]).find((x) => x.available);
            };
            const used = new Set<string>();
            // The first tutorial with a free alternative; a request without one is withdrawn.
            const askWithFreeAlternative = async (note: string) => {
                for (const m of await tutorialsNow()) {
                    if (used.has(m.courseCode)) continue;
                    const id = await ask(m, note);
                    if (!id) continue;
                    const pick = await freeAlternative(id);
                    if (pick) {
                        used.add(m.courseCode);
                        return { id, pick };
                    }
                    await step("withdrawn: no free alternative", me.patch(`/api/slot-changes/${id}/withdraw`));
                }
                return null;
            };

            const approved = await askWithFreeAlternative("I work on this day, could I move to another tutorial?");
            if (approved)
                await step("approved by the advisor", adv.patch(`/api/slot-changes/${approved.id}/approve`)
                    .send({ replacementSlotId: String(approved.pick.slotId), message: "Moved to the other tutorial." }));
            else console.log("  SKIPPED approve: no tutorial has a free alternative");

            const toReject = (await tutorialsNow()).find((m) => !used.has(m.courseCode));
            if (toReject) {
                used.add(toReject.courseCode);
                const id = await ask(toReject, "Clashes with my German course.");
                if (id)
                    await step("rejected by the advisor", adv.patch(`/api/slot-changes/${id}/reject`)
                        .send({ message: "No other tutorial has free seats at a suitable time." }));
            }

            // Asked last, after the approval moved a slot, so its alternatives are current.
            const pending = await askWithFreeAlternative("Transport issue in the early morning.");
            if (pending) console.log("  ok   left pending (approvable)");
            else console.log("  SKIPPED pending: no tutorial has a free alternative");
        }
    }

    // advising8 (DMET 6): mandatory courses -> processed -> reopened by the coordinator ->
    // processed again, so the schedule history has every action.
    console.log("\nScenarios: processed, reopened, processed (advising8)");
    {
        const adv = await as("advisor2@guc.edu.eg");
        const { user, sid } = await studentOf("advising8");
        await openDraft(adv, sid);
        for (const c of await mandatoryOf(adv, sid)) await addMandatory(adv, sid, c.courseCode);
        await assignSlots(adv, sid, user._id);
        if ((await release(adv, sid)) && (await processIt(adv, sid))) {
            const reopened = await step(`${sid} reopened by the coordinator`, coordinator.patch(`/api/advising-schedules/${sid}/reopen`)
                .send({ termId, reason: "The student asked to check a tutorial time before the deadline." }));
            if (reopened && (await release(adv, sid))) await processIt(adv, sid);
        }

        // Req 124: the three entries are recorded seconds apart, so they are moved back into
        // the term (relative to today, so they stay inside it after any reseed) and the date
        // filter has something to separate. Cairo is UTC+2 in Winter.
        const daysAgo = (days: number, hour: number, minute: number) => {
            const d = new Date(Date.now() - days * DAY);
            d.setUTCHours(hour - 2, minute, 0, 0);
            return d;
        };
        const entries = await AdvisingScheduleHistory.find({ studentId: sid }).sort({ dateTime: 1, _id: 1 });
        const dates = [daysAgo(20, 10, 30), daysAgo(12, 11, 15), daysAgo(11, 13, 40)];
        if (entries.length === dates.length) {
            for (const [i, entry] of entries.entries())
                await AdvisingScheduleHistory.updateOne({ _id: entry._id }, { $set: { dateTime: dates[i] } }, { timestamps: false });
            // Created before the first processing, last changed at the second one. Through the
            // raw collection: Mongoose never lets an update change createdAt.
            await AdvisingSchedule.collection.updateOne(
                { _id: entries[0]!.scheduleId },
                { $set: { createdAt: daysAgo(24, 9, 0), updatedAt: dates[2] } },
            );
            console.log(`  ok   history dated ${dates.map((d) => d.toISOString().slice(0, 10)).join(", ")}`);
        } else console.log(`  SKIPPED history dates: expected 3 entries, found ${entries.length}`);
    }

    // advising9 (CS 9, graduating within a year, max 34): extra hours in every state. Wallet
    // entries come only from the app's own settle and reversal code. The failed and cancelled
    // card attempts are recorded as Paymob would leave them (no money taken), as in
    // seed/seedSettledPaymentFixtures.ts, so "Retry payment" can be tested without the gateway.
    console.log("\nScenarios: extra hours and payments (advising9)");
    {
        const adv = await as("advisor4@guc.edu.eg");
        const { user, sid } = await studentOf("advising9");
        const student9 = await as("advising9@student.guc.edu.eg");
        await openDraft(adv, sid);
        for (const c of ["CSEN 901", "CSEN 903", "ELEC 9-I", "ELEC 9-II", "CSEN 911", "CSEN 912"]) await addCourse(adv, sid, c);
        const asked = new Set<string>();
        const submit = async (label: string) => {
            const options = await step(`${label}: options`, adv.get(`/api/extra-hours/options/${sid}`).query({ termId }));
            const list = (field(options, "courses") ?? []) as { _id: string; courseCode: string }[];
            const course = list.find((c) => !asked.has(c.courseCode)) ?? list[0];
            if (!course) {
                console.log(`  SKIPPED ${label}: no extra-hours course offered (${JSON.stringify(options).slice(0, 160)})`);
                return null;
            }
            asked.add(course.courseCode);
            return idOf(await step(`${label}: submitted ${course.courseCode} (max ${String(field(options, "maximum"))})`,
                adv.post("/api/extra-hours").send({ studentId: sid, termId, courses: [{ courseId: course._id }] })));
        };
        const decide = (id: string, decision: "Approved" | "Rejected", responseNote: string) =>
            step(`${decision.toLowerCase()} by the coordinator`, coordinator.patch(`/api/extra-hours/${id}/decision`).send({ decision, responseNote }));

        const e1 = await submit("request 1");
        if (e1) await decide(e1, "Rejected", "The student should finish the core courses first.");
        const e2 = await submit("request 2");
        if (e2) await step("withdrawn by the advisor", adv.post(`/api/extra-hours/${e2}/withdraw`));
        const e3 = await submit("request 3");
        if (e3 && (await decide(e3, "Approved", "Approved: graduating within a year."))) {
            await step("paid from the wallet", student9.post(`/api/payments/${e3}/settle`).send({ method: "Wallet" }));
            await step("refunded by the coordinator", coordinator.post(`/api/extra-hours/${e3}/reversal`)
                .send({ reason: "Student dropped the course", confirm: true }));
        }
        // Only one Pending or Approved request per student and term (extraHours.submit.ts), and
        // a paid or deferred request stays Approved. So the last request gets two card attempts
        // (cancelled, failed), is then paid from the wallet and refunded: the Cancelled and Failed
        // records stay in the history, and the slot is free for the live bachelor test (F14.03:
        // CSEN 901, CSEN 903 and DMET 901 are offered, a third core is refused). Retrying a card
        // payment (F12.01/02) needs the Paymob sandbox and runs live on advising3.
        const e4 = await submit("request 4");
        const req = e4 && (await decide(e4, "Approved", "Approved within the 34-hour maximum."))
            ? await ExtraHoursRequest.findById(e4)
            : null;
        for (const [status, issue, minutesAgo] of [
            ["Cancelled", "The student left the payment page before paying.", 90],
            ["Failed", "The card was declined by the issuing bank.", 30],
        ] as const) {
            if (!req) break;
            const payment = await PaymentRecord.create({
                student: user._id,
                request: req._id,
                method: "Paymob",
                status,
                amountCents: Math.round(req.totalCost * 100),
                active: false,
                reference: `PMB-${status.toUpperCase()}-${String(req._id).slice(-6)}`,
                settledAt: new Date(Date.now() - minutesAgo * 60_000),
                reviewIssue: issue,
            });
            req.paymentId = payment._id;
            req.settlementOption = "Pay Now";
            req.settlementStatus = status;
            req.history.push(historyEntry(status, user._id, issue));
            await req.save();
            console.log(`  ok   request 4: card payment ${status.toLowerCase()}`);
        }
        if (req) {
            await step("request 4 paid from the wallet after the card attempts", student9.post(`/api/payments/${req._id}/settle`).send({ method: "Wallet" }));
            await step("request 4 refunded by the coordinator", coordinator.post(`/api/extra-hours/${req._id}/reversal`)
                .send({ reason: "The student is taking the bachelor project instead", confirm: true }));
        }
        const wallet = await User.findById(user._id).select("student.walletBalance").lean();
        console.log(`  ok   advising9 wallet now ${String(wallet?.student?.walletBalance)} EGP, draft ${await hoursOf(user._id)} h`);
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
