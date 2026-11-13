import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { callbackSignature, verifyPaymobCallback } from "./paymob.js";
import { env } from "../../config/env.js";

describe("Paymob callback signatures", () => {
    const transaction = {
        amount_cents: 100,
        created_at: "2020-03-25T18:39:44.719228",
        currency: "EGP",
        error_occured: false,
        has_parent_transaction: false,
        id: 2556706,
        integration_id: 6741,
        is_3d_secure: true,
        is_auth: false,
        is_capture: false,
        is_refunded: false,
        is_standalone_payment: true,
        is_voided: false,
        order: { id: 4778239 },
        owner: 4705,
        pending: false,
        source_data: { pan: "2346", sub_type: "MasterCard", type: "card" },
        success: true,
    };
    it("uses the documented order, nested keys and boolean representation", () => {
        const message =
            "1002020-03-25T18:39:44.719228EGPfalsefalse25567066741truefalsefalsefalsetruefalse47782394705false2346MasterCardcardtrue";
        expect(callbackSignature(transaction, "test-secret")).toBe(
            createHmac("sha512", "test-secret").update(message).digest("hex"),
        );
    });
    it("rejects missing, malformed and tampered signatures", () => {
        env.PAYMOB_HMAC_SECRET = "test-secret";
        const signature = callbackSignature(transaction, "test-secret");
        expect(verifyPaymobCallback(transaction, signature)).toBe(true);
        expect(verifyPaymobCallback({ ...transaction, amount_cents: 200 }, signature)).toBe(false);
        expect(verifyPaymobCallback(transaction, undefined)).toBe(false);
        expect(verifyPaymobCallback(transaction, "bad")).toBe(false);
        expect(verifyPaymobCallback({}, signature)).toBe(false);
    });
});
