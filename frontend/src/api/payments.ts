import { API_BASE_URL, apiRequest, ApiError } from "./client.ts";

export async function downloadPaymentDocument(paymentId: string, deferred: boolean) {
    const response = await fetch(
        `${API_BASE_URL}/payments/${encodeURIComponent(paymentId)}/document`,
        { credentials: "include" },
    );
    if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new ApiError(response.status, body?.error ?? "Unable to download payment document.");
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `extra-hours-${deferred ? "deferred-confirmation" : "receipt"}-${paymentId}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface ApprovedPaymentRequest {
    _id: string;
    totalHours: number;
    totalCost: number;
    settlementOption?: string;
    settlementStatus?: string;
    activatedAt?: string;
    activationIssue?: string;
    paymentId?: string;
    term: { name: string } | string;
    courses: {
        course:
            { _id: string; courseCode: string; courseName: string; creditHours: number } | string;
        hours: number;
        pricePerHour: number;
        subtotal: number;
        isRepeated: boolean;
    }[];
}
export interface FinancialRecord {
    reversal?: { kind: string; amountCents: number; reason: string; reversedAt: string };
    _id: string;
    request: string;
    method: "Wallet" | "Paymob" | "Deferred";
    status: "Pending" | "Paid" | "Deferred" | "Failed" | "Cancelled";
    amountCents: number;
    reference: string;
    gatewayTransactionId?: string;
    reviewIssue?: string;
    active: boolean;
    createdAt: string;
    settledAt?: string;
    installment?: { _id: string; label: string; dueAt: string };
}
export interface PaymentsPage {
    requests: ApprovedPaymentRequest[];
    records: FinancialRecord[];
    walletBalance: number;
    nextInstallment: {
        _id: string;
        label: string;
        dueAt: string;
        outstandingExtraHoursCents: number;
        confirmedExtraHoursCharges: number;
    } | null;
    paymobAvailable: boolean;
    openGatewayRequestIds: string[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
}
export const reconcilePayments = () =>
    apiRequest<{ checked: boolean; message?: string }>("/payments/reconcile", { method: "POST" });
export const getPayments = (page = 1, pageSize = 8) =>
    apiRequest<PaymentsPage>(`/payments/me?page=${page}&pageSize=${pageSize}`);
export const retryPaymentActivation = (requestId: string) =>
    apiRequest<{ message: string }>(`/payments/${encodeURIComponent(requestId)}/activate`, {
        method: "POST",
    });
export function settleExtraHours(
    requestId: string,
    method: "Wallet" | "Paymob" | "Deferred",
    phone?: string,
) {
    return apiRequest<{ checkoutUrl?: string; message?: string }>(
        `/payments/${encodeURIComponent(requestId)}/settle`,
        {
            method: "POST",
            body:
                method === "Paymob"
                    ? { method, phone }
                    : method === "Deferred"
                      ? { method, confirm: true }
                      : { method },
        },
    );
}
