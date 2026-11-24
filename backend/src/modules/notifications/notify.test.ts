import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User, type UserDocument } from "../users/User.js";
import { Notification } from "./Notification.js";
import { formatEgp, notify, notifyCoordinators } from "./notify.js";

describe("notify helper (Req 117, 119, 120)", () => {
    let replSet: MongoMemoryReplSet;
    let advisor: UserDocument;
    let coordinators: UserDocument[];

    beforeAll(async () => {
        ({ replSet } = await startTestServer());
        const password = await hashSecret("Password123!");
        advisor = await User.create({
            email: "notify.advisor@guc.edu.eg",
            password,
            fullName: "Notify Advisor",
            role: "Advisor",
        });
        coordinators = await User.create([
            { email: "notify.c1@guc.edu.eg", password, fullName: "Coordinator One", role: "Coordinator" },
            { email: "notify.c2@guc.edu.eg", password, fullName: "Coordinator Two", role: "Coordinator" },
            {
                email: "notify.c3@guc.edu.eg",
                password,
                fullName: "Former Coordinator",
                role: "Coordinator",
                isActive: false,
            },
        ]);
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("stores one unread notification and ignores a repeat of the same event", async () => {
        const message = {
            type: "REQUEST" as const,
            title: "Something happened",
            body: "Details",
            link: { kind: "thing", id: "1" },
            event: "thing-happened:1",
        };
        await notify(advisor._id, message);
        await notify([advisor._id, advisor._id.toString()], { ...message, body: "Changed" });

        const stored = await Notification.find({ userId: advisor._id });
        expect(stored).toHaveLength(1);
        expect(stored[0]).toMatchObject({
            type: "REQUEST",
            title: "Something happened",
            body: "Details",
            isRead: false,
            dedupeKey: `thing-happened:1:${advisor._id.toString()}`,
        });
        expect(stored[0]!.link).toMatchObject({ kind: "thing", id: "1" });
    });

    it("notifies every active Coordinator and nobody else", async () => {
        await notifyCoordinators({
            type: "REQUEST",
            title: "Needs a decision",
            body: "Details",
            event: "needs-decision:1",
        });

        const recipients = (await Notification.find({ title: "Needs a decision" }))
            .map((note) => note.userId.toString())
            .sort();
        expect(recipients).toEqual(
            coordinators
                .slice(0, 2)
                .map((coordinator) => coordinator._id.toString())
                .sort(),
        );
    });

    it("logs a storage failure instead of throwing", async () => {
        const logged = vi.spyOn(console, "error").mockImplementation(() => {});
        const failing = vi
            .spyOn(Notification, "bulkWrite")
            .mockRejectedValueOnce(new Error("database unavailable"));

        await expect(
            notify(advisor._id, { type: "SYSTEM", title: "T", body: "B", event: "fails:1" }),
        ).resolves.toBeUndefined();
        expect(logged).toHaveBeenCalled();

        failing.mockRestore();
        logged.mockRestore();
    });

    it("formats piasters as EGP", () => {
        expect(formatEgp(125050)).toBe("1,250.50 EGP");
    });
});
