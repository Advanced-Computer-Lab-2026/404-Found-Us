import mongoose, { type Types } from "mongoose";
import { Course } from "../modules/courses/Course.js";
import {
    CourseOffering,
    type ICourseOfferingSlot,
    type SlotType,
} from "../modules/offerings/CourseOffering.js";
import { StandardSchedule } from "../modules/scheduleTemplates/ScheduleTemplate.js";
import { User } from "../modules/users/User.js";
import { hashSecret } from "../utils/hash.js";
import { catalogue } from "./schedule.seed.js";

/** Offerings reference instructors by user id, so each catalogue name needs a user. */
async function instructorIdFor(fullName: string): Promise<Types.ObjectId> {
    const slug = fullName
        .toLowerCase()
        .replace(/[^a-z]+/g, ".")
        .replace(/^\.|\.$/g, "");
    const email = `${slug}@guc.edu.eg`;

    const existing = await User.findOne({ email });
    if (existing) return existing._id;

    const created = await User.create({
        email,
        fullName,
        role: "Instructor",
        password: await hashSecret("Password123!"),
    });
    return created._id;
}

/** [courseCode, slotType, day, startTime, room] */
type SessionPlan = readonly [string, SlotType, ICourseOfferingSlot["day"], string, string];

const SLOT_MINUTES: Record<SlotType, number> = { Lecture: 90, Tutorial: 90, Lab: 120 };

function addMinutes(start: string, minutes: number): string {
    const [hours = 0, mins = 0] = start.split(":").map(Number);
    const total = hours * 60 + mins + minutes;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

// The normal student's own group: mornings, Wednesday light.
const g1: readonly SessionPlan[] = [
    ["CSEN 301", "Lecture", "Sunday", "08:15", "H1"],
    ["MATH 301", "Lecture", "Sunday", "10:00", "H2"],
    ["ELCT 301", "Lecture", "Monday", "08:15", "H3"],
    ["CSEN 301", "Tutorial", "Monday", "10:00", "C7.201"],
    ["CSEN 301", "Lab", "Tuesday", "08:15", "B2.108"],
    ["MATH 301", "Tutorial", "Tuesday", "10:30", "C5.101"],
    ["ELCT 301", "Tutorial", "Wednesday", "08:15", "C3.204"],
    ["ELCT 301", "Lab", "Thursday", "08:15", "B1.201"],
];

// Same three subjects, afternoons, Tuesday off.
const g2: readonly SessionPlan[] = [
    ["CSEN 301", "Lecture", "Sunday", "11:45", "H1"],
    ["MATH 301", "Lecture", "Sunday", "13:30", "H2"],
    ["ELCT 301", "Lecture", "Monday", "11:45", "H3"],
    ["CSEN 301", "Tutorial", "Monday", "13:30", "C7.202"],
    ["CSEN 301", "Lab", "Wednesday", "11:45", "B2.109"],
    ["MATH 301", "Tutorial", "Wednesday", "13:30", "C5.102"],
    ["ELCT 301", "Tutorial", "Thursday", "11:45", "C3.205"],
    ["ELCT 301", "Lab", "Thursday", "13:30", "B1.202"],
];

// Same three subjects, Sunday off.
const g3: readonly SessionPlan[] = [
    ["CSEN 301", "Lecture", "Monday", "08:15", "H4"],
    ["CSEN 301", "Tutorial", "Monday", "10:00", "C7.203"],
    ["MATH 301", "Lecture", "Tuesday", "08:15", "H5"],
    ["MATH 301", "Tutorial", "Tuesday", "10:00", "C5.103"],
    ["ELCT 301", "Lecture", "Wednesday", "08:15", "H6"],
    ["ELCT 301", "Tutorial", "Wednesday", "10:00", "C3.206"],
    ["CSEN 301", "Lab", "Thursday", "08:15", "B2.110"],
    ["ELCT 301", "Lab", "Thursday", "10:30", "B1.203"],
];

// One subject too many: CSEN 401 is not on the student's list.
const g4: readonly SessionPlan[] = [
    ...g2,
    ["CSEN 401", "Lecture", "Tuesday", "08:15", "H7"],
    ["CSEN 401", "Lab", "Tuesday", "10:00", "B4.101"],
];

// One subject missing: no ELCT 301.
const g5: readonly SessionPlan[] = g1.filter(([courseCode]) => courseCode !== "ELCT 301");

interface GroupSeed {
    studyGroup: string;
    plan: readonly SessionPlan[];
    maxCapacity: number;
    assignedCount: number;
    /** Allocate one slot id that does not exist, making the group incomplete. */
    danglingSlot?: boolean;
}

/**
 * Covers each exclusion rule so the viewer can be checked by hand. With the
 * seeded normal student (CSEN 301, MATH 301, ELCT 301) sitting in G1, only G2
 * and G3 are eligible:
 *   G1 - the student's own group
 *   G4 - one subject too many (CSEN 401)
 *   G5 - one subject missing (ELCT 301)
 *   G6 - timetable does not fully resolve, i.e. a partial group
 *
 * Custom and irregular timetables need no fixture: they are not StandardSchedule
 * documents, so the query never sees them.
 */
const groups: GroupSeed[] = [
    { studyGroup: "G1", plan: g1, maxCapacity: 30, assignedCount: 28 },
    { studyGroup: "G2", plan: g2, maxCapacity: 30, assignedCount: 21 },
    { studyGroup: "G3", plan: g3, maxCapacity: 30, assignedCount: 29 },
    { studyGroup: "G4", plan: g4, maxCapacity: 30, assignedCount: 12 },
    { studyGroup: "G5", plan: g5, maxCapacity: 30, assignedCount: 9 },
    { studyGroup: "G6", plan: g3, maxCapacity: 30, assignedCount: 4, danglingSlot: true },
];

async function upsertCourse(courseCode: string) {
    const entry = catalogue[courseCode];
    if (!entry) throw new Error(`No catalogue entry for ${courseCode}`);

    // The catalogue seed owns course details; only fill them in if missing.
    const course = await Course.findOneAndUpdate(
        { courseCode },
        {
            $setOnInsert: {
                courseCode,
                courseName: entry.courseName,
                creditHours: entry.creditHours,
                courseType: "core",
                faculty: "MET",
                recommendedSemester: 3,
                offeringSeason: "Winter",
                prerequisites: [],
            },
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );

    if (!course) throw new Error(`Could not seed course ${courseCode}`);
    return course;
}

/**
 * Standard schedule groups for the whole-schedule swap viewer.
 *
 * Each planned session becomes a slot on its course's offering, tagged with the
 * owning study group, and the group's StandardSchedule allocates exactly those
 * slot ids.
 */
export async function seedStandardSchedules(termId: Types.ObjectId): Promise<void> {
    const slotsByCourse = new Map<string, ICourseOfferingSlot[]>();
    const allocationsByGroup = new Map<string, { courseCode: string; slotId: Types.ObjectId }[]>();

    for (const group of groups) {
        const allocations: { courseCode: string; slotId: Types.ObjectId }[] = [];

        for (const [courseCode, type, day, startTime, room] of group.plan) {
            const slotId = new mongoose.Types.ObjectId();
            const slots = slotsByCourse.get(courseCode) ?? [];

            slots.push({
                id: slotId,
                type,
                groupNumber: group.studyGroup,
                day,
                startTime,
                endTime: addMinutes(startTime, SLOT_MINUTES[type]),
                room,
                maxCapacity: group.maxCapacity,
                assignedCount: group.assignedCount,
            });

            slotsByCourse.set(courseCode, slots);
            allocations.push({ courseCode, slotId });
        }

        if (group.danglingSlot) {
            allocations.push({
                courseCode: "CSEN 301",
                slotId: new mongoose.Types.ObjectId(),
            });
        }

        allocationsByGroup.set(group.studyGroup, allocations);
    }

    // One published offering per course, carrying every group's slots.
    const offeringIdByCourse = new Map<string, Types.ObjectId>();
    for (const [courseCode, slots] of slotsByCourse) {
        const course = await upsertCourse(courseCode);
        const entry = catalogue[courseCode];
        const instructorIds = entry
            ? [await instructorIdFor(entry.lecturer), await instructorIdFor(entry.assistant)]
            : [];

        const offering = await CourseOffering.findOneAndUpdate(
            { course: course._id, term: termId },
            {
                course: course._id,
                term: termId,
                assignedInstructors: instructorIds,
                eligibleGroups: [["CS", 3]],
                isPublished: true,
                slots,
            },
            { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
        );

        if (!offering) throw new Error(`Could not seed offering for ${courseCode}`);
        offeringIdByCourse.set(courseCode, offering._id);
    }

    for (const group of groups) {
        const allocations = allocationsByGroup.get(group.studyGroup) ?? [];

        await StandardSchedule.findOneAndUpdate(
            { term: termId, major: "CS", semester: 3, studyGroup: group.studyGroup },
            {
                term: termId,
                major: "CS",
                semester: 3,
                studyGroup: group.studyGroup,
                allocatedSlots: allocations.flatMap((allocation) => {
                    const offeringId = offeringIdByCourse.get(allocation.courseCode);
                    return offeringId ? [{ offeringId, slotId: allocation.slotId }] : [];
                }),
            },
            { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
        );
    }
}
