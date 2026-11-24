import session from "express-session";
import MongoStore from "connect-mongo";
import type { Connection } from "mongoose";
import { env } from "./env.js";

export function buildSessionMiddleware(mongooseConnection: Connection) {
    return session({
        name: "sid",
        secret: env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        store: MongoStore.create({
            client: mongooseConnection.getClient(),
            // Extend an active session at most once an hour, not on every request.
            touchAfter: 60 * 60,
        }),
        cookie: {
            httpOnly: true,
            sameSite: "lax",
            maxAge: 1000 * 60 * 60 * 24, // 1 day
        },
    });
}
