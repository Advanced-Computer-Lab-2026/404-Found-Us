import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { QUESTION_TYPES, type FormAudience, type FormQuestion } from "@404-found-us/shared";

export const FORM_STATUSES = ["Draft", "Published", "Closed"] as const;
export type FormStatus = (typeof FORM_STATUSES)[number];

export interface IForm {
    /** What a shared link carries, so links do not expose database ids. */
    publicId: string;
    ownerId: mongoose.Types.ObjectId;
    title: string;
    description: string;
    questions: FormQuestion[];
    status: FormStatus;
    audience?: FormAudience | null;
    closesAt?: Date;
    allowEdit: boolean;
    allowMultiple: boolean;
    rewardPoints: number;
    /** Changes only when questions, audience or response rules change. */
    structureVersion: number;
    createdAt: Date;
    updatedAt: Date;
}

export const questionSchema = new mongoose.Schema<FormQuestion>(
    {
        id: { type: String, required: true },
        type: { type: String, enum: QUESTION_TYPES, required: true },
        label: { type: String, required: true },
        required: { type: Boolean, default: false },
        options: { type: [String], default: [] },
        teamSize: {
            type: new mongoose.Schema({ min: Number, max: Number }, { _id: false }),
            default: undefined,
        },
    },
    { _id: false },
);

const formSchema = new mongoose.Schema<IForm>(
    {
        publicId: { type: String, required: true, unique: true, default: () => randomUUID() },
        ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        title: { type: String, required: true },
        description: { type: String, default: "" },
        questions: { type: [questionSchema], default: [] },
        status: { type: String, enum: FORM_STATUSES, default: "Draft", required: true },
        // Shape is enforced by audienceSchema before it is stored.
        audience: { type: mongoose.Schema.Types.Mixed, default: null },
        closesAt: { type: Date },
        allowEdit: { type: Boolean, default: false },
        allowMultiple: { type: Boolean, default: false },
        rewardPoints: {
            type: Number,
            default: 0,
            validate: (value: number) => Number.isSafeInteger(value) && value >= 0,
        },
        structureVersion: { type: Number, default: 0 },
    },
    { timestamps: true },
);

export const Form = mongoose.model<IForm>("Form", formSchema);

/** A form stops taking answers when it is closed by hand or its date passes. */
export function isClosed(form: Pick<IForm, "status" | "closesAt">, now = new Date()): boolean {
    return form.status === "Closed" || (form.closesAt !== undefined && form.closesAt <= now);
}

/** A stored question as plain data, for responses. */
export function toQuestion({ id, type, label, required, options, teamSize }: FormQuestion) {
    return {
        id,
        type,
        label,
        required,
        options: [...options],
        ...(teamSize?.min ? { teamSize: { min: teamSize.min, max: teamSize.max } } : {}),
    };
}
