import mongoose, { type HydratedDocument } from "mongoose";

export const WALLET_SOURCES = ["refund", "payment"] as const;
export type WalletSource = (typeof WALLET_SOURCES)[number];

export const WALLET_REFERENCE_KINDS = ["request", "payment"] as const;
export type WalletReferenceKind = (typeof WALLET_REFERENCE_KINDS)[number];

export interface IWalletTransaction {
    userId: mongoose.Types.ObjectId;
    source: WalletSource;
    amount: number;
    occurredAt: Date;
    reference: string;
    referenceKind: WalletReferenceKind;
    requestId?: mongoose.Types.ObjectId;
    paymentId?: mongoose.Types.ObjectId;
    balanceAfter: number;
}

export type WalletTransactionDocument = HydratedDocument<IWalletTransaction>;

const walletTransactionSchema = new mongoose.Schema<IWalletTransaction>(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        source: {
            type: String,
            required: true,
            enum: WALLET_SOURCES,
        },
        amount: {
            type: Number,
            required: true,
            min: 0.01,
        },
        occurredAt: {
            type: Date,
            required: true,
            default: Date.now,
        },
        reference: {
            type: String,
            required: true,
            trim: true,
        },
        referenceKind: {
            type: String,
            required: true,
            enum: WALLET_REFERENCE_KINDS,
        },
        requestId: {
            type: mongoose.Schema.Types.ObjectId,
        },
        paymentId: {
            type: mongoose.Schema.Types.ObjectId,
        },
        balanceAfter: {
            type: Number,
            required: true,
            min: 0,
        },
    },
    { timestamps: true },
);

walletTransactionSchema.index({ userId: 1, occurredAt: -1, _id: -1 });
walletTransactionSchema.index({ userId: 1, reference: 1 }, { unique: true });

export const WalletTransaction = mongoose.model<IWalletTransaction>(
    "WalletTransaction",
    walletTransactionSchema,
);
