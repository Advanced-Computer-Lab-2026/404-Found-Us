import type { Types } from "mongoose";
import { User } from "../../modules/users/User.js";
import { WalletTransaction } from "../../modules/wallet/WalletTransaction.js";

interface SeedEntry {
    source: "refund" | "payment";
    amount: number;
    occurredAt: Date;
    reference: string;
    referenceKind: "request" | "payment";
    balanceAfter: number;
}

function at(iso: string): Date {
    return new Date(iso);
}

const advisingHistory: SeedEntry[] = [
    {
        source: "refund",
        amount: 350,
        occurredAt: at("2026-01-15T09:20:00.000Z"),
        reference: "REQ-EH-2201",
        referenceKind: "request",
        balanceAfter: 350,
    },
    {
        source: "payment",
        amount: 200,
        occurredAt: at("2026-02-03T11:05:00.000Z"),
        reference: "PAY-2026-0318",
        referenceKind: "payment",
        balanceAfter: 150,
    },
    {
        source: "payment",
        amount: 75,
        occurredAt: at("2026-03-12T14:40:00.000Z"),
        reference: "PAY-2026-0491",
        referenceKind: "payment",
        balanceAfter: 75,
    },
    {
        source: "refund",
        amount: 75,
        occurredAt: at("2026-04-02T08:15:00.000Z"),
        reference: "REQ-SC-118",
        referenceKind: "request",
        balanceAfter: 150,
    },
    {
        source: "payment",
        amount: 90,
        occurredAt: at("2026-05-20T16:00:00.000Z"),
        reference: "PAY-2026-0610",
        referenceKind: "payment",
        balanceAfter: 60,
    },
];

export async function seedWallets(input: {
    advisingStudentId: Types.ObjectId;
    extraUserIds?: Types.ObjectId[];
}): Promise<void> {
    if (input.extraUserIds?.length) {
        await WalletTransaction.deleteMany({ userId: { $in: input.extraUserIds } });
        await User.updateMany(
            { _id: { $in: input.extraUserIds } },
            { $set: { "student.walletBalance": 0 } },
        );
    }

    await WalletTransaction.deleteMany({ userId: input.advisingStudentId });
    await WalletTransaction.insertMany(
        advisingHistory.map((entry) => ({
            userId: input.advisingStudentId,
            ...entry,
        })),
    );

    const latest = advisingHistory[advisingHistory.length - 1];
    await User.updateOne(
        { _id: input.advisingStudentId },
        { $set: { "student.walletBalance": latest?.balanceAfter ?? 0 } },
    );
}
