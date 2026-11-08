import type { UserDocument } from "../modules/users/User.js";

declare module "express-session" {
    interface SessionData {
        userId?: string;
        // One OAuth attempt in progress (Req 116), consumed by the callback.
        calendarOAuth?: {
            provider: string;
            state: string;
            codeVerifier: string;
            startedAt: number;
        };
    }
}

declare global {
    namespace Express {
        interface Request {
            user?: UserDocument;
        }
    }
}

export {};
