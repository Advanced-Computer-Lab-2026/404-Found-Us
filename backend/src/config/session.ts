import session from "express-session";
import MongoStore from "connect-mongo";
import type { RequestHandler } from "express";
import type { Connection } from "mongoose";
import { env } from "./env.js";

export function buildSessionMiddleware(mongooseConnection: Connection) {
    // express-session ties the cookie settings to the store it is given, so each cookie
    // variant needs its own store object. Both use the same collection.
    const createStore = () =>
        MongoStore.create({
            client: mongooseConnection.getClient(),
            // Extend an active session at most once an hour, not on every request.
            touchAfter: 60 * 60,
        });
    const withDomain = (domain?: string) =>
        session({
            name: "sid",
            secret: env.SESSION_SECRET,
            resave: false,
            saveUninitialized: false,
            store: createStore(),
            cookie: {
                httpOnly: true,
                sameSite: "lax",
                maxAge: 1000 * 60 * 60 * 24, // 1 day
                domain,
            },
        });

    const hostOnly = withDomain();
    const domain = env.SESSION_COOKIE_DOMAIN;
    if (!domain) return hostOnly;

    // One login across the domain and its subdomains. Other hosts, such as localhost,
    // keep a host-only cookie: a browser rejects a cookie for a domain it is not on.
    const shared = withDomain(domain);
    const handler: RequestHandler = (req, res, next) => {
        const onDomain = req.hostname === domain || req.hostname?.endsWith(`.${domain}`);
        (onDomain ? shared : hostOnly)(req, res, next);
    };
    return handler;
}
