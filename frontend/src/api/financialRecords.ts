import { apiRequest } from "./client.ts";

export type FinancialRecordStatus =
    | "Pending"
    | "Paid"
    | "Deferred"
    | "Failed"
    | "Cancelled"
    | "Refunded"
    | "Deferred Charge Cancelled";

export interface FinancialRecordRow {
    _id: string;
    student: { _id: string; fullName: string; studentId: string | null } | null;
    requestId: string;
    amountCents: number;
    method: "Wallet" | "Paymob" | "Deferred";
    settlementOption: "Pay Now" | "Next Installment";
    referenceKind: "Transaction" | "Deferred charge";
    reference: string;
    paymentReference: string;
    relevantDate: string;
    status: FinancialRecordStatus;
}

export interface FinancialRecordsPage {
    records: FinancialRecordRow[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

// Req 98: Coordinator / Administrator view a list of extra-hours financial records.
export const getFinancialRecords = (page = 1) =>
    apiRequest<FinancialRecordsPage>(`/financial-records?page=${page}&pageSize=10`);