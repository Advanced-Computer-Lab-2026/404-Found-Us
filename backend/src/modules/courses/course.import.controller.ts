import { Request, Response, NextFunction } from "express";
import { parse } from "csv-parse/sync";
import mongoose from "mongoose";
import "multer";
import { Course } from "./Course.js";
import { CourseSchema, type Course as CourseData } from "@404-found-us/shared";

interface ImportError {
    row: number;
    field: string;
    message: string;
}


const MAX_ROWS = 2000;
const MAX_ERRORS_RETURNED = 100;

// Case-insensitive comparison of course codes (strength 2 ignores case, keeps accents).
const COLLATION = { locale: "en", strength: 2 };

// Headers are normalized (lowercase, letters/digits only) before lookup, so
// "Course Code", "course_code" and "COURSE-CODE" all become "coursecode".
// A Map (not a plain object) avoids matching inherited keys like "constructor".
const normalizeHeader = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

const HEADER_MAP = new Map<string, keyof CourseData>([
    ["coursecode", "courseCode"],
    ["code", "courseCode"],
    ["coursename", "courseName"],
    ["name", "courseName"],
    ["lecturehours", "lectureHours"],
    ["lecture", "lectureHours"],
    ["tutorialhours", "tutorialHours"],
    ["tutorial", "tutorialHours"],
    ["labhours", "labHours"],
    ["lab", "labHours"],
    ["coursetype", "courseType"],
    ["type", "courseType"],
    ["faculty", "faculty"],
    ["major", "faculty"],
    ["facultymajor", "faculty"],
    ["recommendedsemester", "recommendedSemester"],
    ["semester", "recommendedSemester"],
    ["offeringseason", "offeringSeason"],
    ["season", "offeringSeason"],
    ["prerequisites", "prerequisites"],
    ["prereqs", "prerequisites"],
]);

const REQUIRED_FIELDS: (keyof CourseData)[] = [
    "courseCode",
    "courseName",
    "lectureHours",
    "tutorialHours",
    "labHours",
    "courseType",
    "faculty",
    "recommendedSemester",
    "offeringSeason",
];

const cleanText = (s: string) => s.replace(/\s+/g, " ").trim();

// Standalone MongoDB servers reject transactions with code 20.
const isTransactionUnsupported = (err: any) =>
    err?.code === 20 || /replica set member or mongos/i.test(err?.message ?? "");

// Writes all operations in one transaction when the deployment supports it.
// Falls back to a plain bulkWrite on a standalone server; in that case the
// all-or-nothing guarantee comes from the validation done before this point.
async function runBulkWrite(ops: any[]) {
    const session = await mongoose.startSession();
    try {
        let result: Awaited<ReturnType<typeof Course.bulkWrite>> | undefined;
        await session.withTransaction(async () => {
            result = await Course.bulkWrite(ops, { ordered: true, session });
        });
        return result!;
    } catch (err) {
        if (isTransactionUnsupported(err)) {
            return Course.bulkWrite(ops, { ordered: true });
        }
        throw err;
    } finally {
        await session.endSession();
    }
}

export const importCourses = async (req: Request, res: Response, next: NextFunction) => {
    try {
        if (!req.file) {
            res.status(400).json({ error: "No CSV file uploaded" });
            return;
        }

        // 1. Parse CSV
        let records: Record<string, unknown>[];
        try {
            records = parse(req.file.buffer, {
                columns: true,
                bom: true,
                trim: true,
                skip_empty_lines: true,
            });
        } catch (err: any) {
            res.status(400).json({ error: `Failed to parse CSV: ${err.message}` });
            return;
        }

        if (records.length === 0) {
            res.status(400).json({ error: "The uploaded CSV file is empty or contains only headers" });
            return;
        }
        if (records.length > MAX_ROWS) {
            res.status(400).json({ error: `CSV file exceeds maximum limit of ${MAX_ROWS} rows` });
            return;
        }

        // 2. Required header check (one clear error instead of one per row)
        const firstRecord = records[0];
        if (!firstRecord) {
            res.status(400).json({ error: "The uploaded CSV file is empty or contains only headers" });
            return;
        }
        const foundFields = new Set<keyof CourseData>();
        for (const header of Object.keys(firstRecord)) {
            const key = HEADER_MAP.get(normalizeHeader(header));
            if (key) foundFields.add(key);
        }
        const missingHeaders = REQUIRED_FIELDS.filter((f) => !foundFields.has(f));
        if (missingHeaders.length > 0) {
            res.status(400).json({
                error: "Missing required columns",
                details: `The following columns are missing: ${missingHeaders.join(", ")}`,
            });
            return;
        }

        // 3. Mapping & normalization
        const errors: ImportError[] = [];
        const mappedData: any[] = [];
        const firstRowByCode = new Map<string, number>();

        for (let i = 0; i < records.length; i++) {
            const record = records[i];
            if (!record) continue;
            const rowNum = i + 2; // header is row 1
            const normalizedRow: Record<string, unknown> = {};

            for (const [header, value] of Object.entries(record)) {
                const schemaKey = HEADER_MAP.get(normalizeHeader(header));
                if (!schemaKey) continue; // unknown columns are ignored
                const val = typeof value === "string" ? cleanText(value) : value;
                // Empty cells are left out so Zod reports "required" instead of
                // z.coerce.number() silently turning "" into 0.
                if (val === "" || val === undefined) continue;
                normalizedRow[schemaKey] = val;
            }

            // Calculate total credit hours from lecture, tutorial, and lab hours
            normalizedRow["creditHours"] =
                (Number(normalizedRow["lectureHours"]) || 0) +
                (Number(normalizedRow["tutorialHours"]) || 0) +
                (Number(normalizedRow["labHours"]) || 0);

            const rawCode = normalizedRow["courseCode"];
            if (typeof rawCode === "string") {
                const codeLower = rawCode.toLowerCase();
                const firstRow = firstRowByCode.get(codeLower);
                if (firstRow !== undefined) {
                    errors.push({
                        row: rowNum,
                        field: "courseCode",
                        message: `Duplicate course code '${rawCode}' (first seen on row ${firstRow})`,
                    });
                } else {
                    firstRowByCode.set(codeLower, rowNum);
                }
            }

            // Prerequisites: "A, B" or "A; B" -> ["A", "B"]; empty -> []
            const rawPrereqs = normalizedRow["prerequisites"];
            normalizedRow["prerequisites"] =
                typeof rawPrereqs === "string"
                    ? rawPrereqs
                          .split(/[;,]/)
                          .map(cleanText)
                          .filter((p) => p !== "")
                    : [];

            mappedData.push(normalizedRow);
        }

        // 4. Zod validation of every row
        const validatedData: CourseData[] = [];
        for (let i = 0; i < mappedData.length; i++) {
            const result = CourseSchema.safeParse(mappedData[i]);
            if (!result.success) {
                for (const issue of result.error.issues) {
                    errors.push({
                        row: i + 2,
                        field: String(issue.path[0] ?? "row"),
                        message: issue.message,
                    });
                }
            } else {
                validatedData.push(result.data);
            }
        }

        // 5. Business rules (only if every row is individually valid, which also
        //    means validatedData[i] corresponds to CSV row i + 2)
        const finalData: CourseData[] = [];
        if (errors.length === 0) {
            const existing = await Course.find({}, { courseCode: 1, prerequisites: 1 }).lean();

            // lowercase code -> canonical spelling. CSV spelling wins over the DB's.
            const canonical = new Map<string, string>();
            for (const c of existing) canonical.set(c.courseCode.toLowerCase(), c.courseCode);
            for (const c of validatedData) canonical.set(c.courseCode.toLowerCase(), c.courseCode);

            // Dependency graph: start from the DB, then override with the CSV's courses.
            const adj = new Map<string, string[]>();
            for (const c of existing) {
                const prereqs = (c.prerequisites as string[] | undefined) ?? [];
                adj.set(c.courseCode.toLowerCase(), prereqs.map((p) => p.toLowerCase()));
            }

            for (let i = 0; i < validatedData.length; i++) {
                const course = validatedData[i];
                if (!course) continue;
                const rowNum = i + 2;
                const codeLower = course.courseCode.toLowerCase();

                const resolved: string[] = [];
                const seen = new Set<string>();
                for (const prereq of course.prerequisites) {
                    const key = prereq.toLowerCase();
                    if (key === codeLower) {
                        errors.push({
                            row: rowNum,
                            field: "prerequisites",
                            message: `Course cannot list itself (${course.courseCode}) as a prerequisite`,
                        });
                    } else if (!canonical.has(key)) {
                        errors.push({
                            row: rowNum,
                            field: "prerequisites",
                            message: `Prerequisite '${prereq}' does not exist in the database or the CSV`,
                        });
                    } else if (!seen.has(key)) {
                        seen.add(key);
                        resolved.push(canonical.get(key)!); // store the canonical spelling
                    }
                }

                finalData.push({ ...course, prerequisites: resolved });
                adj.set(codeLower, resolved.map((p) => p.toLowerCase()));
            }

            // Cycle detection across the combined DB + CSV graph
            if (errors.length === 0) {
                const state = new Map<string, 1 | 2>(); // 1 = on current path, 2 = finished
                const path: string[] = [];

                const findCycle = (node: string): string[] | null => {
                    state.set(node, 1);
                    path.push(node);
                    for (const next of adj.get(node) ?? []) {
                        const s = state.get(next);
                        if (s === 1) return [...path.slice(path.indexOf(next)), next];
                        if (s === undefined) {
                            const cycle = findCycle(next);
                            if (cycle) return cycle;
                        }
                    }
                    path.pop();
                    state.set(node, 2);
                    return null;
                };

                for (const course of finalData) {
                    const start = course.courseCode.toLowerCase();
                    if (state.has(start)) continue;
                    path.length = 0;
                    const cycle = findCycle(start);
                    if (cycle) {
                        const display = cycle.map((c) => canonical.get(c) ?? c).join(" -> ");
                        const csvMember = cycle.find((c) => firstRowByCode.has(c));
                        errors.push({
                            row: csvMember ? firstRowByCode.get(csvMember)! : 1,
                            field: "prerequisites",
                            message: `Circular dependency detected: ${display}`,
                        });
                        break;
                    }
                }
            }
        }

        // 6. Report all problems; nothing has been written yet
        if (errors.length > 0) {
            res.status(422).json({
                error: "Validation failed for one or more rows",
                totalErrors: errors.length,
                details: errors.slice(0, MAX_ERRORS_RETURNED),
            });
            return;
        }

        // 7. Write. Only Zod-validated fields reach $set (no raw CSV columns).
        const ops = finalData.map((data) => ({
            updateOne: {
                filter: { courseCode: data.courseCode },
                update: { $set: data },
                upsert: true,
                collation: COLLATION,
            },
        }));

        const result = await runBulkWrite(ops);

        res.json({
            message: "Courses imported successfully",
            summary: {
                processed: finalData.length,
                created: result.upsertedCount,
                updated: result.matchedCount,
                unchanged: result.matchedCount - result.modifiedCount,
            },
        });
    } catch (error) {
        next(error);
    }
};