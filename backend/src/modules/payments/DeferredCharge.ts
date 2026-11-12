import mongoose, { type HydratedDocument } from "mongoose";

export const DEFERRED_CHARGE_STATUSES = ["outstanding", "settled", "cancelled"] as const;
export type DeferredChargeStatus = (typeof DEFERRED_CHARGE_STATUSES)[number];

// Req 92: an amount added to the student's next university installment instead of
// being paid now. There is no installment model in the project, so the installment
// is identified by a label and an optional due date until one exists.
export interface IDeferredCharge {
    userId: mongoose.Types.ObjectId;
    requestId: mongoose.Types.ObjectId;
    amount: number;
    currency: string;
    status: DeferredChargeStatus;
    reference: string;
    installmentLabel: string;
    installmentDueDate?: Date;
    confirmedAt: Date;
}

export type DeferredChargeDocument = HydratedDocument<IDeferredCharge>;

const deferredChargeSchema = new mongoose.Schema<IDeferredCharge>(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        // One deferred charge per request; the unique index also blocks double confirmation.
        requestId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
        amount: { type: Number, required: true, min: 0.01 },
        currency: { type: String, required: true, default: "EGP" },
        status: { type: String, required: true, enum: DEFERRED_CHARGE_STATUSES, default: "outstanding" },
        reference: { type: String, required: true, unique: true },
        installmentLabel: { type: String, required: true, default: "Next university installment" },
        installmentDueDate: { type: Date },
        confirmedAt: { type: Date, required: true, default: Date.now },
    },
    { timestamps: true },
);

export const DeferredCharge = mongoose.model<IDeferredCharge>("DeferredCharge", deferredChargeSchema);
