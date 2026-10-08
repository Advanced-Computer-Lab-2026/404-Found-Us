import { connectDB, disconnectDB } from "../config/db.js";
import { User, type IUser, type UserRole, type UserDocument } from "../modules/users/User.js";
import { Notification, type NotificationType } from "../modules/notifications/Notification.js";
import { Course, type CourseData, type CourseDocument } from "../modules/courses/Course.js";
import { hashSecret } from "../utils/hash.js";
import { SchedulingPreference } from "../modules/preferences/SchedulingPreference.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { seedCurrentTerm, seedStudentSchedules } from "./schedule.seed.js";
import { seedStandardSchedules } from "./standardSchedule.seed.js";
import { seedWallets } from "./wallet.seed.js";
import MandatoryCourseRemovalRequest from "../modules/advising_requests/MandatoryCourseRemoval.js";
const SEED_PASSWORD = "Password123!";

type SeedUserInput = Partial<Omit<IUser, "password">> & {
    email: string;
    fullName: string;
    role: UserRole;
};

async function upsertUser(data: SeedUserInput): Promise<UserDocument> {
    const password = await hashSecret(SEED_PASSWORD);
    let user = await User.findOne({ email: data.email });

    if (user) {
        Object.assign(user, data, { password });
    } else {
        user = new User({ ...data, password });
    }

    await user.save();
    return user;
}
async function upsertCourse(data: CourseData): Promise<CourseDocument> {
    const course = await Course.findOneAndUpdate({ courseCode: data.courseCode }, data, {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
    });
    if (!course) throw new Error(`Could not seed course ${data.courseCode}`);
    return course;
}

async function seedNotificationsIfNone(
    user: UserDocument,
    items: Array<{
        type: NotificationType;
        title: string;
        body: string;
        isRead: boolean;
        readAt?: Date;
    }>,
) {
    const existing = await Notification.countDocuments({ userId: user._id });
    if (existing > 0) return;

    await Notification.create(
        items.map((item) => ({
            userId: user._id,
            type: item.type,
            title: item.title,
            body: item.body,
            isRead: item.isRead,
            readAt: item.readAt,
        })),
    );
}

async function main() {
    await connectDB();

    const admin = await upsertUser({
        email: "admin@guc.edu.eg",
        fullName: "System Administrator",
        role: "Administrator",
    });

    const coordinator = await upsertUser({
        email: "coordinator@guc.edu.eg",
        fullName: "Coordinator One",
        role: "Coordinator",
    });

    const advisor1 = await upsertUser({
        email: "advisor1@guc.edu.eg",
        fullName: "Advisor One",
        role: "Advisor",
        advisor: {
            inAdvisingSystem: true,
            membership: [{ addedAt: new Date(), addedBy: coordinator._id }],
        },
    });
    const advisor2 = await upsertUser({
        email: "advisor2@guc.edu.eg",
        fullName: "Advisor Two",
        role: "Advisor",
        advisor: {
            inAdvisingSystem: true,
            membership: [{ addedAt: new Date(), addedBy: coordinator._id }],
        },
    });
    const advisor3 = await upsertUser({
        email: "advisor3@guc.edu.eg",
        fullName: "Advisor Three",
        role: "Advisor",
        advisor: {
            inAdvisingSystem: true,
            membership: [{ addedAt: new Date(), addedBy: coordinator._id }],
        },
    });
    const advising1 = await upsertUser({
        email: "advising1@student.guc.edu.eg",
        fullName: "Advising Student One",
        role: "Advising Student",
        student: {
            studentId: "64-00001",
            studentType: "Advising",
            major: "CS",
            currentSemester: 5,
            academicStanding: "Good Academic Standing",
            assignedAdvisorId: advisor1._id,
            workflow: { status: "Pending Approval", pendingRequestTypes: ["Slot Change"], blockingStep: "Undeclared Major" },
            advisingReasons: ["Unattended courses"],
        },
    });

    const advising2 = await upsertUser({
    email: "advising2@student.guc.edu.eg",
    fullName: "Advising Student Two",
    role: "Advising Student",
    student: {
        studentId: "64-00004",
        studentType: "Advising",
        major: "DMET",
        currentSemester: 6,
        academicStanding: "Good Academic Standing",
        assignedAdvisorId: advisor2._id,
        workflow: { status: "Not Started" , pendingRequestTypes: ["Extra Hours", "Exit Exam"]},
        advisingReasons: ["Failed courses"],
    },
});
     const advising3 = await upsertUser({
    email: "advising3@student.guc.edu.eg",
    fullName: "Advising Student Three",
    role: "Advising Student",
    student: {
        studentId: "64-00005",
        studentType: "Advising",
        major: "DMET",
        currentSemester: 6,
        academicStanding: "Good Academic Standing",
        assignedAdvisorId: advisor2._id,
        workflow: { status: "Not Started" , pendingRequestTypes: ["Mandatory Course Removal"]},
        advisingReasons: ["Failed courses"],
    },
});
    const normal1 = await upsertUser({
        email: "normal1@student.guc.edu.eg",
        fullName: "Normal Student One",
        role: "Normal Student",
        student: {
            studentId: "64-00002",
            studentType: "Normal",
            major: "CS",
            currentSemester: 3,
            academicStanding: "Good Academic Standing",
            workflow: { status: "Schedule Assigned" },
        },
    });

    const inactive1 = await upsertUser({
        email: "inactive1@student.guc.edu.eg",
        fullName: "Inactive Student One",
        role: "Normal Student",
        student: {
            studentId: "64-00003",
            studentType: "Normal",
            major: "CS",
            currentSemester: 1,
            academicStanding: "Good Academic Standing",
            workflow: { status: "Schedule Assigned" },
        },
        isActive: false,
    });

    await seedNotificationsIfNone(advising1, [
        {
            type: "SCHEDULE",
            title: "Draft Schedule Available",
            body: "Your advisor has created a draft schedule for you.",
            isRead: false,
        },
        {
            type: "REQUEST",
            title: "Slot-Change Request Pending",
            body: "Your request to change a tutorial slot is awaiting your advisor's decision.",
            isRead: false,
        },
        {
            type: "PAYMENT",
            title: "Extra-Hours Request Approved",
            body: "The coordinator approved your extra-hours request. Choose how to settle it.",
            isRead: true,
            readAt: new Date(),
        },
        {
            type: "SYSTEM",
            title: "Welcome",
            body: "Welcome to the University Schedule Management System.",
            isRead: true,
            readAt: new Date(),
        },
    ]);
    await seedNotificationsIfNone(normal1, [
        {
            type: "SCHEDULE",
            title: "Group Swap Opened",
            body: "A whole-schedule swap request is open for your group.",
            isRead: false,
        },
        {
            type: "SYSTEM",
            title: "Welcome",
            body: "Welcome to the University Schedule Management System.",
            isRead: true,
            readAt: new Date(),
        },
    ]);
    // Only one term may be isCurrent, so Req 31 establishes it first and
    // everything below reads that same term.
    const termId = await seedCurrentTerm();

    // Use the current term, creating one for local dev if none exists
    const term =
        (await AcademicTerm.findOne({ isActive: true })) ??
        (await AcademicTerm.findOneAndUpdate(
            { academicYear: "2025/2026", season: "Winter" },
            { name: "Winter 2025", isActive: true },
            { upsert: true, new: true, setDefaultsOnInsert: true },
        ));

    if (!term) {
        throw new Error("Could not find or create a current term");
    }

    await User.updateMany(
        {
            _id: {
                $in: [advising1._id, advising2._id, advising3._id, normal1._id, inactive1._id],
            },
        },
        { $set: { "student.workflow.termId": termId } },
    );
    await seedStudentSchedules({
        termId,
        normalStudentId: normal1._id,
        advisingReadyId: advising1._id,
        advisingDraftId: advising2._id,
        advisingCompleteDraftId: advising3._id,
    });
    await seedWallets({
        advisingStudentId: advising1._id,
        extraUserIds: [normal1._id, advising2._id, advising3._id],
    });
    await seedStandardSchedules(termId);

    await SchedulingPreference.findOneAndUpdate(
        { student: advising1._id, term: term._id },
        {
            preferredDays: ["Sunday", "Monday", "Tuesday"],
            avoidedDays: ["Wednesday"],
            avoidedTimeRanges: ["Early Morning"],
            preferredTimeRanges: ["Afternoon"],
            preferredGroups: ["G2"],
            desiredDaysOff: ["Thursday", "Saturday"],
            priorityOrder: ["desiredDaysOff", "preferredTimeRanges", "avoidedDays"],
            notes: "I commute from New Cairo and would like to avoid 8:30 labs.",
        },
        { upsert: true },
    );
    await SchedulingPreference.findOneAndUpdate(
        { student: advising2._id, term: term._id },
        {
            preferredDays: ["Sunday", "Monday", "Tuesday"],
            avoidedDays: ["Wednesday"],
           
            preferredTimeRanges: ["Afternoon"],
            
            desiredDaysOff: ["Thursday", "Saturday"],
            priorityOrder: ["desiredDaysOff", "preferredTimeRanges", "avoidedDays"],
            notes: "I commute from New Cairo and would like to avoid 8:30 labs.",
        },
        { upsert: true },
    );
    const base = {
        creditHours: 6,
        courseType: "core" as const,
        faculty: "MET",
        recommendedSemester: 5,
        offeringSeason: "Winter" as const,
        prerequisites: [],
    };
    const database = await upsertCourse({
        ...base,
        courseCode: "CSEN 501",
        courseName: "Database I",
    });
    const math = await upsertCourse({
        ...base,
        courseCode: "MATH 501",
        courseName: "Mathematics V",
    });
    const networks = await upsertCourse({
        ...base,
        courseCode: "CSEN 503",
        courseName: "Introduction to Communication Networks",
    });
    const math401 = await upsertCourse({
        ...base,
        courseCode: "MATH 401",
        courseName: "Mathematics IV",
    });
    // Advising Student One: one failed, one unattended, one passed
    for (const [course, status, grade] of [
        [database, "failed", "F"],
        [math, "unattended", undefined],
        [networks, "completed", "A"],
        [math401, "failed", "F"],
    ] as const) {
        await AcademicRecord.findOneAndUpdate(
            { student: advising2._id, course: course._id, term: term._id },
            { status, grade },
            { upsert: true },
        );
    }
    await MandatoryCourseRemovalRequest.findOneAndUpdate(
    {
        student: advising1._id,
        advisor: advisor1._id,
        course: database._id,
    },
    {
        reason: "Testing mandatory course removal",
        status: "Approved",
    },
    {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
    },
);

    console.log(`Seeded users (password for all: ${SEED_PASSWORD}):`);
    for (const u of [admin, coordinator, advisor1,advisor2,advisor3, advising1,advising2,advising3, normal1, inactive1]) {
        console.log(`  ${u.role.padEnd(17)} ${u.email}${u.isActive ? "" : "  (inactive)"}`);
    }

    const courseCount = await Course.countDocuments();
    if (courseCount === 0) {
        await Course.create([
            {
                courseCode: "CSEN 704",
                courseName: "Advanced Computer Lab",
                creditHours: 4,
                courseType: "core",
                faculty: "MET",
                recommendedSemester: 7,
                offeringSeason: "Winter",
                prerequisites: ["CSEN 601", "CSEN 602"],
            },
            {
                courseCode: "DMET 706",
                courseName: "Digital Media Engineering",
                creditHours: 4,
                courseType: "core",
                faculty: "MET",
                recommendedSemester: 7,
                offeringSeason: "Winter",
                prerequisites: ["DMET 502"],
            },
            {
                courseCode: "CSEN 901",
                courseName: "Machine Learning",
                creditHours: 3,
                courseType: "elective",
                faculty: "MET",
                recommendedSemester: 9,
                offeringSeason: "Winter",
                prerequisites: ["CSEN 704"],
            },
            {
                courseCode: "HUMA 101",
                courseName: "Introduction to Humanities",
                creditHours: 2,
                courseType: "huma",
                faculty: "General",
                recommendedSemester: 1,
                offeringSeason: "Winter",
                prerequisites: [],
            },
            {
                courseCode: "CSEN 1001",
                courseName: "Bachelor Project",
                creditHours: 6,
                courseType: "project",
                faculty: "MET",
                recommendedSemester: 10,
                offeringSeason: "Spring",
                prerequisites: [],
            },
        ]);
        console.log("Seeded baseline courses (CSEN 704, DMET 706, CSEN 901, HUMA 101, CSEN 1001).");
    }

    await disconnectDB();
    process.exit(0);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
