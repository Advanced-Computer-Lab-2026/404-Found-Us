import { env } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { createApp } from "./app.js";
import { migrateLegacyPendingSwapRequests } from "./modules/swaps/ScheduleSwapRequest.js";

const mongooseConnection = await connectDB();
await migrateLegacyPendingSwapRequests();
const app = createApp(mongooseConnection);

const server = app.listen(env.PORT, () => {
    console.log(`Backend listening on port ${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal: string) {
    console.log(`${signal} received, shutting down`);
    server.close();
    await disconnectDB();
    process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));



