import Stripe from "stripe";
import { env } from "../../config/env.js";

let client: Stripe | null = null;

export function getStripe(): Stripe {
    if (!env.STRIPE_SECRET_KEY) {
        throw new Error("STRIPE_SECRET_KEY is not configured");
    }
    // Refuse live keys: this project only uses the Stripe sandbox (Req 91).
    if (!env.STRIPE_SECRET_KEY.startsWith("sk_test_") && !env.STRIPE_SECRET_KEY.startsWith("rk_test_")) {
        throw new Error("STRIPE_SECRET_KEY must be a test-mode key");
    }
    client ??= new Stripe(env.STRIPE_SECRET_KEY);
    return client;
}

export function stripeConfigured(): boolean {
    return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
}

// definitive = Stripe rejected the request itself, so no session exists and the attempt can be failed.
export class StripeCreationError extends Error {
    constructor(public definitive: boolean) {
        super("Stripe did not create a checkout session");
    }
}

// Hosted Stripe Checkout (sandbox): card data is entered on Stripe's page and never reaches us.
export async function createStripeCheckout(input: {
    reference: string;
    amountCents: number;
    email: string;
}): Promise<{ sessionId: string; checkoutUrl: string }> {
    const base = env.CLIENT_URL || "http://localhost:5173";
    try {
        const session = await getStripe().checkout.sessions.create(
            {
                mode: "payment",
                client_reference_id: input.reference,
                customer_email: input.email,
                line_items: [
                    {
                        quantity: 1,
                        price_data: {
                            currency: "egp",
                            unit_amount: input.amountCents,
                            product_data: { name: "Approved extra credit hours" },
                        },
                    },
                ],
                expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
                success_url: `${base}/wallet?paymentReturn=1`,
                cancel_url: `${base}/wallet?paymentReturn=cancelled`,
            },
            { idempotencyKey: `checkout-${input.reference}` },
        );
        if (!session.url) throw new StripeCreationError(false);
        return { sessionId: session.id, checkoutUrl: session.url };
    } catch (error) {
        if (error instanceof StripeCreationError) throw error;
        const type = (error as { type?: string }).type;
        throw new StripeCreationError(type === "StripeInvalidRequestError");
    }
}

export type StripeOutcome =
    | { pending: true }
    | { pending: false; transactionId: string; amountCents: number; outcome: "Paid" | "Failed" | "Cancelled" };

// Maps a Checkout Session to the outcome the payment service understands.
export function sessionOutcome(session: Stripe.Checkout.Session): StripeOutcome {
    if (session.status === "complete" && session.payment_status === "paid") {
        const intent = typeof session.payment_intent === "string" ? session.payment_intent : session.id;
        return { pending: false, transactionId: intent, amountCents: session.amount_total ?? 0, outcome: "Paid" };
    }
    if (session.status === "expired")
        return { pending: false, transactionId: session.id, amountCents: session.amount_total ?? 0, outcome: "Cancelled" };
    return { pending: true };
}
