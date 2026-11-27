import { Course, type CourseDocument, type OfferingSeason } from "../../modules/courses/Course.js";
import { AcademicRecord } from "../../modules/records/AcademicRecord.js";

type CourseType = "core" | "elective" | "huma" | "project";

/** Lecture, tutorial and lab hours per week (2 hours = 1 session). */
type WeeklyHours = [lecture: number, tutorial: number, lab: number];

export interface CatalogueCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
    courseType: CourseType;
    faculty: string;
    recommendedSemester: number;
    offeringSeason: OfferingSeason;
    prerequisites: string[];
    hours: WeeklyHours;
}

type Row = [
    courseCode: string,
    courseName: string,
    creditHours: number,
    courseType: CourseType,
    faculty: string,
    recommendedSemester: number,
    offeringSeason: OfferingSeason,
    prerequisites: string[],
    hours: WeeklyHours,
];

// MET curriculum from course_catalogue.csv. Lecture/tutorial/lab hours come
// from the "MET and DMET Curriculum" sheet of the requirements file.
const rows: Row[] = [
    // 1st semester
    ["CSEN 102", "Introduction to Computer Science", 6, "core", "Common", 1, "Winter", [], [2, 2, 2]],
    ["MATH 103", "Maths", 8, "core", "Common", 1, "Winter", [], [4, 4, 0]],
    ["CHEMp 102", "Chemistry", 2, "core", "Common", 1, "Winter", [], [0, 0, 2]],
    ["CHEMt 102", "Chemistry", 4, "core", "Common", 1, "Winter", [], [2, 2, 0]],
    ["PHYS 101", "Physics", 5, "core", "Common", 1, "Winter", [], [3, 2, 0]],
    ["EDPT 201", "Production Technology", 3, "core", "Common", 1, "Winter", [], [1, 2, 0]],
    // 2nd semester
    ["MATH 203", "Mathematics I", 8, "core", "Common", 2, "Spring", ["MATH 103"], [4, 4, 0]],
    ["PHYS 202", "Physics II", 5, "core", "Common", 2, "Spring", ["PHYS 101"], [3, 2, 0]],
    ["CSEN 202", "Introduction to Computer Programming", 6, "core", "Common", 2, "Spring", ["CSEN 102"], [2, 2, 2]],
    ["ENGD 301", "Engineering Drawing & Design", 3, "core", "Common", 2, "Spring", [], [1, 2, 0]],
    ["ELCT 201", "Digital Logic Design", 4, "core", "Common", 2, "Spring", [], [2, 2, 0]],
    // 3rd semester
    ["MATH 301", "Mathematics III", 8, "core", "Common", 3, "Winter", ["MATH 103", "MATH 203"], [4, 4, 0]],
    ["PHYSp 301", "Physics III (p)", 2, "core", "Common", 3, "Winter", [], [0, 0, 2]],
    ["PHYSt 301", "Physics III (t)", 5, "core", "Common", 3, "Winter", ["PHYS 101", "PHYS 202"], [3, 2, 0]],
    ["ELCT 301", "Electric Circuits I", 6, "core", "Common", 3, "Winter", [], [2, 2, 2]],
    ["CSEN 301", "Data Structures and Algorithms", 6, "core", "Common", 3, "Winter", ["CSEN 102", "CSEN 202"], [2, 2, 2]],
    // 4th semester
    ["MATH 401", "Mathematics IV Probability and Statistics", 4, "core", "Common", 4, "Spring", ["MATH 103", "MATH 203", "MATH 301"], [2, 2, 0]],
    ["CSEN 403", "Concepts of Programming Languages", 4, "core", "Common", 4, "Spring", ["CSEN 202"], [2, 2, 0]],
    ["CSIS 402", "Computer Organization and System Programming", 4, "core", "Common", 4, "Spring", ["ELCT 201"], [2, 2, 0]],
    ["CSEN 401", "Computer Programming Lab", 4, "core", "Common", 4, "Spring", ["CSEN 202", "CSEN 301"], [2, 0, 2]],
    ["ELCT 401", "Electric Circuits II", 6, "core", "Common", 4, "Spring", ["ELCT 301"], [2, 2, 2]],
    ["COMM 401", "Signal and System Theory", 6, "core", "Common", 4, "Spring", ["MATH 103"], [2, 2, 2]],
    // 5th semester
    ["MATH 501", "Mathematics V (Discrete Math)", 4, "core", "Common", 5, "Winter", [], [2, 2, 0]],
    ["DMET 501", "Introduction to Media Engineering", 4, "core", "Common", 5, "Winter", ["CSEN 202"], [2, 2, 0]],
    ["CSEN 501", "Data Base I", 6, "core", "Common", 5, "Winter", [], [2, 2, 2]],
    ["CSEN 503", "Introduction to Communication Networks", 4, "core", "Common", 5, "Winter", ["CSEN 301"], [2, 2, 0]],
    ["CSEN 605", "Digital System Design", 4, "core", "Common", 5, "Winter", [], [2, 2, 0]],
    ["CSEN 502", "Theory of Computation", 6, "core", "CSEN", 5, "Winter", ["CSEN 202"], [4, 2, 0]],
    ["DMET 502", "Computer Graphics", 6, "core", "Common", 5, "Winter", ["CSEN 202", "CSEN 301"], [2, 2, 2]],
    // 6th semester
    ["CSEN 601", "Computer System Architecture", 6, "core", "Common", 6, "Spring", ["ELCT 201", "CSIS 402"], [2, 2, 2]],
    ["CSEN 602", "Operating Systems", 4, "core", "Common", 6, "Spring", ["CSEN 301"], [2, 2, 0]],
    ["MNGT 601", "Introduction to Management", 2, "core", "Common", 6, "Spring", [], [2, 0, 0]],
    ["DMET 602", "Network and Media lab", 4, "core", "Common", 6, "Spring", ["CSEN 503"], [2, 0, 2]],
    ["CSEN 603", "Software Engineering", 4, "core", "CSEN", 6, "Spring", [], [2, 0, 2]],
    ["CSEN 604", "Data Bases II", 4, "core", "CSEN", 6, "Spring", ["CSEN 501"], [2, 0, 2]],
    ["DMET 601", "Web Technologies and Usability", 4, "core", "DMET", 6, "Spring", ["CSEN 202"], [2, 0, 2]],
    ["DMET 603", "Digital Signal Processing", 4, "core", "DMET", 6, "Spring", ["COMM 401"], [2, 2, 0]],
    // 7th semester
    ["CSEN 701", "Embedded System Architecture", 5, "core", "Common", 7, "Winter", [], [3, 2, 0]],
    ["CSEN 703", "Analysis and Design of Algorithms", 4, "core", "CSEN", 7, "Winter", [], [2, 2, 0]],
    ["CSEN 702", "Microprocessors", 5, "core", "CSEN", 7, "Winter", ["CSEN 601"], [3, 2, 0]],
    ["CSEN 704", "Advanced Computer Lab", 4, "core", "CSEN", 7, "Winter", [], [0, 0, 4]],
    ["DMET 702", "Visualization and Animation", 7, "core", "DMET", 7, "Winter", ["CSEN 202", "CSEN 301", "DMET 502"], [3, 2, 2]],
    ["DMET 703", "Video and Audio Technology", 4, "core", "DMET", 7, "Winter", ["DMET 603"], [2, 2, 0]],
    ["DMET 704", "Multimedia & Networking", 4, "core", "DMET", 7, "Winter", ["CSEN 503"], [2, 2, 0]],
    ["DMET 706", "Advanced Media Lab", 4, "core", "DMET", 7, "Winter", [], [0, 0, 4]],
    // 9th semester
    ["DMET 901", "Computer Vision", 4, "core", "Common", 9, "Winter", ["DMET 502"], [2, 2, 0]],
    ["CSEN 901", "Artificial Intelligence", 4, "core", "CSEN", 9, "Winter", ["CSEN 301"], [2, 2, 0]],
    ["CSEN 903", "Advanced Computer Lab", 4, "core", "CSEN", 9, "Winter", [], [0, 0, 4]],
    ["ELEC 9-I", "Elective I", 4, "elective", "CSEN/DMET", 9, "Winter", [], [2, 2, 0]],
    ["ELEC 9-II", "Elective II", 4, "elective", "CSEN/DMET", 9, "Winter", [], [2, 2, 0]],
    ["DMET 902", "Advanced Video Processing", 4, "core", "DMET", 9, "Winter", ["DMET 603", "DMET 703"], [2, 2, 0]],
    ["DMET 904", "Advanced Media Lab", 4, "core", "DMET", 9, "Winter", [], [0, 0, 4]],
    // 10th semester
    ["HUMA 1001", "Project Management", 4, "huma", "Common", 10, "Spring", [], [2, 2, 0]],
    ["SEM 10", "Seminar", 2, "core", "CSEN/DMET", 10, "Spring", [], [2, 0, 0]],
    ["CSEN 1001", "Computer and Network Security", 4, "core", "CSEN", 10, "Spring", [], [2, 2, 0]],
    ["CSEN 1002", "Advanced Computer Lab", 4, "core", "CSEN", 10, "Spring", [], [0, 0, 4]],
    ["CSEN 1003", "Compiler", 4, "core", "CSEN", 10, "Spring", ["CSEN 502"], [2, 2, 0]],
    ["ELEC 10-I", "Elective I", 4, "elective", "CSEN/DMET", 10, "Spring", [], [2, 2, 0]],
    ["ELEC 10-II", "Elective II", 4, "elective", "CSEN/DMET", 10, "Spring", [], [2, 2, 0]],
    ["DMET 1001", "Image Processing", 4, "core", "DMET", 10, "Spring", ["DMET 603"], [2, 2, 0]],
    ["DMET 1002", "Advanced Media Lab", 4, "core", "DMET", 10, "Spring", [], [0, 0, 4]],
    ["DMET 1003", "Audio and Acoustics", 4, "core", "DMET", 10, "Spring", ["DMET 603", "COMM 401"], [2, 2, 0]],
    // English and German courses (semesters 1-4)
    ["AS 102", "English for Academic Purposes", 2, "huma", "Common", 1, "Winter", [], [2, 0, 0]],
    ["SM 101", "Scientific Methods", 2, "huma", "Common", 2, "Spring", [], [2, 0, 0]],
    ["CPS 402", "Communication and Presentation Skills", 2, "huma", "Common", 3, "Winter", [], [2, 0, 0]],
    ["RPW 401", "Research Paper Writing", 2, "huma", "Common", 4, "Spring", [], [2, 0, 0]],
    ["DE 101", "German 1", 4, "huma", "Common", 1, "Winter", [], [4, 0, 0]],
    ["DE 202", "German 2", 4, "huma", "Common", 2, "Spring", [], [4, 0, 0]],
    ["DE 303", "German 3", 4, "huma", "Common", 3, "Winter", [], [4, 0, 0]],
    ["DE 404", "German 4", 4, "huma", "Common", 4, "Spring", [], [4, 0, 0]],
];

export const COURSE_CATALOGUE: CatalogueCourse[] = rows.map(
    ([courseCode, courseName, creditHours, courseType, faculty, recommendedSemester, offeringSeason, prerequisites, hours]) => ({
        courseCode,
        courseName,
        creditHours,
        courseType,
        faculty,
        recommendedSemester,
        offeringSeason,
        prerequisites,
        hours,
    }),
);

const catalogueByCode = new Map(COURSE_CATALOGUE.map((course) => [course.courseCode, course]));

export function catalogueCourse(courseCode: string): CatalogueCourse {
    const course = catalogueByCode.get(courseCode);
    if (!course) throw new Error(`Course not in catalogue: ${courseCode}`);
    return course;
}

/** Courses a student of this major takes in a given semester. */
export function coursesForSemester(major: "CS" | "DMET", semester: number): CatalogueCourse[] {
    const majorFaculty = major === "CS" ? "CSEN" : "DMET";
    return COURSE_CATALOGUE.filter(
        (course) =>
            course.recommendedSemester === semester &&
            (course.faculty === "Common" ||
                course.faculty === "CSEN/DMET" ||
                course.faculty === majorFaculty),
    );
}

// Demo courses written by older versions of the seed that are not part of
// the curriculum. Removed together with their academic records.
const LEGACY_DEMO_CODES = ["DMET 503", "DMET 701", "DMET 801", "HUMA 101"];

function checkPrerequisites(): void {
    for (const course of COURSE_CATALOGUE) {
        for (const prerequisite of course.prerequisites) {
            if (!catalogueByCode.has(prerequisite)) {
                throw new Error(`${course.courseCode} lists unknown prerequisite ${prerequisite}`);
            }
        }
    }
}

export async function seedCourseCatalogue(): Promise<Map<string, CourseDocument>> {
    checkPrerequisites();

    const legacy = await Course.find({ courseCode: { $in: LEGACY_DEMO_CODES } }, "_id");
    if (legacy.length > 0) {
        await AcademicRecord.deleteMany({ course: { $in: legacy.map((course) => course._id) } });
        await Course.deleteMany({ _id: { $in: legacy.map((course) => course._id) } });
    }

    const courses = new Map<string, CourseDocument>();

    for (const entry of COURSE_CATALOGUE) {
        const data = {
            courseCode: entry.courseCode,
            courseName: entry.courseName,
            creditHours: entry.creditHours,
            courseType: entry.courseType,
            faculty: entry.faculty,
            recommendedSemester: entry.recommendedSemester,
            offeringSeason: entry.offeringSeason,
            prerequisites: entry.prerequisites,
        };
        const course = await Course.findOneAndUpdate(
            { courseCode: data.courseCode },
            { $set: data },
            { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, runValidators: true },
        );
        if (!course) throw new Error(`Could not seed course ${data.courseCode}`);
        courses.set(data.courseCode, course);
    }

    console.log(`Seeded ${courses.size} catalogue courses.`);
    return courses;
}
