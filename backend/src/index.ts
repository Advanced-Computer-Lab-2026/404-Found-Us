import { env } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { createApp } from "./app.js";
import { migrateLegacyPendingSwapRequests } from "./modules/swaps/ScheduleSwapRequest.js";
import { sendAdvisingDeadlineEmails } from "./modules/notifications/notification.route.js";
import { migrateOfferingTutorialGroups } from "./modules/offerings/offeringMigration.js";
import { sendProbationWarnings } from "./modules/records/probationWarning.js";
import { saveCompletedHours } from "./modules/records/completedHours.js";

console.log("1. INDEX MODULE STARTED");
console.log("STEP 2: Starting backend");
const mongooseConnection = await connectDB();
console.log("STEP 3: MongoDB connected");
console.log("4. Creating Express app...");
await migrateLegacyPendingSwapRequests();
await migrateOfferingTutorialGroups();
// Req 54: completed hours are saved on each student, so bring them in line with
// the academic records. A failure here must not stop the server from starting.
try {
    const updated = await saveCompletedHours();
    if (updated > 0) console.log(`Updated completed hours for ${updated} student(s)`);
} catch (error) {
    console.error("[records] Could not update completed hours", error);
}

const app = createApp(mongooseConnection);
console.log("5.Express app created ...");
const server = app.listen(env.PORT, () => {
    console.log(`Backend listening on port ${env.PORT} (${env.NODE_ENV})`);
});

// Req 121: check every 12 hours (and once now) whether advising deadline
// reminder emails are due. Each person is emailed only once per deadline.
const checkDeadlineEmails = () =>
    sendAdvisingDeadlineEmails().catch((error) =>
        console.error("[reminders] Advising deadline check failed", error),
    );
void checkDeadlineEmails();
const reminderTimer = setInterval(checkDeadlineEmails, 12 * 60 * 60_000);

// Req 118: when the server starts, warn every student who has now stayed on
// probation for two consecutive semesters. Each is warned once.
void sendProbationWarnings()
    .then((count) => count > 0 && console.log(`[probation] Sent ${count} warning email(s)`))
    .catch((error) => console.error("[probation] Warning check failed", error));

async function shutdown(signal: string) {
    console.log(`${signal} received, shutting down`);
    clearInterval(reminderTimer);
    server.close();
    await disconnectDB();
    process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
