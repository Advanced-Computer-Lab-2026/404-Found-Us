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
