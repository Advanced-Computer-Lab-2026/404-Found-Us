import express from "express";
import cors from "cors";
import type { Connection } from "mongoose";
import { security } from "./middleware/security.js";
import { buildSessionMiddleware } from "./config/session.js";
import { requestLogger } from "./utils/logger.js";
import { apiRouter } from "./modules/index.js";
import { notFound } from "./middleware/notFound.js";
import { errorHandler } from "./middleware/errorHandler.js";

export function createApp(mongooseConnection: Connection) {
    const app = express();

    app.use(requestLogger);
    app.use(security);
    app.use(
        cors({
            origin: process.env.CLIENT_URL ?? "http://localhost:5173",
            credentials: true,
        }),
    );
    app.use(express.json());
    app.use(buildSessionMiddleware(mongooseConnection));

    app.use("/api", apiRouter);

    app.use(notFound);
    app.use(errorHandler);

    return app;
}
