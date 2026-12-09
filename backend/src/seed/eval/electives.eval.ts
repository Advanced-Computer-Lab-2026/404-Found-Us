import { Course, type CourseDocument, type IElectiveAttributes } from "../../modules/courses/Course.js";
import { CourseOffering } from "../../modules/offerings/CourseOffering.js";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { User, type UserDocument } from "../../modules/users/User.js";
import { ElectiveSelection } from "../../modules/electives/ElectiveSelection.js";
import { hashSecret } from "../../utils/hash.js";
import { seedAcademicRecords } from "./records.eval.js";
import { EVAL_PASSWORD } from "./users.eval.js";

/**
 * Sprint 3, elective selection (Elective_Selection_User_Stories.xlsx, "Seeded
 * Elective Data"): what the database must already hold, none of it managed in
 * the app.
 *   - the 10 electives of curriculum.eval.ts get a description, attributes
 *     (topic area, teaching style, assessment style, workload, related
 *     foundation courses) and, for some, prerequisites
 *   - each of their offerings gets elective seats: capacity, seats already
 *     taken, priority flag and target enrollment
 *   - the Winter term (semester 9) and the Spring term (semester 10) get an
 *     elective-selection window and the number of electives to choose (2)
 *   - normal9 (CS) and normal10 (DMET): 9th-semester Normal Students to choose with
 *
 * Seats to try every case in the active Winter term: CSEN 913 has one seat left
 * (two students can race for it), DMET 911 is full, CSEN 912 and DMET 912 are
 * priority electives below 40% full.
 */

export interface ElectiveDetails {
    description: string;
    attributes: IElectiveAttributes;
    prerequisites: string[];
    seats: { capacity: number; taken: number; priority: boolean; targetEnrollment: number };
}

export const ELECTIVE_DETAILS: Record<string, ElectiveDetails> = {
    // Semester 9, Winter
    "CSEN 911": {
        description:
            "Supervised and unsupervised learning, model evaluation and neural networks, applied to real datasets in a term project.",
        attributes: {
            topicArea: "Artificial Intelligence",
            teachingStyle: "project-based",
            assessmentStyle: "projects",
            workload: "Heavy",
            relatedCourses: ["MATH 501", "CSEN 501"],
        },
        prerequisites: ["MATH 501"],
        seats: { capacity: 30, taken: 12, priority: false, targetEnrollment: 25 },
    },
    "CSEN 912": {
        description:
            "Virtualisation, containers, cloud storage and scalable services, deployed on a cloud platform in weekly labs.",
        attributes: {
            topicArea: "Networks & Distributed Systems",
            teachingStyle: "lab-based",
            assessmentStyle: "assignments",
            workload: "Medium",
            relatedCourses: ["CSEN 602", "CSEN 503"],
        },
        prerequisites: ["CSEN 602"],
        seats: { capacity: 25, taken: 4, priority: true, targetEnrollment: 20 },
    },
    "CSEN 913": {
        description:
            "How computers process human language: text classification, language models and machine translation.",
        attributes: {
            topicArea: "Artificial Intelligence",
            teachingStyle: "research-based",
            assessmentStyle: "mixed",
            workload: "Medium",
            relatedCourses: ["MATH 501", "CSEN 501"],
        },
        prerequisites: [],
        seats: { capacity: 20, taken: 19, priority: false, targetEnrollment: 15 },
    },
    "DMET 911": {
        description:
            "Game design, game engines and real-time graphics, ending with a playable game built in a team.",
        attributes: {
            topicArea: "Computer Graphics & Games",
            teachingStyle: "project-based",
            assessmentStyle: "projects",
            workload: "Heavy",
            relatedCourses: ["DMET 502"],
        },
        prerequisites: ["DMET 502"],
        seats: { capacity: 20, taken: 20, priority: false, targetEnrollment: 20 },
    },
    "DMET 912": {
        description:
            "Building augmented and virtual reality experiences: tracking, 3D interaction and immersive rendering.",
        attributes: {
            topicArea: "Computer Graphics & Games",
            teachingStyle: "lab-based",
            assessmentStyle: "mixed",
            workload: "Medium",
            relatedCourses: ["DMET 502"],
        },
        prerequisites: [],
        seats: { capacity: 25, taken: 6, priority: true, targetEnrollment: 20 },
    },
    // Semester 10, Spring
    "CSEN 1011": {
        description:
            "Consistency, replication, consensus and fault tolerance in systems that run on many machines.",
        attributes: {
            topicArea: "Networks & Distributed Systems",
            teachingStyle: "theory-based",
            assessmentStyle: "exams",
            workload: "Medium",
            relatedCourses: ["CSEN 602", "CSEN 503"],
        },
        prerequisites: ["CSEN 602"],
        seats: { capacity: 30, taken: 8, priority: false, targetEnrollment: 25 },
    },
    "CSEN 1012": {
        description:
            "Cryptographic foundations, consensus protocols and smart contracts, with a small decentralised application.",
        attributes: {
            topicArea: "Security",
            teachingStyle: "project-based",
            assessmentStyle: "projects",
            workload: "Heavy",
            relatedCourses: ["CSEN 503", "MATH 501"],
        },
        prerequisites: ["CSEN 503"],
        seats: { capacity: 25, taken: 5, priority: true, targetEnrollment: 20 },
    },
    "DMET 1011": {
        description:
            "Designing usable interfaces: user research, prototyping and usability testing with real users.",
        attributes: {
            topicArea: "Software Engineering",
            teachingStyle: "project-based",
            assessmentStyle: "assignments",
            workload: "Light",
            relatedCourses: ["DMET 601"],
        },
        prerequisites: [],
        seats: { capacity: 30, taken: 15, priority: false, targetEnrollment: 25 },
    },
    "DMET 1012": {
        description:
            "Speech signals, feature extraction, speech recognition and synthesis.",
        attributes: {
            topicArea: "Media & Audio-Video Processing",
            teachingStyle: "research-based",
            assessmentStyle: "exams",
            workload: "Medium",
            relatedCourses: ["DMET 603"],
        },
        prerequisites: ["DMET 603"],
        seats: { capacity: 20, taken: 6, priority: true, targetEnrollment: 18 },
    },
    "DMET 1013": {
        description:
            "Turning data into clear visual stories: perception, chart design and interactive dashboards.",
        attributes: {
            topicArea: "Data & Databases",
            teachingStyle: "project-based",
            assessmentStyle: "mixed",
            workload: "Light",
            relatedCourses: ["CSEN 501"],
        },
        prerequisites: ["CSEN 501"],
        seats: { capacity: 25, taken: 10, priority: false, targetEnrollment: 20 },
    },
};

const NORMAL_9 = [
    { email: "normal9@student.guc.edu.eg", fullName: "Karim Hesham Mansour", studentId: "58-20901", major: "CS" },
    { email: "normal10@student.guc.edu.eg", fullName: "Salma Ayman Fathy", studentId: "58-20902", major: "DMET" },
] as const;

const DAY = 24 * 60 * 60 * 1000;

/** Returns the students it added, for the account list. */
export async function seedEvalElectives(): Promise<UserDocument[]> {
    const winter = await AcademicTerm.findOne({ isActive: true });
    if (!winter?.academicYear || winter.season !== "Winter")
        throw new Error("Electives: expected the active term to be a Winter term");
    const spring = await AcademicTerm.findOne({ season: "Spring", academicYear: winter.academicYear });

    // Earlier submissions refer to seats that are reset below.
    await ElectiveSelection.deleteMany({});

    for (const [courseCode, details] of Object.entries(ELECTIVE_DETAILS)) {
        const course = await Course.findOneAndUpdate(
            { courseCode, courseType: "elective" },
            {
                $set: {
                    description: details.description,
                    electiveAttributes: details.attributes,
                    prerequisites: details.prerequisites,
                },
            },
            { returnDocument: "after", runValidators: true },
        );
        if (!course) throw new Error(`Electives: ${courseCode} is not in the catalogue`);
        const term = course.offeringSeason === "Winter" ? winter : spring;
        if (!term) continue;
        const updated = await CourseOffering.updateMany(
            { course: course._id, term: term._id },
            { $set: { electiveSeats: details.seats, isPublished: true } },
        );
        if (updated.matchedCount === 0)
            throw new Error(`Electives: ${courseCode} has no offering in ${term.name}`);
    }

    // The window closes before the advising deadline; the active one is open now.
    const now = Date.now();
    const deadline = winter.advisingDeadline?.getTime();
    const closesAt = new Date(
        deadline && deadline - DAY > now + DAY ? deadline - DAY : now + 21 * DAY,
    );
    winter.set("electiveSelection", { opensAt: new Date(now - 2 * DAY), closesAt, electiveCount: 2 });
    await winter.save();
    if (spring) {
        const year = Number(winter.academicYear.slice(5, 9));
        spring.set("electiveSelection", {
            opensAt: new Date(Date.UTC(year, 1, 1)),
            closesAt: new Date(Date.UTC(year, 1, 20)),
            electiveCount: 2,
        });
        await spring.save();
    }

    // Two 9th-semester Normal Students: every course of semesters 1-8 completed.
    const password = await hashSecret(EVAL_PASSWORD);
    const added: UserDocument[] = [];
    for (const item of NORMAL_9) {
        let user = await User.findOne({ email: item.email });
        const fields = {
            fullName: item.fullName,
            role: "Normal Student" as const,
            isActive: true,
            password,
            student: {
                studentId: item.studentId,
                studentType: "Normal",
                major: item.major,
                currentSemester: 9,
                academicStanding: "Good Academic Standing",
                gpa: 2.1,
                workflow: { status: "Not Started", termId: winter._id },
            },
        };
        if (user) user.set(fields);
        else user = new User({ email: item.email, ...fields });
        await user.save();
        added.push(user);
    }
    const courses = new Map<string, CourseDocument>(
        (await Course.find()).map((course) => [course.courseCode, course]),
    );
    await seedAcademicRecords(winter, courses, added.map((student) => ({ student })));

    console.log(
        `Electives: ${Object.keys(ELECTIVE_DETAILS).length} electives with seats, window open until ${closesAt.toDateString()}, ${added.length} students added`,
    );
    return added;
}
