import type { UserDocument } from "../modules/users/User.js";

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
