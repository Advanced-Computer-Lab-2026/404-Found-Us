import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env.js";
import { z } from "zod";

export const PAYMOB_HMAC_FIELDS = [
    "amount_cents",
    "created_at",
    "currency",
    "error_occured",
    "has_parent_transaction",
    "id",
    "integration_id",
    "is_3d_secure",
    "is_auth",
    "is_capture",
    "is_refunded",
    "is_standalone_payment",
    "is_voided",
    "order.id",
    "owner",
    "pending",
    "source_data.pan",
    "source_data.sub_type",
    "source_data.type",
    "success",
];

export function callbackSignature(transaction: Record<string, unknown>, secret: string) {
    const message = PAYMOB_HMAC_FIELDS.map((field) => {
        const value = field
            .split(".")
            .reduce<unknown>(
                (data, key) =>
                    data && typeof data === "object"
                        ? (data as Record<string, unknown>)[key]
                        : undefined,
                transaction,
            );
        if (value === undefined || value === null || typeof value === "object")
            throw new Error("Incomplete transaction signature fields");
        return String(value);
    }).join("");
    return createHmac("sha512", secret).update(message).digest("hex");
}

export function verifyPaymobCallback(transaction: Record<string, unknown>, signature: unknown) {
    if (
        !env.PAYMOB_HMAC_SECRET ||
        typeof signature !== "string" ||
        !/^[a-f0-9]{128}$/i.test(signature)
    )
        return false;
    try {
        const expected = Buffer.from(callbackSignature(transaction, env.PAYMOB_HMAC_SECRET), "hex");
        return timingSafeEqual(expected, Buffer.from(signature, "hex"));
    } catch {
        return false;
    }
}

export function paymobConfigured() {
    return Boolean(
        /^(egy_)?sk_test_/.test(env.PAYMOB_SECRET_KEY ?? "") &&
        /^(egy_)?pk_test_/.test(env.PAYMOB_PUBLIC_KEY ?? "") &&
        env.PAYMOB_INTEGRATION_ID &&
        env.PAYMOB_HMAC_SECRET,
    );
}

export class PaymobCreationError extends Error {
    constructor(public definitive: boolean) {
        super(
            "Paymob checkout could not be created. Please refresh payment status before trying again.",
        );
    }
}

export const paymobTransactionSchema = z.object({
    id: z.number().int().positive(),
    amount_cents: z.number().int().positive(),
    currency: z.literal("EGP"),
    integration_id: z.number().int(),
    pending: z.boolean(),
    success: z.boolean(),
    error_occured: z.boolean(),
    is_auth: z.boolean(),
    is_refunded: z.boolean(),
    is_voided: z.boolean(),
    is_live: z.literal(false),
    order: z.object({ id: z.number().int().positive() }),
});

export async function inquirePaymobOrder(orderId: string) {
    if (!env.PAYMOB_API_KEY)
        throw new Error("Payment verification needs PAYMOB_API_KEY or a working callback URL.");
    const auth = await fetch("https://accept.paymob.com/api/auth/tokens", {
        method: "POST",
        signal: AbortSignal.timeout(8000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: env.PAYMOB_API_KEY }),
    });
    if (!auth.ok) throw new Error("Paymob could not authenticate the payment-status inquiry.");
    const credentials = z.object({ token: z.string().min(1) }).safeParse(await auth.json());
    if (!credentials.success) throw new Error("Paymob did not provide a payment-status token.");
    const response = await fetch(
        "https://accept.paymob.com/api/ecommerce/orders/transaction_inquiry",
        {
            method: "POST",
            signal: AbortSignal.timeout(8000),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ auth_token: credentials.data.token, order_id: orderId }),
        },
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("Paymob could not verify the payment status yet.");
    const parsed = paymobTransactionSchema.safeParse(await response.json());
    if (
        !parsed.success ||
        String(parsed.data.order.id) !== orderId ||
        parsed.data.integration_id !== env.PAYMOB_INTEGRATION_ID
    )
        throw new Error("Paymob returned a transaction that does not match this sandbox order.");
    return parsed.data;
}

export async function createPaymobCheckout(input: {
    reference: string;
    amountCents: number;
    fullName: string;
    email: string;
    phone: string;
}) {
    if (!paymobConfigured()) throw new PaymobCreationError(true);
    const parts = input.fullName.trim().split(/\s+/);
    let response: Response;
    try {
        response = await fetch("https://accept.paymob.com/v1/intention/", {
            method: "POST",
            signal: AbortSignal.timeout(20000),
            headers: {
                Authorization: `Token ${env.PAYMOB_SECRET_KEY}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                amount: input.amountCents,
                currency: "EGP",
                payment_methods: [env.PAYMOB_INTEGRATION_ID],
                items: [
                    { name: "Approved extra credit hours", amount: input.amountCents, quantity: 1 },
                ],
                billing_data: {
                    first_name: parts[0],
                    last_name: parts.slice(1).join(" ") || parts[0],
                    email: input.email,
                    phone_number: input.phone,
                    country: "EGY",
                    city: "Cairo",
                    state: "Cairo",
                    street: "NA",
                    building: "NA",
                    floor: "NA",
                    apartment: "NA",
                },
                special_reference: input.reference,
                expiration: 3600,
                notification_url: env.PAYMOB_NOTIFICATION_URL,
                redirection_url: `${env.CLIENT_URL || "http://localhost:5173"}/wallet?paymentReturn=1`,
            }),
        });
    } catch {
        throw new PaymobCreationError(false);
    }
    if (!response.ok)
        throw new PaymobCreationError(response.status >= 400 && response.status < 500);
    const data = (await response.json()) as { client_secret?: string; intention_order_id?: number };
    if (!data.client_secret || !data.intention_order_id) throw new PaymobCreationError(false);
    const url = new URL("https://accept.paymob.com/unifiedcheckout/");
    url.searchParams.set("publicKey", env.PAYMOB_PUBLIC_KEY!);
    url.searchParams.set("clientSecret", data.client_secret);
    return { orderId: String(data.intention_order_id), checkoutUrl: url.toString() };
}
