import { z } from "zod";

export const FORM_CREATOR_ROLES = ["Administrator", "Coordinator", "Advisor"] as const;

export const QUESTION_TYPES = [
    "short_text",
    "long_text",
    "number",
    "single_choice",
    "multiple_choice",
    "dropdown",
    "date",
    "rating",
    "file",
    "team",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const CHOICE_QUESTION_TYPES: readonly QuestionType[] = [
    "single_choice",
    "multiple_choice",
    "dropdown",
];

export const FILE_EXTENSIONS = [
    "pdf",
    "doc",
    "docx",
    "xlsx",
    "pptx",
    "png",
    "jpg",
    "jpeg",
    "zip",
    "txt",
    "csv",
] as const;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export const formQuestionSchema = z
    .object({
        id: z.uuid(),
        type: z.enum(QUESTION_TYPES),
        label: z.string().trim().min(1, "Write the question").max(300),
        required: z.boolean(),
        options: z
            .array(z.string().trim().min(1, "Fill in or remove this option").max(150))
            .max(30),
        // Team questions only. The size includes the person submitting.
        teamSize: z
            .object({
                min: z.number().int().min(2, "At least 2").max(20),
                max: z.number().int().min(2, "At least 2").max(20, "At most 20"),
            })
            .refine((size) => size.min <= size.max, {
                path: ["max"],
                message: "Must not be below the minimum",
            })
            .optional(),
    })
    .superRefine((question, ctx) => {
        if (question.type === "team" && !question.teamSize) {
            ctx.addIssue({ code: "custom", path: ["teamSize"], message: "Set the team size" });
        }
        if (!CHOICE_QUESTION_TYPES.includes(question.type)) return;
        if (question.options.length < 2) {
            ctx.addIssue({
                code: "custom",
                path: ["options"],
                message: "Add at least two options",
            });
        }
        if (new Set(question.options).size !== question.options.length) {
            ctx.addIssue({ code: "custom", path: ["options"], message: "Options must differ" });
        }
    });
export type FormQuestion = z.infer<typeof formQuestionSchema>;

export const RESPONDENT_ROLES = [
    "Normal Student",
    "Advising Student",
    "Advisor",
    "Coordinator",
    "Administrator",
] as const;
export const FORM_MAJORS = ["CS", "DMET"] as const;

export const STUDENT_TYPES = ["Normal", "Advising"] as const;
export const ACADEMIC_STANDINGS = ["Good Academic Standing", "Probation"] as const;
export const COURSE_STATUSES = ["taking", "completed", "failed"] as const;

const picked = <T extends z.ZodType>(item: T) => z.array(item).min(1, "Pick at least one");
// GUC scale: 0.7 is the best grade point average, 5 the worst.
const gpa = z.number().min(0.7, "From 0.7").max(5, "Up to 5").optional();

/** One condition on a student. Values inside a filter are alternatives. */
export const studentFilterSchema = z.discriminatedUnion("field", [
    z.object({
        field: z.literal("course"),
        status: z.enum(COURSE_STATUSES),
        courseIds: picked(z.string().regex(/^[a-f\d]{24}$/i)),
    }),
    z.object({ field: z.literal("major"), values: picked(z.enum(FORM_MAJORS)) }),
    z.object({ field: z.literal("studentType"), values: picked(z.enum(STUDENT_TYPES)) }),
    z.object({ field: z.literal("semester"), values: picked(z.number().int().min(1).max(12)) }),
    z.object({ field: z.literal("standing"), values: picked(z.enum(ACADEMIC_STANDINGS)) }),
    z.object({ field: z.literal("gpa"), min: gpa, max: gpa }),
    z.object({ field: z.literal("myAdvisees") }),
]);
export type StudentFilter = z.infer<typeof studentFilterSchema>;
export type StudentFilterField = StudentFilter["field"];

export const audienceSchema = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("everyone") }),
    z.object({
        kind: z.literal("roles"),
        roles: z.array(z.enum(RESPONDENT_ROLES)).min(1, "Pick at least one role"),
    }),
    // A student must match every filter; with none, all students.
    z.object({
        kind: z.literal("students"),
        filters: z
            .array(
                studentFilterSchema.superRefine((filter, ctx) => {
                    if (filter.field !== "gpa") return;
                    const issue = (message: string) =>
                        ctx.addIssue({ code: "custom", path: ["max"], message });
                    if (filter.min === undefined && filter.max === undefined) {
                        issue("Set a GPA range");
                    } else if ((filter.min ?? 0.7) > (filter.max ?? 5)) {
                        issue("Must not be below the start of the range");
                    }
                }),
            )
            .max(20),
    }),
    z.object({
        kind: z.literal("ids"),
        studentIds: z
            .array(z.string().trim().min(1).max(20))
            .min(1, "Add at least one student ID")
            .max(2000),
    }),
]);
export type FormAudience = z.infer<typeof audienceSchema>;
export type AudienceKind = FormAudience["kind"];

/** Any creator may send to students; only staff running the system may send to everyone. */
export function audienceKindsFor(ownerRole: string): AudienceKind[] {
    return ownerRole === "Advisor" ? ["students", "ids"] : ["everyone", "roles", "students", "ids"];
}

/** What a creator saves. A draft may still have no questions or audience. */
export const formInputSchema = z
    .object({
        title: z.string().trim().min(1, "Give the form a title").max(150),
        description: z.string().trim().max(2000),
        questions: z
            .array(formQuestionSchema)
            .max(50)
            .refine((questions) => new Set(questions.map((q) => q.id)).size === questions.length, {
                message: "Question ids must be unique",
            }),
        audience: audienceSchema.nullable(),
        closesAt: z.iso.datetime().nullable(),
        allowEdit: z.boolean(),
        allowMultiple: z.boolean(),
        rewardPoints: z.number().int().nonnegative().optional(),
    })
    .superRefine((form, ctx) => {
        const teams = form.questions.filter((question) => question.type === "team").length;
        if (teams === 0) return;
        const issue = (path: string, message: string) =>
            ctx.addIssue({ code: "custom", path: [path], message });
        if (teams > 1) issue("questions", "A form can have only one team question");
        // A declined or missing teammate has to be replaceable, with one response per team.
        if (!form.allowEdit) issue("allowEdit", "Team forms must allow editing");
        if (form.allowMultiple) issue("allowMultiple", "Team forms take one response per team");
    });
export type FormInput = z.infer<typeof formInputSchema>;

export const publishOptionsSchema = z.object({
    notify: z.boolean().default(false),
    email: z.boolean().default(false),
});
export type PublishOptions = z.infer<typeof publishOptionsSchema>;

export type AnswerValue = string | number | string[];

export const formSubmissionSchema = z.object({
    // Optional for older clients; new clients reject answers to an obsolete form.
    structureVersion: z.number().int().nonnegative().optional(),
    answers: z.record(
        z.string(),
        z.union([z.string().max(5000), z.number(), z.array(z.string().max(150)).max(30)]),
    ),
});
export type FormSubmission = z.infer<typeof formSubmissionSchema>;

function answerError(question: FormQuestion, value: AnswerValue): string | null {
    const isText = typeof value === "string";
    switch (question.type) {
        case "file":
            return isText && /^[a-f\d]{24}$/i.test(value) ? null : "Upload a file";
        case "team": {
            const { min, max } = question.teamSize ?? { min: 2, max: 20 };
            if (!Array.isArray(value) || new Set(value).size !== value.length) {
                return "List each teammate once";
            }
            const size = value.length + 1;
            return size >= min && size <= max
                ? null
                : `A team has ${min} to ${max} people, including you`;
        }
        case "short_text":
            return isText && value.length <= 500 ? null : "Use 500 characters or fewer";
        case "long_text":
            return isText ? null : "Write your answer";
        case "number":
            return typeof value === "number" && Number.isFinite(value) ? null : "Enter a number";
        case "rating":
            return typeof value === "number" && [1, 2, 3, 4, 5].includes(value)
                ? null
                : "Pick a rating from 1 to 5";
        case "date":
            return isText && z.iso.date().safeParse(value).success ? null : "Enter a date";
        case "single_choice":
        case "dropdown":
            return isText && question.options.includes(value) ? null : "Pick one of the options";
        case "multiple_choice":
            return Array.isArray(value) &&
                new Set(value).size === value.length &&
                value.every((choice) => question.options.includes(choice))
                ? null
                : "Pick from the options";
    }
}

/** Errors by question id; empty when the answers can be saved. */
export function answerErrors(
    questions: readonly FormQuestion[],
    answers: Record<string, AnswerValue>,
): Record<string, string> {
    const errors: Record<string, string> = {};
    for (const question of questions) {
        const value = answers[question.id];
        const empty =
            value === undefined ||
            (typeof value === "string" && value.trim() === "") ||
            (Array.isArray(value) && value.length === 0);
        if (empty) {
            if (question.required) errors[question.id] = "This question is required";
            continue;
        }
        const error = answerError(question, value);
        if (error) errors[question.id] = error;
    }
    for (const id of Object.keys(answers)) {
        if (!questions.some((question) => question.id === id)) errors[id] = "Unknown question";
    }
    return errors;
}
