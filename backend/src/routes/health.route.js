import { Router } from "express";
import mongoose from "mongoose";

export const healthRouter = Router();

healthRouter.get("/health", (req, res) => {
    res.json({
        status: "ok",
        db: mongoose.connection.readyState,
    });
});
