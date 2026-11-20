import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
    {
        student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        request: { type: mongoose.Schema.Types.ObjectId, ref: "ExtraHoursRequest", required: true },
        method: { type: String, enum: ["Wallet", "Paymob", "Deferred"], required: true },
        status: {
            type: String,
            enum: ["Pending", "Paid", "Deferred", "Failed", "Cancelled"],
            required: true,
        },
        amountCents: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
        currency: { type: String, enum: ["EGP"], default: "EGP" },
        reference: { type: String, required: true, unique: true },
        active: { type: Boolean, default: true },
        gatewayOrderId: String,
        nextInquiryAt: Date,
        gatewayTransactionId: String,
        reviewIssue: String,
        checkoutUrl: { type: String, select: false },
        installment: { type: mongoose.Schema.Types.ObjectId, ref: "StudentInstallment" },
        settledAt: Date,
        reversal: {
            kind: { type: String, enum: ["Wallet Refund", "Deferred Cancellation"] },
            amountCents: Number,
            reason: String,
            actor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
            reversedAt: Date,
        },
    },
    { timestamps: true },
);
paymentSchema.index({ request: 1 }, { unique: true, partialFilterExpression: { active: true } });
paymentSchema.index({ gatewayOrderId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ gatewayTransactionId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ student: 1, createdAt: -1 });
export const PaymentRecord = mongoose.model("PaymentRecord", paymentSchema);

export const PaymentCallbackEvent = mongoose.model(
    "PaymentCallbackEvent",
    new mongoose.Schema(
        {
            transactionId: { type: String, required: true, unique: true },
            payment: { type: mongoose.Schema.Types.ObjectId, required: true },
            status: { type: String, required: true },
        },
        { timestamps: true },
    ),
);

const installmentSchema = new mongoose.Schema(
    {
        student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        label: { type: String, required: true },
        dueAt: { type: Date, required: true },
        status: { type: String, enum: ["Unpaid", "Paid"], default: "Unpaid" },
    },
    { timestamps: true },
);
export const StudentInstallment = mongoose.model("StudentInstallment", installmentSchema);

const chargeSchema = new mongoose.Schema(
    {
        student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        request: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "ExtraHoursRequest",
            required: true,
            unique: true,
        },
        payment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "PaymentRecord",
            required: true,
            unique: true,
        },
        installment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StudentInstallment",
            required: true,
        },
        amountCents: { type: Number, required: true, min: 1 },
        status: {
            type: String,
            enum: ["Outstanding", "Paid", "Cancelled"],
            default: "Outstanding",
        },
    },
    { timestamps: true },
);
export const DeferredCharge = mongoose.model("DeferredCharge", chargeSchema);
