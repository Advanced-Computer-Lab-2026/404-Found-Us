import mongoose, { type HydratedDocument } from "mongoose";

/**
 * Sprint 3, Req 136-137: a student's ranked elective choices for one term.
 *
 * Overall status (Req 137): Submitted (Advising Student, waiting for the
 * Advisor), Confirmed (Normal Student), Approved, Rejected, Auto-assigned,
 * Withdrawn. "Not Started" and "Survey Completed" are the states before a
 * selection exists, so they are never stored here.
 */
export const ELECTIVE_SELECTION_STATUSES = [
    "Submitted",
    "Confirmed",
    "Approved",
    "Rejected",
    "Auto-assigned",
    "Withdrawn",
] as const;
export type ElectiveSelectionStatus = (typeof ELECTIVE_SELECTION_STATUSES)[number];

/**
 * One ranked choice:
 *   submitted   - an Advising Student's choice, waiting for the Advisor; no seat yet
 *   confirmed   - a Normal Student holds a seat in it
 *   full        - it had no seat left when the choices were submitted
 *   alternative - a ranked extra that was not needed
 *   approved / rejected - the Advisor's decision (Req 139)
 *   withdrawn   - given up by the student (Req 137)
 */
export const ELECTIVE_CHOICE_STATUSES = [
    "submitted",
    "confirmed",
    "full",
    "alternative",
    "approved",
    "rejected",
    "withdrawn",
] as const;
export type ElectiveChoiceStatus = (typeof ELECTIVE_CHOICE_STATUSES)[number];

export interface IElectiveChoice {
    rank: number;
    offering: mongoose.Types.ObjectId;
    course: mongoose.Types.ObjectId;
    courseCode: string;
    courseName: string;
    creditHours: number;
    status: ElectiveChoiceStatus;
}

export interface IElectiveCreditCheck {
    /** Hours already in the Advising Student's draft, without the elective placeholders. */
    draftHours: number;
    electiveHours: number;
    allowance: number;
    maximum: number;
    /** Above the standard allowance: an extra-hours request is needed (Req 83). */
    needsExtraHours: boolean;
}

export interface IElectiveHistoryEntry {
    status: ElectiveSelectionStatus;
    at: Date;
    by: mongoose.Types.ObjectId;
    note?: string;
}

export interface IElectiveSelection {
    student: mongoose.Types.ObjectId;
    term: mongoose.Types.ObjectId;
    studentType: "Normal" | "Advising";
    /** How many electives the term asks for (Elective I and II = 2). */
    electiveCount: number;
    choices: IElectiveChoice[];
    status: ElectiveSelectionStatus;
    submittedAt: Date;
    /** Advising Students only. */
    creditCheck?: IElectiveCreditCheck;
    /** The Advisor's response note (Req 139). */
    responseNote?: string;
    history: IElectiveHistoryEntry[];
    createdAt: Date;
    updatedAt: Date;
}

export type ElectiveSelectionDocument = HydratedDocument<IElectiveSelection>;

const choiceSchema = new mongoose.Schema<IElectiveChoice>(
    {
        rank: { type: Number, required: true, min: 1 },
        offering: { type: mongoose.Schema.Types.ObjectId, ref: "CourseOffering", required: true },
        course: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
        courseCode: { type: String, required: true, trim: true },
        courseName: { type: String, required: true, trim: true },
        creditHours: { type: Number, required: true, min: 0 },
        status: { type: String, enum: ELECTIVE_CHOICE_STATUSES, required: true },
    },
    { _id: false },
);

const electiveSelectionSchema = new mongoose.Schema<IElectiveSelection>(
    {
        student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        term: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
        studentType: { type: String, enum: ["Normal", "Advising"], required: true },
        electiveCount: { type: Number, required: true, min: 1 },
        choices: { type: [choiceSchema], default: [] },
        status: { type: String, enum: ELECTIVE_SELECTION_STATUSES, required: true },
        submittedAt: { type: Date, required: true },
        creditCheck: {
            type: new mongoose.Schema<IElectiveCreditCheck>(
                {
                    draftHours: { type: Number, required: true },
                    electiveHours: { type: Number, required: true },
                    allowance: { type: Number, required: true },
                    maximum: { type: Number, required: true },
                    needsExtraHours: { type: Boolean, required: true },
                },
                { _id: false },
            ),
            required: false,
        },
        responseNote: { type: String, trim: true },
        history: {
            type: [
                new mongoose.Schema<IElectiveHistoryEntry>(
                    {
                        status: { type: String, enum: ELECTIVE_SELECTION_STATUSES, required: true },
                        at: { type: Date, required: true },
                        by: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
                        note: { type: String, trim: true },
                    },
                    { _id: false },
                ),
            ],
            default: [],
        },
    },
    { timestamps: true },
);

// One selection per student and term: a second submission at the same moment
// fails on this index instead of creating a duplicate.
electiveSelectionSchema.index({ student: 1, term: 1 }, { unique: true });
electiveSelectionSchema.index({ term: 1, status: 1 });

export const ElectiveSelection = mongoose.model<IElectiveSelection>(
    "ElectiveSelection",
    electiveSelectionSchema,
);
