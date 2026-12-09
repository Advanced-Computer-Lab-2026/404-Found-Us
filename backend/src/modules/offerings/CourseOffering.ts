import mongoose, { type HydratedDocument } from "mongoose";

export type SlotType = "Lecture" | "Tutorial" | "Lab";
export type Day = "Saturday" | "Sunday" | "Monday" | "Tuesday" | "Wednesday" | "Thursday";

export interface ICourseOfferingSlot {
    id: mongoose.Types.ObjectId;
    type: SlotType;
    /** Lecture group for lectures; tutorial number for tutorial/lab sessions. */
    groupNumber: string;
    lectureGroupNumber?: number;
    tutorialNumber?: number;
    day: Day;
    startTime: string;
    endTime: string;
    room: string;
    maxCapacity: number;
    assignedCount: number;
    remainingCapacity?: number;
}

export interface IOfferingTutorial {
    id: mongoose.Types.ObjectId;
    tutorialNumber: number;
    tutorialSlots: ICourseOfferingSlot[];
    labSlots: ICourseOfferingSlot[];
}

export interface IOfferingGroup {
    id: mongoose.Types.ObjectId;
    groupNumber: number;
    lectureSlots: ICourseOfferingSlot[];
    tutorials: IOfferingTutorial[];
}

export interface ICourseOffering {
    course: mongoose.Types.ObjectId;
    term: mongoose.Types.ObjectId;
    assignedInstructors: mongoose.Types.ObjectId[];
    eligibleGroups: [string, number][];
    isPublished: boolean;
    groups: IOfferingGroup[];
    /** Compatibility virtual. New code should use groups or the helpers below. */
    slots: ICourseOfferingSlot[];
    /**
     * Sprint 3, elective selection: only on an elective a student can choose.
     * Seeded, never edited in the app. `taken` counts confirmed Normal Students
     * and approved Advising Students; it is changed only by one conditional
     * update, so two students can never both get the last seat (Req 136).
     */
    electiveSeats?: IElectiveSeats;
}

export interface IElectiveSeats {
    capacity: number;
    taken: number;
    /** The faculty wants it filled (Req 133, 142, 143). */
    priority: boolean;
    targetEnrollment: number;
}

export type CourseOfferingDocument = HydratedDocument<ICourseOffering>;

const sessionFields = {
    id: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        default: () => new mongoose.Types.ObjectId(),
    },
    type: { type: String, enum: ["Lecture", "Tutorial", "Lab"], required: true },
    groupNumber: { type: String, required: true, trim: true },
    lectureGroupNumber: { type: Number, min: 1 },
    tutorialNumber: { type: Number, min: 1 },
    day: {
        type: String,
        enum: ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"],
        required: true,
    },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    room: { type: String, required: true, trim: true },
    maxCapacity: { type: Number, required: true, min: 0 },
    assignedCount: { type: Number, required: true, default: 0, min: 0 },
} as const;

const courseOfferingSlotSchema = new mongoose.Schema<ICourseOfferingSlot>(sessionFields, {
    _id: false,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
});

courseOfferingSlotSchema.virtual("remainingCapacity").get(function () {
    return this.maxCapacity - this.assignedCount;
});

const tutorialSchema = new mongoose.Schema<IOfferingTutorial>(
    {
        id: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            default: () => new mongoose.Types.ObjectId(),
        },
        tutorialNumber: { type: Number, required: true, min: 1 },
        tutorialSlots: { type: [courseOfferingSlotSchema], default: [] },
        labSlots: { type: [courseOfferingSlotSchema], default: [] },
    },
    { _id: false },
);

const groupSchema = new mongoose.Schema<IOfferingGroup>(
    {
        id: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            default: () => new mongoose.Types.ObjectId(),
        },
        groupNumber: { type: Number, required: true, min: 1 },
        lectureSlots: { type: [courseOfferingSlotSchema], default: [] },
        tutorials: {
            type: [tutorialSchema],
            default: [],
            validate: {
                validator: (tutorials: IOfferingTutorial[]) => tutorials.length <= 8,
                message: "A lecture group can contain at most 8 tutorials.",
            },
        },
    },
    { _id: false },
);

/** Flatten nested sessions without cloning so document mutations are persisted. */
export function getAllOfferingSessions(
    offering: Pick<ICourseOffering, "groups">,
): ICourseOfferingSlot[] {
    return (offering.groups ?? []).flatMap((group) => [
        ...group.lectureSlots,
        ...group.tutorials.flatMap((tutorial) => [...tutorial.tutorialSlots, ...tutorial.labSlots]),
    ]);
}

export function findOfferingSession(
    offering: Pick<ICourseOffering, "groups">,
    slotId: string | mongoose.Types.ObjectId,
): ICourseOfferingSlot | undefined {
    const wanted = String(slotId);
    return getAllOfferingSessions(offering).find((slot) => String(slot.id) === wanted);
}

export function findOfferingTutorial(
    offering: Pick<ICourseOffering, "groups">,
    tutorialNumber: number,
): { group: IOfferingGroup; tutorial: IOfferingTutorial } | undefined {
    for (const group of offering.groups ?? []) {
        const tutorial = group.tutorials.find((entry) => entry.tutorialNumber === tutorialNumber);
        if (tutorial) return { group, tutorial };
    }
    return undefined;
}

export function sessionsForTutorial(
    offering: Pick<ICourseOffering, "groups">,
    tutorialNumber: number,
): ICourseOfferingSlot[] {
    const match = findOfferingTutorial(offering, tutorialNumber);
    return match
        ? [...match.group.lectureSlots, ...match.tutorial.tutorialSlots, ...match.tutorial.labSlots]
        : [];
}

/** Legacy group numbers are treated as tutorial numbers and partitioned into groups of eight. */
export function groupsFromLegacySlots(slots: ICourseOfferingSlot[]): IOfferingGroup[] {
    const labels = [...new Set(slots.map((slot) => slot.groupNumber))];
    const numberByLabel = new Map(
        labels.map((label, index) => {
            const suffix = /(\d+)\s*$/.exec(label)?.[1];
            const parsed = suffix ? Number(suffix) : index + 1;
            return [label, Number.isInteger(parsed) && parsed > 0 ? parsed : index + 1] as const;
        }),
    );
    const tutorialNumbers = [...new Set(numberByLabel.values())].sort((a, b) => a - b);
    const groups = new Map<number, IOfferingGroup>();

    for (const tutorialNumber of tutorialNumbers) {
        const groupNumber = Math.floor((tutorialNumber - 1) / 8) + 1;
        if (!groups.has(groupNumber)) {
            groups.set(groupNumber, {
                id: new mongoose.Types.ObjectId(),
                groupNumber,
                lectureSlots: [],
                tutorials: [],
            });
        }
        const group = groups.get(groupNumber)!;
        const ownSlots = slots.filter(
            (slot) => numberByLabel.get(slot.groupNumber) === tutorialNumber,
        );
        if (group.lectureSlots.length === 0) {
            group.lectureSlots = ownSlots
                .filter((slot) => slot.type === "Lecture")
                .map((slot) => ({
                    ...slot,
                    groupNumber: String(groupNumber),
                    lectureGroupNumber: groupNumber,
                }));
        }
        group.tutorials.push({
            id: new mongoose.Types.ObjectId(),
            tutorialNumber,
            tutorialSlots: ownSlots
                .filter((slot) => slot.type === "Tutorial")
                .map((slot) => ({ ...slot, lectureGroupNumber: groupNumber, tutorialNumber })),
            labSlots: ownSlots
                .filter((slot) => slot.type === "Lab")
                .map((slot) => ({ ...slot, lectureGroupNumber: groupNumber, tutorialNumber })),
        });
    }
    return [...groups.values()];
}

const courseOfferingSchema = new mongoose.Schema<ICourseOffering>(
    {
        course: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
        term: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
        assignedInstructors: {
            type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
            default: [],
        },
        eligibleGroups: { type: [[mongoose.Schema.Types.Mixed]], default: [] },
        isPublished: { type: Boolean, default: false },
        groups: {
            type: [groupSchema],
            default: [],
            validate: {
                validator(groups: IOfferingGroup[]) {
                    const groupNumbers = groups.map((group) => group.groupNumber);
                    const tutorialNumbers = groups.flatMap((group) =>
                        group.tutorials.map((tutorial) => tutorial.tutorialNumber),
                    );
                    return (
                        groups.length > 0 &&
                        new Set(groupNumbers).size === groupNumbers.length &&
                        new Set(tutorialNumbers).size === tutorialNumbers.length
                    );
                },
                message: "Offering groups and tutorial numbers must be unique.",
            },
        },
        electiveSeats: {
            type: new mongoose.Schema<IElectiveSeats>(
                {
                    capacity: { type: Number, required: true, min: 0 },
                    taken: { type: Number, required: true, min: 0, default: 0 },
                    priority: { type: Boolean, required: true, default: false },
                    targetEnrollment: { type: Number, required: true, min: 0, default: 0 },
                },
                { _id: false },
            ),
            required: false,
        },
    },
    { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

courseOfferingSchema
    .virtual("slots")
    .get(function () {
        return getAllOfferingSessions(this);
    })
    .set(function (slots: ICourseOfferingSlot[]) {
        if ((!this.groups || this.groups.length === 0) && Array.isArray(slots)) {
            this.groups = groupsFromLegacySlots(slots);
        }
    });

courseOfferingSchema.index({ term: 1, course: 1 }, { unique: true });

export const CourseOffering = mongoose.model<ICourseOffering>(
    "CourseOffering",
    courseOfferingSchema,
);
