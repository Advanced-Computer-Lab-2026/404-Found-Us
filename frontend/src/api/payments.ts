import { apiRequest } from "./client.ts";

export type PaymentMethod = "wallet" | "gateway";
export type PaymentStatus = "pending" | "succeeded" | "failed" | "cancelled";

export interface PaymentRecord {
    id: string;
    requestId: string;
    method: PaymentMethod;
    amount: number;
    currency: string;
    status: PaymentStatus;
    transactionReference: string;
    paidAt: string | null;
    createdAt: string;
}

export interface PaymentsPage {
    payments: PaymentRecord[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export function getPayments(page = 1, pageSize = 8): Promise<PaymentsPage> {
    return apiRequest(`/payments?page=${page}&pageSize=${pageSize}`);
}

export interface CheckoutStart {
    paymentId: string;
    transactionReference: string;
    checkoutUrl: string | null;
}

// Starts a Stripe Checkout session for an approved request; the amount is decided
// by the server from the stored request.
export function startCheckout(requestId: string): Promise<CheckoutStart> {
    return apiRequest("/payments/checkout", { method: "POST", body: { requestId } });
}
