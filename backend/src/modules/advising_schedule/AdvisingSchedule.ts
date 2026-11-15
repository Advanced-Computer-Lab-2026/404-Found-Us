
import mongoose, { Schema, Types, type HydratedDocument } from "mongoose";

// draft: staff are building the schedule; it is hidden from the student.
// ready_for_review: complete and valid, with read-only student access.
// processed: finalized after all processing conditions have been satisfied.
export const ADVISING_SCHEDULE_STATUSES = [
    "draft",
    "ready_for_review",
    "processed",
] as const;

export type AdvisingScheduleStatus =
    (typeof ADVISING_SCHEDULE_STATUSES)[number];

export const MANDATORY_REASONS = ["failed", "unattended"] as const;
export type MandatoryReason = (typeof MANDATORY_REASONS)[number];

// Bachelor Project can only be scheduled in Winter or Spring.
export const BACHELOR_PROJECT_SEASONS = ["Winter", "Spring"] as const;
export type BachelorProjectSeason =
    (typeof BACHELOR_PROJECT_SEASONS)[number];

interface IAdvisingScheduleCourseBase {
    course: Types.ObjectId;
    courseCode: string;
    courseName: string;
    creditHours: number;
    addedBy: Types.ObjectId;
    addedAt: Date;
}

export interface IAdvisingMandatoryCourse
    extends IAdvisingScheduleCourseBase {
    mandatoryReason: MandatoryReason;
}

export type IAdvisingAdditionalCourse = IAdvisingScheduleCourseBase;

export interface IAdvisingBachelorProject
    extends IAdvisingScheduleCourseBase {
    season: BachelorProjectSeason;
}

// Courses selected specifically as Bachelor Project companions.
export type IAdvisingBachelorProjectCompanion =
    IAdvisingScheduleCourseBase;

export interface IAdvisingScheduleSlot {
    course: Types.ObjectId;
    offering: Types.ObjectId;
    slotId: Types.ObjectId;
}

export interface IAdvisingRevisionComment {
    body: string;
    createdAt: Date;
}

export interface IAdvisingSchedule {
    studentId: Types.ObjectId;
    termId: Types.ObjectId;
    status: AdvisingScheduleStatus;
    version: number;
    createdBy: Types.ObjectId;
    lastEditedBy?: Types.ObjectId;
    mandatoryConfirmedAt?: Date;
    mandatoryCourses: IAdvisingMandatoryCourse[];
    additionalCourses: IAdvisingAdditionalCourse[];
    bachelorProject?: IAdvisingBachelorProject | null;
    bachelorProjectCompanions: IAdvisingBachelorProjectCompanion[];
    selectedSlots: IAdvisingScheduleSlot[];
    revisionComments: IAdvisingRevisionComment[];
    createdAt: Date;
    updatedAt: Date;
}

export type AdvisingScheduleDocument =
    HydratedDocument<IAdvisingSchedule>;

const courseFields = {
    course: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    courseCode: { type: String, required: true, trim: true },
    courseName: { type: String, required: true, trim: true },
    creditHours: {
        type: Number,
        required: true,
        min: 0,
        validate: {
            validator: Number.isFinite,
            message: "Credit hours must be a finite number",
        },
    },
    addedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    addedAt: { type: Date, required: true, default: Date.now },
};

const mandatoryCourseSchema = new Schema<IAdvisingMandatoryCourse>(
    {
        ...courseFields,
        mandatoryReason: {
            type: String,
            required: true,
            enum: MANDATORY_REASONS,
        },
    },
    { _id: false },
);

const additionalCourseSchema = new Schema<IAdvisingAdditionalCourse>(
    courseFields,
    { _id: false },
);

const bachelorProjectSchema = new Schema<IAdvisingBachelorProject>(
    {
        ...courseFields,
        season: {
            type: String,
            required: true,
            enum: BACHELOR_PROJECT_SEASONS,
        },
    },
    { _id: false },
);

const bachelorProjectCompanionSchema =
    new Schema<IAdvisingBachelorProjectCompanion>(
        courseFields,
        { _id: false },
    );

const slotSchema = new Schema<IAdvisingScheduleSlot>(
    {
        course: { type: Schema.Types.ObjectId, ref: "Course", required: true },
        offering: {
            type: Schema.Types.ObjectId,
            ref: "CourseOffering",
            required: true,
        },
        slotId: { type: Schema.Types.ObjectId, required: true },
    },
    { _id: false },
);

const revisionCommentSchema = new Schema<IAdvisingRevisionComment>(
    {
        body: { type: String, required: true, trim: true, maxlength: 1000 },
        createdAt: { type: Date, required: true, default: Date.now },
    },
    { _id: false },
);

const advisingScheduleSchema = new Schema<IAdvisingSchedule>(
    {
        studentId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        termId: {
            type: Schema.Types.ObjectId,
            ref: "AcademicTerm",
            required: true,
        },
        status: {
            type: String,
            enum: ADVISING_SCHEDULE_STATUSES,
            default: "draft",
            required: true,
        },
        version: {
            type: Number,
            required: true,
            default: 1,
            min: 1,
            validate: {
                validator: Number.isSafeInteger,
                message: "Schedule version must be a positive safe integer",
            },
        },
        createdBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        lastEditedBy: { type: Schema.Types.ObjectId, ref: "User" },
        mandatoryConfirmedAt: { type: Date },
        mandatoryCourses: { type: [mandatoryCourseSchema], default: [] },
        additionalCourses: { type: [additionalCourseSchema], default: [] },
        bachelorProject: {
            type: bachelorProjectSchema,
            default: null,
        },
        bachelorProjectCompanions: {
            type: [bachelorProjectCompanionSchema],
            default: [],
        },
        selectedSlots: { type: [slotSchema], default: [] },
        revisionComments: { type: [revisionCommentSchema], default: [] },
    },
    { timestamps: true },
);

// One current schedule per student and term.
advisingScheduleSchema.index({ studentId: 1, termId: 1 }, { unique: true });

advisingScheduleSchema.pre("validate", function () {
    // A changed mandatory selection needs confirmation again.
    if (
        !this.isNew &&
        this.isModified("mandatoryCourses") &&
        !this.isModified("mandatoryConfirmedAt")
    ) {
        this.mandatoryConfirmedAt = undefined;
    }

    const regularCourseIds = [
        ...this.mandatoryCourses,
        ...this.additionalCourses,
    ].map((entry) => String(entry.course));

    const allSelectedCourseIds = [
        ...regularCourseIds,
        ...this.bachelorProjectCompanions.map((entry) =>
            String(entry.course),
        ),
    ];

    const selectedCourseIds = new Set(allSelectedCourseIds);

    if (this.bachelorProject?.course) {
        const projectId = String(this.bachelorProject.course);

        if (selectedCourseIds.has(projectId)) {
            this.invalidate(
                "bachelorProject",
                "The Bachelor Project cannot also be selected as a regular course or companion",
            );
        }
    }

    if (selectedCourseIds.size !== allSelectedCourseIds.length) {
        this.invalidate(
            "bachelorProjectCompanions",
            "A course can only be selected once in the schedule",
        );
    }

    const slotKeys = this.selectedSlots.map(
        (slot) => `${String(slot.offering)}:${String(slot.slotId)}`,
    );

    if (new Set(slotKeys).size !== slotKeys.length) {
        this.invalidate("selectedSlots", "A slot can only be selected once");
    }

    for (const slot of this.selectedSlots) {
        if (!selectedCourseIds.has(String(slot.course))) {
            this.invalidate(
                "selectedSlots",
                "A selected slot must belong to a course in the draft",
            );
            break;
        }
    }
});

// Service responsibilities:
// - Recheck mandatory obligations and confirmation before adding other courses.
// - Calculate credit counters from these snapshots and current allowance rules.
// - Activate approved extra hours/courses only after payment or confirmed deferral.
// - Check offering/course/term ownership, publication and slot existence.
// - Enforce required session counts, prerequisites, clashes and atomic capacity.
// - Clear associated slots and release seats when removing a selected course.
// - Validate visibility/status transitions, deadlines and permissions.
// - Increment business versions and record processing/reopening history.
// - Enforce Bachelor Project eligibility, selected season and project rules.
// - Enforce Bachelor Project companion limits and extra-hours workflow.
//
// These document hooks run through validate()/save(); query updates need
// equivalent explicit checks in the service.

export const AdvisingSchedule = mongoose.model<IAdvisingSchedule>(
    "AdvisingSchedule",
    advisingScheduleSchema,
);
