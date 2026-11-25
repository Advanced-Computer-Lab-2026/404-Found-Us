import { getOfferings, type CourseOfferingWithCourse } from "../../api/offerings.ts";
import { getInstructors } from "../../api/students.ts";

/** Every offering with its course and, when they can be loaded, its instructor's name. */
export async function loadTemplateOfferings(): Promise<CourseOfferingWithCourse[]> {
    const [offerings, instructors] = await Promise.all([
        getOfferings({ populateCourse: true }),
        getInstructors().catch(() => null),
    ]);
    if (!instructors) return offerings;

    const names = new Map(instructors.map(({ id, fullName }) => [id, fullName]));
    return offerings.map((offering) => ({
        ...offering,
        instructorName: names.get(offering.assignedInstructors?.[0]) ?? null,
    }));
}
