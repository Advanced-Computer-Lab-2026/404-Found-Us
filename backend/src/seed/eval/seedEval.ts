import mongoose from "mongoose";
import { connectDB, disconnectDB } from "../../config/db.js";
import { env } from "../../config/env.js";
import { seedEvalBaseData } from "./baseData.eval.js";
import { seedEvalNotifications } from "./notifications.eval.js";
import { EVAL_PASSWORD, seedEvalUsers } from "./users.eval.js";

/**
 * Builds the evaluation database: wipes the LOCAL database and fills it with the
 * fixed accounts and scenarios the Sprint 2 test checklist relies on.
 *
 *   npm run seed:eval
 *
 * It deletes every document, so it refuses to run against anything but a
 * database on this machine (never the shared Atlas cluster).
 */
function assertLocalDatabase(): void {
    const local = /^mongodb:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//.test(env.MONGODB_URI);
    if (!local) {
        throw new Error(
            "seed:eval only runs against a local MongoDB (mongodb://127.0.0.1/...). " +
                "Point MONGODB_URI at your local instance first.",
        );
    }
}

/** Empties every collection but keeps the indexes Mongoose created. */
async function wipe(): Promise<void> {
    const collections = await mongoose.connection.db!.collections();
    for (const collection of collections) await collection.deleteMany({});
}

async function main(): Promise<void> {
    assertLocalDatabase();
    await connectDB();
    try {
        await wipe();
        const { admin, coordinator, advisors, advisingStudents, normal1, inactive1, instructorIds } =
            await seedEvalUsers();
        await seedEvalNotifications(advisingStudents[0]!, normal1);
        await seedEvalBaseData({ advisingStudents, normal1, inactive1, instructorIds });

        const users = [admin, coordinator, ...advisors, ...advisingStudents, normal1, inactive1];
        console.log(`\nEvaluation database ready. Password for every account: ${EVAL_PASSWORD}\n`);
        for (const user of users) {
            console.log(
                `  ${user.role.padEnd(17)} ${user.email}${user.isActive ? "" : "  (inactive)"}`,
            );
        }
    } finally {
        await disconnectDB();
    }
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
