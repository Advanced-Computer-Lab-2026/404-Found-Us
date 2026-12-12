import mongoose, { Schema } from "mongoose";

export const INTERNSHIP_MAJORS = ["CS", "DMET"] as const;
export type InternshipMajor = (typeof INTERNSHIP_MAJORS)[number];

// Req 129: an internal internship posting made by a Coordinator.
const postingSchema = new Schema(
    {
        title: { type: String, required: true, trim: true, maxlength: 160 },
        description: { type: String, required: true, trim: true, maxlength: 4000 },
        // The supervising Instructor or Advisor. Postings made before the
        // supervisor was chosen from a list have only `supervisorName`.
        supervisor: { type: Schema.Types.ObjectId, ref: "User" },
        // Copied from the supervisor's account when the posting is saved.
        supervisorName: { type: String, required: true, trim: true, maxlength: 120 },
        // Worked out from the start and end dates (durationWeeksBetween).
        durationWeeks: { type: Number, required: true, min: 1, validate: Number.isInteger },
        startDate: { type: Date, required: true },
        endDate: { type: Date, required: true },
        capacity: { type: Number, required: true, min: 1, validate: Number.isInteger },
        // Req 137: the most students who can apply; `capacity` is the most who can
        // be accepted. Postings made before this have none and use the capacity.
        applicationLimit: { type: Number, min: 1, validate: Number.isInteger },
        signUpDeadline: { type: Date, required: true },
        eligibleMajors: {
            type: [{ type: String, enum: INTERNSHIP_MAJORS }],
            required: true,
            validate: (v: string[]) => v.length > 0,
        },
        eligibleSemesters: {
            type: [{ type: Number, min: 1, max: 10, validate: Number.isInteger }],
            required: true,
            validate: (v: number[]) => v.length > 0,
        },
        createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true },
);
postingSchema.index({ createdAt: -1 });
export const InternshipPosting = mongoose.model("InternshipPosting", postingSchema);

// The posting's link to each student it applies to. Created for every eligible
// student when the posting is made. Applying moves `status` to "Applied"
// (Req 138); the supervisor then accepts or rejects it (Req 141). Every
// application, decided or not, counts against the application limit (Req 137);
// accepted ones count against the capacity (the acceptance limit).
// Req 143: withdrawing (an applied or accepted application) leaves "Withdrawn",
// which frees the slot or seat, as it is not one of APPLICATION_STATUSES.
export const INTERNSHIP_STUDENT_STATUSES = [
    "Eligible",
    "Applied",
    "Accepted",
    "Rejected",
    "Withdrawn",
] as const;
/** The statuses of a student who applied, whatever the decision (Req 137, 141). */
export const APPLICATION_STATUSES = ["Applied", "Accepted", "Rejected"] as const;
export type InternshipStudentStatus = (typeof INTERNSHIP_STUDENT_STATUSES)[number];
const internshipStudentSchema = new Schema(
    {
        posting: { type: Schema.Types.ObjectId, ref: "InternshipPosting", required: true },
        student: { type: Schema.Types.ObjectId, ref: "User", required: true },
        status: {
            type: String,
            enum: INTERNSHIP_STUDENT_STATUSES,
            default: "Eligible",
            required: true,
        },
        // Req 138: when the student applied.
        appliedAt: { type: Date },
        // Req 141: the supervisor's decision: when, by whom, and an optional note.
        decidedAt: { type: Date },
        decidedBy: { type: Schema.Types.ObjectId, ref: "User" },
        decisionNote: { type: String, trim: true, maxlength: 1000 },
        // Req 143: when the student withdrew.
        withdrawnAt: { type: Date },
    },
    { timestamps: true },
);
internshipStudentSchema.index({ posting: 1, student: 1 }, { unique: true });
internshipStudentSchema.index({ posting: 1, status: 1 });
internshipStudentSchema.index({ student: 1, status: 1 });
export const InternshipStudent = mongoose.model("InternshipStudent", internshipStudentSchema);
