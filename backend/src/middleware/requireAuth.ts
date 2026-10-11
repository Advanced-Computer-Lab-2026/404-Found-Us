import type { Request, Response, NextFunction } from "express";
import { User } from "../modules/users/User.js";

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
    if (!req.session.userId) {
        res.status(401).json({ error: "Not authenticated" });
        return;
    }

    const user = await User.findById(req.session.userId);

    if (!user || !user.isActive || user.role === "Instructor") {
        req.session.destroy(() => {
            res.status(401).json({ error: "Not authenticated" });
        });
        return;
    }

    req.user = user;
    next();
}
