import type { ErrorRequestHandler } from "express";

interface HttpError extends Error {
    status?: number;
}

export const errorHandler: ErrorRequestHandler = (err: HttpError, _req, res, _next) => {
    console.error(err);

    const status = err.status ?? 500;
    res.status(status).json({
        error: status === 500 ? "Internal server error" : err.message,
        ...(status === 500 ? { stack: err.stack } : {}),
    });
};
