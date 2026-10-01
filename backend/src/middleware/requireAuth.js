import { User } from "../models/User.js";

export async function requireAuth(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
    }

    const user = await User.findById(req.session.userId);

    if (!user || !user.isActive) {
        return req.session.destroy(() => {
            res.status(401).json({ error: "Not authenticated" });
        });
    }

    req.user = user;
    next();
}
