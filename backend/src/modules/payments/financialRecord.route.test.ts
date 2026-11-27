import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";

import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { PaymentRecord, DeferredCharge } from "./PaymentRecord.js";

const PASSWORD = "Password123!";

describe("Financial records (Req 98, 100, 101, 102)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let paidId: string;
    let deferredId: string;
    let pendingRequestPaymentId: string;
    let chargeId: string;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);

        await User.create({
            email: "admin@guc.edu.eg",
            password,
            fullName: "Adam Administrator",
            role: "Administrator",
        });
        const student = await User.create({
            email: "sara@student.guc.edu.eg",
            password,
            fullName: "Sara Student",
            role: "Advising Student",
            student: {
                studentId: "64-12345",
                studentType: "Advising",
                major: "CS",
                currentSemester: 6,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Draft", updatedAt: new Date() },
            },
        });

        // Raw inserts: these tests need the records' fields, not a full request flow.
        const requestOf = async (status: string) =>
            (
                await ExtraHoursRequest.collection.insertOne({
                    student: student._id,
                    advisor: new mongoose.Types.ObjectId(),
                    term: new mongoose.Types.ObjectId(),
                    courses: [],
                    totalHours: 3,
                    totalCost: 2400,
                    status,
                    history: [],
                })
            ).insertedId;

        // Paid by wallet at 23:30 UTC on 26 Nov: already 27 Nov in Cairo (UTC+2).
        const paid = await PaymentRecord.create({
            student: student._id,
            request: await requestOf("Approved"),
            method: "Wallet",
            status: "Paid",
            amountCents: 240000,
            reference: "PAY-PAID-1",
            settledAt: new Date("2026-11-26T23:30:00.000Z"),
        });
        paidId = String(paid._id);

        const deferred = await PaymentRecord.create({
            student: student._id,
            request: await requestOf("Approved"),
            method: "Deferred",
            status: "Deferred",
            amountCents: 80000,
            reference: "PAY-DEF-1",
            settledAt: new Date("2026-11-20T10:00:00.000Z"),
        });
        deferredId = String(deferred._id);
        const charge = await DeferredCharge.collection.insertOne({
            payment: deferred._id,
            student: student._id,
            status: "Outstanding",
        });
        chargeId = String(charge.insertedId);

        // A payment whose request is still pending cannot be reversed.
        const pending = await PaymentRecord.create({
            student: student._id,
            request: await requestOf("Pending"),
            method: "Paymob",
            status: "Paid",
            amountCents: 100000,
            reference: "PAY-PENDING-1",
            gatewayTransactionId: "TXN-999",
            settledAt: new Date("2026-11-10T10:00:00.000Z"),
        });
        pendingRequestPaymentId = String(pending._id);
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    async function admin() {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email: "admin@guc.edu.eg", password: PASSWORD });
        return agent;
    }

    it("filters by the day the viewer sees, in their time zone", async () => {
        const agent = await admin();

        const cairo = await agent.get(
            "/api/financial-records?from=2026-11-27&to=2026-11-27&timeZone=Africa/Cairo",
        );
        expect(cairo.status).toBe(200);
        expect(cairo.body.records.map((r: { _id: string }) => r._id)).toEqual([paidId]);

        // Without a zone the day stays a UTC day, as before.
        const utc = await agent.get("/api/financial-records?from=2026-11-26&to=2026-11-26");
        expect(utc.body.records.map((r: { _id: string }) => r._id)).toEqual([paidId]);

        // A date range
        const range = await agent.get(
            "/api/financial-records?from=2026-11-15&to=2026-11-30&timeZone=Africa/Cairo",
        );
        expect(range.body.records.map((r: { _id: string }) => r._id).sort()).toEqual(
            [paidId, deferredId].sort(),
        );
    });

    it("shows the request and the transaction or deferred-charge reference (Req 98)", async () => {
        const agent = await admin();
        const res = await agent.get("/api/financial-records");
        const byId = new Map(
            res.body.records.map((r: { _id: string }) => [r._id, r] as const),
        ) as Map<string, Record<string, string>>;

        expect(byId.get(deferredId)).toMatchObject({
            settlementOption: "Next Installment",
            referenceKind: "Deferred charge",
            reference: chargeId,
        });
        expect(byId.get(pendingRequestPaymentId)).toMatchObject({
            settlementOption: "Pay Now",
            referenceKind: "Transaction",
            reference: "TXN-999",
        });
        expect(byId.get(paidId)?.requestId).toMatch(/^[0-9a-f]{24}$/);
    });

    it("says whether a record can be refunded or cancelled (Req 102)", async () => {
        const agent = await admin();

        const paid = await agent.get(`/api/financial-records/${paidId}`);
        expect(paid.status).toBe(200);
        expect(paid.body.record).toMatchObject({ reversible: true, reversalBlock: null });

        const deferred = await agent.get(`/api/financial-records/${deferredId}`);
        expect(deferred.body.record).toMatchObject({
            reversible: true,
            reference: chargeId,
            settlementOption: "Next Installment",
        });

        const pending = await agent.get(`/api/financial-records/${pendingRequestPaymentId}`);
        expect(pending.body.record.reversible).toBe(false);
        expect(pending.body.record.reversalBlock).toMatch(/approved or cancelled/);
    });
});
