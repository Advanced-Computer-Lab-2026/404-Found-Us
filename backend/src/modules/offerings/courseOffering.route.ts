import { Router } from "express";
import { CourseOffering } from "./CourseOffering.js";

const router = Router();

router.post("/", async (req, res, next) => {
    try {
        const offering = await CourseOffering.create(req.body);

        res.status(201).json(offering);
    } catch (error) {
        next(error);
    }
});

export default router;