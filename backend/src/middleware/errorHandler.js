import { env } from "../config/env.js";

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
    console.error(err);

    const status = err.status || 500;
    res.status(status).json({
        error: status === 500 ? "Internal server error" : err.message,
        ...(env.NODE_ENV !== "production" && status === 500 ? { stack: err.stack } : {}),
    });
}
