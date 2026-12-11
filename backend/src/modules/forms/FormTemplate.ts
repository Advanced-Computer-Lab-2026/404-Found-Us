import mongoose from "mongoose";
import type { FormQuestion } from "@404-found-us/shared";
import { questionSchema } from "./Form.js";

export interface IFormTemplate {
    ownerId: mongoose.Types.ObjectId;
    title: string;
    description: string;
    questions: FormQuestion[];
    allowEdit: boolean;
    allowMultiple: boolean;
    createdAt: Date;
}

const formTemplateSchema = new mongoose.Schema<IFormTemplate>(
    {
        ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        title: { type: String, required: true },
        description: { type: String, default: "" },
        questions: { type: [questionSchema], default: [] },
        allowEdit: { type: Boolean, default: false },
        allowMultiple: { type: Boolean, default: false },
    },
    { timestamps: true },
);

export const FormTemplate = mongoose.model<IFormTemplate>("FormTemplate", formTemplateSchema);
