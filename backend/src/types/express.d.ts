import type { UserDocument } from "../models/User.js";

declare module "express-session" {
    interface SessionData {
        userId?: string;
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
