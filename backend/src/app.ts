
import express from "express";
import cors from "cors";
import type { Connection } from "mongoose";
import { security } from "./middleware/security.js";
import { buildSessionMiddleware } from "./config/session.js";
import { requestLogger } from "./utils/logger.js";
import { apiRouter } from "./modules/index.js";
import { notFound } from "./middleware/notFound.js";
import { paymentWebhookHandler } from "./modules/payments/payment.route.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { extraHoursRouter } from "./modules/advising_requests/extraHours.route.js";

export function createApp(mongooseConnection: Connection) {
    const app = express();

    app.use(requestLogger);
    app.use(security);

    // CORS is open in every environment; reflect the caller origin so cookies still work.
    app.use(cors({ origin: true, credentials: true }));
    // Stripe signs the raw body, so this must come before express.json().
    app.post("/api/payments/webhook", ...paymentWebhookHandler);
    app.use(express.json());
    app.use(buildSessionMiddleware(mongooseConnection));

    app.use("/api", apiRouter);

    // Req 83: Extra Hours Request
    app.use("/api/extra-hours", extraHoursRouter);

    // Keep these AFTER all API routes
    app.use(notFound);
    app.use(errorHandler);

    return app;
}
