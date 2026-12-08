import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../../app.js";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { Course, type CourseDocument } from "../../modules/courses/Course.js";
import { CourseOffering } from "../../modules/offerings/CourseOffering.js";
import { User } from "../../modules/users/User.js";
import { StandardSchedule } from "../../modules/scheduleTemplates/ScheduleTemplate.js";
import { StudentSchedule } from "../../modules/schedules/StudentSchedule.js";
import { AdvisingSchedule } from "../../modules/advising_schedule/AdvisingSchedule.js";
import { OFFERING_TIME_RANGES } from "../../modules/offerings/offering.schema.js";
import { EVAL_PASSWORD } from "./users.eval.js";
import { BACHELOR_COURSES } from "./curriculum.eval.js";

// Placed after every other course, so the other offerings keep their times, rooms and instructors.
const ADDED_LAST = new Set(BACHELOR_COURSES.map((c) => c.courseCode));

/**
 * Every curriculum course (Requirements.xlsx, "MET and DMET Curriculum") of the season gets
 * one offering in the active Winter term and the following Spring, created through the real
 * API so every offering rule is checked. Existing offerings in those terms, and what points
 * at them (templates, selected slots, generated timetables), are removed first.
 */

const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"] as const;
const SEATS = 25; // per tutorial and lab; a lecture holds every tutorial of its group
// Every (period, day) cell, period first, so a cohort's week spreads over the days.
const CELLS = OFFERING_TIME_RANGES.flatMap((t) => DAYS.map((day) => ({ day, ...t })));
const cellKey = (c: { day: string; startTime: string }) => `${c.day}|${c.startTime}`;

type Group = [string, number];
interface Cohort {
    lectures: Set<string>;
    tutorials: Map<number, Set<string>>;
}

/** The sheet's groups, named as the offering form names them (MET/DMET). */
function curriculumGroups(c: CourseDocument): Group[] {
    const s = c.recommendedSemester;
    if (c.courseCode === "DMET 502") return [["DMET", 5], ["MET", 7]];
    if (c.courseType === "elective") return [["MET", s], ["DMET", s]]; // "CSEN/DMET Elective"
    if (["CSEN", "CS", "MET"].includes(c.faculty)) return [["MET", s]];
    if (c.faculty === "DMET") return [["DMET", s]];
    return [["MET", s], ["DMET", s]];
}

/** Session counts exactly as OfferingForm generates them. */
function sessionCounts(c: CourseDocument) {
    const slots = (h: number) => Math.ceil((h > 0 ? h : 0) / 2);
    const lec = c.lectureHours ?? 0;
    const tut = c.tutorialHours ?? 0;
    const lab = c.labHours ?? 0;
    const tutorial =
        lec === 0 && tut === 0 && lab === 0
            ? c.creditHours / 2
            : lec > 0 && tut > 0 && lab > 0
              ? 1
              : slots(tut);
    return { lectures: slots(lec), tutorial, labs: slots(lab) };
}

export async function seedEvalOfferings(): Promise<void> {
    const app = createApp(mongoose.connection);
    const winter = await AcademicTerm.findOne({ isActive: true });
    if (!winter || winter.season !== "Winter" || !winter.academicYear)
        throw new Error("Expected the active term to be a Winter term");
    const spring =
        (await AcademicTerm.findOne({ season: "Spring", academicYear: winter.academicYear })) ??
        (await AcademicTerm.create({
            name: `Spring ${winter.academicYear.split("/")[1]}`,
            academicYear: winter.academicYear,
            season: "Spring",
        }));

    const admin = request.agent(app);
    if ((await admin.post("/api/auth/login").send({ email: "admin@guc.edu.eg", password: EVAL_PASSWORD })).status !== 200)
        throw new Error("Admin login failed");
    // const instructors = await User.find({ role: "Instructor" }).sort({ email: 1 }).select("_id");
    // Only the instructorN accounts take turns, so adding Dr. Hadwa Hassan changes no assignment.
    const instructors = await User.find({ role: "Instructor", email: /^instructor\d+@/ }).sort({ email: 1 }).select("_id");

    // Each term gets only the courses taught in its season.
    for (const [term, season] of [[winter, "Winter"], [spring, "Spring"]] as const) {
        // Clean slate for this term.
        const templates = await StandardSchedule.find({ term: term._id }).select("_id");
        await User.updateMany(
            { "student.assignedScheduleId": { $in: templates.map((t) => t._id) } },
            { $unset: { "student.assignedScheduleId": "" } },
        );
        await StandardSchedule.deleteMany({ term: term._id });
        await StudentSchedule.deleteMany({ termId: term._id });
        await AdvisingSchedule.updateMany({ termId: term._id }, { $set: { selectedSlots: [] } });
        await CourseOffering.deleteMany({ term: term._id });

        // Cohort = major + semester. A lecture may not share a cell with anything the cohort
        // has; tutorial k may not share one with the lectures or with tutorial k of another
        // course (template k takes tutorial k of every course). `own`: cells this course's
        // other tutorials already use. A course's tutorials never run in parallel, so a slot
        // change always has a different time to move to (the slot-change approve route treats
        // two slots with the same day and start time as the same slot).
        const cohorts = new Map<string, Cohort>();
        const cohort = (g: Group): Cohort => {
            const key = g.join("");
            const existing = cohorts.get(key);
            if (existing) return existing;
            const created: Cohort = { lectures: new Set(), tutorials: new Map() };
            cohorts.set(key, created);
            return created;
        };
        const tut = (c: Cohort, k: number): Set<string> => {
            const existing = c.tutorials.get(k);
            if (existing) return existing;
            const created = new Set<string>();
            c.tutorials.set(k, created);
            return created;
        };
        const place = (groups: Group[], tutorial: number | null, own?: Set<string>) => {
            const mine = groups.map(cohort);
            const cell = CELLS.find(
                (x) =>
                    !own?.has(cellKey(x)) &&
                    mine.every((c) => {
                        const k = cellKey(x);
                        if (c.lectures.has(k)) return false;
                        return tutorial === null
                            ? ![...c.tutorials.values()].some((s) => s.has(k))
                            : !tut(c, tutorial).has(k);
                    }),
            );
            if (!cell) throw new Error(`No free time left for ${groups.map((g) => g.join("")).join("/")}`);
            for (const c of mine) (tutorial === null ? c.lectures : tut(c, tutorial)).add(cellKey(cell));
            own?.add(cellKey(cell));
            return { day: cell.day, startTime: cell.startTime, endTime: cell.endTime };
        };

        // Shared courses first: they have the fewest free cells.
        const courses: CourseDocument[] = (await Course.find({ offeringSeason: season })).sort(
            (a, b) =>
                Number(ADDED_LAST.has(a.courseCode)) - Number(ADDED_LAST.has(b.courseCode)) ||
                curriculumGroups(b).length - curriculumGroups(a).length ||
                a.courseCode.localeCompare(b.courseCode),
        );
        let room = 0;
        for (const [i, course] of courses.entries()) {
            const eligibleGroups = curriculumGroups(course);
            const { lectures, tutorial, labs } = sessionCounts(course);
            const tutorialCount = tutorial + labs === 0 ? 0 : course.recommendedSemester === 3 ? 6 : 2;
            const base = { lectureGroupNumber: 1, assignedCount: 0 };
            const lectureSlots = Array.from({ length: lectures }, () => ({
                ...base,
                type: "Lecture",
                groupNumber: "1",
                maxCapacity: SEATS * Math.max(tutorialCount, 1),
                room: `H${++room}`,
                ...place(eligibleGroups, null),
            }));
            const own = new Set<string>();
            const tutorials = Array.from({ length: tutorialCount }, (_, t) => {
                const n = t + 1;
                const slot = (type: string, prefix: string) => ({
                    ...base,
                    type,
                    groupNumber: String(n),
                    tutorialNumber: n,
                    maxCapacity: SEATS,
                    room: `${prefix}.${100 + ++room}`,
                    ...place(eligibleGroups, n, own),
                });
                return {
                    tutorialNumber: n,
                    tutorialSlots: Array.from({ length: tutorial }, () => slot("Tutorial", "C3")),
                    labSlots: Array.from({ length: labs }, () => slot("Lab", "C7")),
                };
            });
            const instructor = instructors.length ? instructors[i % instructors.length] : undefined;
            const res = await admin.post("/api/course-offerings").send({
                course: String(course._id),
                term: String(term._id),
                assignedInstructors: instructor ? [String(instructor._id)] : [],
                eligibleGroups,
                isPublished: true,
                groups: [{ groupNumber: 1, lectureSlots, tutorials }],
            });
            if (res.status !== 201)
                throw new Error(`${course.courseCode}: ${res.status} ${JSON.stringify(res.body).slice(0, 400)}`);
        }
        console.log(`Offerings: ${courses.length} in ${term.season} ${term.academicYear}`);
    }
}
