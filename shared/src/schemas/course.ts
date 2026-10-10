import { z } from "zod";

export const COURSE_TYPES = ["core", "elective", "huma", "project"] as const;
export const OFFERING_SEASONS = ["Winter", "Spring", "Summer"] as const;

export const CourseSchema = z.object({
    courseCode: z.string().trim().min(1, "Course code is required."),
    courseName: z.string().trim().min(1, "Course name is required."),
    creditHours: z.coerce.number().min(0, "Credit hours must be a non-negative number."),
    courseType: z.enum(COURSE_TYPES),
    faculty: z.string().trim().min(1, "Faculty is required."),
    recommendedSemester: z.coerce
        .number()
        .int("Recommended semester must be an integer.")
        .min(1, "Recommended semester must be between 1 and 10.")
        .max(10, "Recommended semester must be between 1 and 10."),
    offeringSeason: z.enum(OFFERING_SEASONS),
    prerequisites: z.array(z.string().trim()).default([]),
    lectureHours: z.coerce.number().min(0),
    tutorialHours: z.coerce.number().min(0),
    labHours: z.coerce.number().min(0),
});

export const UpdateCourseSchema = CourseSchema.partial();

export type CourseType = (typeof COURSE_TYPES)[number];
export type OfferingSeason = (typeof OFFERING_SEASONS)[number];
export type Course = z.infer<typeof CourseSchema>;
export type CourseInput = z.input<typeof CourseSchema>;
export type UpdateCourseInput = z.infer<typeof UpdateCourseSchema>;

