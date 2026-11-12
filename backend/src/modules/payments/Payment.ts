import mongoose, { type HydratedDocument } from "mongoose";

export const PAYMENT_METHODS = ["wallet", "gateway"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ["pending", "succeeded", "failed", "cancelled"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

// Deliberately holds no card data: only Stripe identifiers and our own bookkeeping.
export interface IPayment {
    userId: mongoose.Types.ObjectId;
    requestId: mongoose.Types.ObjectId;
    method: PaymentMethod;
    amount: number;
    currency: string;
    status: PaymentStatus;
    transactionReference: string;
    stripeSessionId?: string;
    stripePaymentIntentId?: string;
    failureReason?: string;
    paidAt?: Date;
}

export type PaymentDocument = HydratedDocument<IPayment>;

const paymentSchema = new mongoose.Schema<IPayment>(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        requestId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
        method: { type: String, required: true, enum: PAYMENT_METHODS },
        amount: { type: Number, required: true, min: 0.01 },
        currency: { type: String, required: true, default: "EGP" },
        status: { type: String, required: true, enum: PAYMENT_STATUSES, default: "pending" },
        transactionReference: { type: String, required: true, unique: true },
        stripeSessionId: { type: String, index: true, sparse: true },
        stripePaymentIntentId: { type: String },
        failureReason: { type: String },
        paidAt: { type: Date },
    },
    { timestamps: true },
);

export const Payment = mongoose.model<IPayment>("Payment", paymentSchema);
