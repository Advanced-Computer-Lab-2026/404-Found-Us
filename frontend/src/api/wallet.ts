import { apiRequest } from "./client.ts";

export type WalletEntryType = "credit" | "debit";
export type WalletSource = "refund" | "payment";
export type WalletReferenceKind = "request" | "payment";

export interface WalletTransaction {
    id: string;
    /** What the money was for, in words: "Extra hours · CSEN 401 (4 h)". */
    description: string;
    termName: string | null;
    type: WalletEntryType;
    source: WalletSource;
    amount: number;
    date: string;
    reference: string;
    referenceKind: WalletReferenceKind;
    requestId: string | null;
    paymentId: string | null;
    balanceAfter: number;
}

export interface WalletPage {
    balance: number;
    currency: string;
    transactions: WalletTransaction[];
    pagination: {
        page: number;
        pageSize: number;
        total: number;
        totalPages: number;
    };
}

export function getWallet(page = 1, pageSize = 8): Promise<WalletPage> {
    return apiRequest(`/wallet?page=${page}&pageSize=${pageSize}`);
}
