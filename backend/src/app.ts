import express from "express";
import cors from "cors";
import type { Connection } from "mongoose";
import { security } from "./middleware/security.js";
import { buildSessionMiddleware } from "./config/session.js";
import { requestLogger } from "./utils/logger.js";
import { apiRouter } from "./modules/index.js";
import { notFound } from "./middleware/notFound.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { extraHoursRouter } from "./modules/advising_requests/extraHours.route.js";
import { bachelorProjectRouter } from "./modules/advising_schedule/bachelorProject.route.js";

export function createApp(mongooseConnection: Connection) {
    const app = express();

    app.use(requestLogger);
    app.use(security);

    // CORS is open in every environment; reflect the caller origin so cookies still work.
    app.use(cors({ origin: true, credentials: true }));

    app.use(express.json());
    app.use(buildSessionMiddleware(mongooseConnection));

    app.use("/api", apiRouter);

    // Req 83-87: Extra Hours Request
    app.use("/api/extra-hours", extraHoursRouter);

    // Req 60: Bachelor Project
    app.use("/api/bachelor-project", bachelorProjectRouter);

    // Keep these AFTER all API routes
    app.use(notFound);
    app.use(errorHandler);

    return app;
}