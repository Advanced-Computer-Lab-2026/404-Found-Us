import { env } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { createApp } from "./app.js";
import { migrateLegacyPendingSwapRequests } from "./modules/swaps/ScheduleSwapRequest.js";
import { sendAdvisingDeadlineEmails } from "./modules/notifications/notification.route.js";

console.log("STEP 1: Starting backend");
const mongooseConnection = await connectDB();
await migrateLegacyPendingSwapRequests();
console.log("STEP 2: MongoDB connected");

const app = createApp(mongooseConnection);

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

async function shutdown(signal: string) {
    console.log(`${signal} received, shutting down`);
    clearInterval(reminderTimer);
    server.close();
    await disconnectDB();
    process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));



