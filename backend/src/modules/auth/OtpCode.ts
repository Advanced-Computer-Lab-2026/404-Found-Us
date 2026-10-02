import mongoose, { type HydratedDocument } from "mongoose";

export interface IOtpCode {
    userId: mongoose.Types.ObjectId;
    codeHash: string;
    expiresAt: Date;
    attempts: number;
    usedAt?: Date;
    createdAt: Date;
}

export type OtpCodeDocument = HydratedDocument<IOtpCode>;

const otpCodeSchema = new mongoose.Schema<IOtpCode>(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        codeHash: {
            type: String,
            required: true,
        },
        expiresAt: {
            type: Date,
            required: true,
            index: { expires: 0 },
        },
        attempts: {
            type: Number,
            default: 0,
        },
        usedAt: {
            type: Date,
        },
    },
    { timestamps: true },
);

export const OtpCode = mongoose.model<IOtpCode>("OtpCode", otpCodeSchema);
