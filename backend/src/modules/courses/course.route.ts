import { Router, type Response } from "express";
import mongoose from "mongoose";
import { CourseSchema } from "@404-found-us/shared";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { Course } from "./Course.js";
import { courseScheduleRouter } from "../schedules/course.route.js";
import multer from "multer";
import { importCourses } from "./course.import.controller.js";

export const courseRouter = Router();

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const isCsv = file.mimetype === "text/csv" ||
                      file.mimetype === "application/vnd.ms-excel" ||
                      file.originalname.endsWith(".csv");
        if (isCsv) {
            cb(null, true);
        } else {
            cb(new Error("Only CSV files are allowed"));
        }
    },
});

// Mount schedule course registration endpoints (/registered, /registered/:courseId/sessions)
// before catalogue wildcard routes (/:id) so static paths take priority.
courseRouter.use(courseScheduleRouter);

function zodMessage(error: { issues: { message: string }[] }): string {
    return error.issues.map((issue) => issue.message).join(". ") || "Invalid course data";
}

function handleSaveError(error: unknown, res: Response): boolean {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
        res.status(409).json({ error: "A course with this course code already exists" });
        return true;
    }
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === 11000) {
        res.status(409).json({ error: "A course with this course code already exists" });
        return true;
    }
    if (error instanceof mongoose.Error.ValidationError) {
        res.status(400).json({ error: error.message });
        return true;
    }
    return false;
}

// GET /courses - View all courses in the catalogue with optional filtering
courseRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        const filter: Record<string, unknown> = {};

        if (req.query.search) {
            const search = String(req.query.search).trim();
            filter.$or = [
                { courseCode: { $regex: search, $options: "i" } },
                { courseName: { $regex: search, $options: "i" } },
            ];
        }

        if (req.query.faculty) {
            filter.faculty = String(req.query.faculty).trim();
        }

        if (req.query.courseType) {
            filter.courseType = String(req.query.courseType).trim();
        }

        if (req.query.offeringSeason) {
            filter.offeringSeason = String(req.query.offeringSeason).trim();
        }

        if (req.query.recommendedSemester !== undefined && req.query.recommendedSemester !== "") {
            filter.recommendedSemester = Number(req.query.recommendedSemester);
        }

        const courses = await Course.find(filter).sort({ recommendedSemester: 1, courseCode: 1 });
        res.json(courses);
    } catch (error) {
        next(error);
    }
});

// POST /courses/import - Administrator imports multiple courses from CSV
courseRouter.post(
    "/import",
    requireAuth,
    requireRole("Administrator"),
    upload.single("file"),
    importCourses
);

// GET /courses/:id - View details of a specific course by ID or course code
courseRouter.get("/:id", requireAuth, async (req, res, next) => {
    try {
        const id = String(req.params.id).trim();

        let course = mongoose.isValidObjectId(id) ? await Course.findById(id) : null;
        if (!course) {
            course = await Course.findOne({ courseCode: id });
        }

        if (!course) {
            res.status(404).json({ error: "Course not found" });
            return;
        }

        res.json(course);
    } catch (error) {
        next(error);
    }
});

// POST /courses - Administrator creates a course in the course catalogue
courseRouter.post("/", requireAuth, requireRole("Administrator"), async (req, res, next) => {
    try {
        const parsed = CourseSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: zodMessage(parsed.error) });
            return;
        }

        const existing = await Course.findOne({ courseCode: parsed.data.courseCode });
        if (existing) {
            res.status(409).json({ error: "A course with this course code already exists" });
            return;
        }

        const course = new Course(parsed.data);
        await course.save();
        res.status(201).json(course);
    } catch (error) {
        if (!handleSaveError(error, res)) next(error);
    }
});

// PUT /courses/:id - Administrator updates a course in the course catalogue
courseRouter.put("/:id", requireAuth, requireRole("Administrator"), async (req, res, next) => {
    try {
        const id = String(req.params.id).trim();

        let course = mongoose.isValidObjectId(id) ? await Course.findById(id) : null;
        if (!course) {
            course = await Course.findOne({ courseCode: id });
        }

        if (!course) {
            res.status(404).json({ error: "Course not found" });
            return;
        }

        const parsed = CourseSchema.safeParse({ ...course.toObject(), ...req.body });
        if (!parsed.success) {
            res.status(400).json({ error: zodMessage(parsed.error) });
            return;
        }

        if (parsed.data.courseCode !== course.courseCode) {
            const duplicate = await Course.findOne({
                courseCode: parsed.data.courseCode,
                _id: { $ne: course._id },
            });
            if (duplicate) {
                res.status(409).json({ error: "A course with this course code already exists" });
                return;
            }
        }

        course.set(parsed.data);
        await course.save();
        res.json(course);
    } catch (error) {
        if (!handleSaveError(error, res)) next(error);
    }
});

// PATCH /courses/:id - Administrator partially updates a course in the course catalogue
courseRouter.patch("/:id", requireAuth, requireRole("Administrator"), async (req, res, next) => {
    try {
        const id = String(req.params.id).trim();

        let course = mongoose.isValidObjectId(id) ? await Course.findById(id) : null;
        if (!course) {
            course = await Course.findOne({ courseCode: id });
        }

        if (!course) {
            res.status(404).json({ error: "Course not found" });
            return;
        }

        const parsed = CourseSchema.safeParse({ ...course.toObject(), ...req.body });
        if (!parsed.success) {
            res.status(400).json({ error: zodMessage(parsed.error) });
            return;
        }

        if (parsed.data.courseCode !== course.courseCode) {
            const duplicate = await Course.findOne({
                courseCode: parsed.data.courseCode,
                _id: { $ne: course._id },
            });
            if (duplicate) {
                res.status(409).json({ error: "A course with this course code already exists" });
                return;
            }
        }

        course.set(parsed.data);
        await course.save();
        res.json(course);
    } catch (error) {
        if (!handleSaveError(error, res)) next(error);
    }
});

// DELETE /courses/:id - Administrator deletes a course from the course catalogue
courseRouter.delete("/:id", requireAuth, requireRole("Administrator"), async (req, res, next) => {
    try {
        const id = String(req.params.id).trim();

        let course = mongoose.isValidObjectId(id) ? await Course.findById(id) : null;
        if (!course) {
            course = await Course.findOne({ courseCode: id });
        }

        if (!course) {
            res.status(404).json({ error: "Course not found" });
            return;
        }

        await course.deleteOne();
        res.json({ message: "Course deleted successfully", course });
    } catch (error) {
        next(error);
    }
});

export default courseRouter;
