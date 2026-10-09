import type { Request, Response, NextFunction } from "express";

export function requireCoordinator(req: Request, res: Response, next: NextFunction) {
    if (!req.user || req.user.role !== "Coordinator") {
        res.status(403).json({ error: "Forbidden: Only coordinators can perform this action" });
        return;
    }
    next();
}
