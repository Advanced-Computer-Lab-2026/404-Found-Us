import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AdvisingSchedule } from "./AdvisingSchedule.js";
import { calculateCreditAllowance } from "./creditAllowance.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import MandatoryCourseRemovalRequest from "../advising_requests/MandatoryCourseRemoval.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
export const advisingScheduleRouter = Router();


interface EligibilityStudent {
    major: string;
    currentSemester: number;
}

interface EligibilityCourse {
    _id: { toString(): string };
    recommendedSemester: number;
    offeringSeason: string;
    prerequisites: readonly string[];
}

interface EligibilityOffering {
    isPublished: boolean;
    eligibleGroups: readonly (readonly [string, number])[];
}

interface EligibilityContext {
    student: EligibilityStudent;
    termSeason: string;
    completedCourseCodes: ReadonlySet<string>;
    excludedCourseIds: ReadonlySet<string>;
}

export function isEligibleAdditionalCourse(
    course: EligibilityCourse,
    offering: EligibilityOffering,
    context: EligibilityContext,
): boolean {
    const {
        student,
        termSeason,
        completedCourseCodes,
        excludedCourseIds,
    } = context;

    if (excludedCourseIds.has(course._id.toString())) {
        return false;
    }

    if (!offering.isPublished) {
        return false;
    }

    if (course.offeringSeason !== termSeason) {
        return false;
    }

    if (
        course.recommendedSemester % 2 !==
        student.currentSemester % 2
    ) {
        return false;
    }

    const groupEligible = offering.eligibleGroups.some(
        ([major, semester]) =>
            major === student.major &&
            semester === student.currentSemester,
    );

    return (
        groupEligible &&
        course.prerequisites.every((code) =>
            completedCourseCodes.has(code),
        )
    );
}

async function getAdditionalCourseOptions(
    studentId: mongoose.Types.ObjectId,
    profile: EligibilityStudent,
    termId: mongoose.Types.ObjectId,
    termSeason: string,
    selectedCourses: readonly {
        course: mongoose.Types.ObjectId;
    }[],
    session?: mongoose.ClientSession,
) {
    const records = await AcademicRecord.find({ student: studentId })
        .select("course status").session(session ?? null).lean();
    const approvedRemovals = await MandatoryCourseRemovalRequest.find({
        student: studentId,
        status: "Approved",
    }).select("course").session(session ?? null).lean();
    const offerings = await CourseOffering.find({
        term: termId,
        isPublished: true,
    }).select("course isPublished eligibleGroups").session(session ?? null).lean();
    const publishedCourseIds = new Set(
    offerings.map((offering) => offering.course.toString()),
);
    const resolvedIds = new Set(
        records
            .filter(
                (record) =>
                    record.status === "completed" ||
                    record.status === "current",
            )
            .map((record) => record.course.toString()),
    );

    const approvedRemovalIds = new Set(
        approvedRemovals.map((entry) => entry.course.toString()),
    );

   const mandatoryCandidateIds = new Set(
    records
        .filter(
            (record) =>
                (
                    record.status === "failed" ||
                    record.status === "unattended"
                ) &&
                !resolvedIds.has(record.course.toString()) &&
                !approvedRemovalIds.has(record.course.toString()) &&
                publishedCourseIds.has(record.course.toString()),
        )
        .map((record) => record.course.toString()),
);

    const mandatoryReasons = new Map<string, "failed" | "unattended">();
    for (const record of records) {
        const id = record.course.toString();
        if (!mandatoryCandidateIds.has(id)) continue;
        if (record.status === "failed") {
            mandatoryReasons.set(id, "failed");
        } else if (record.status === "unattended" && !mandatoryReasons.has(id)) {
            mandatoryReasons.set(id, "unattended");
        }
    }

    const completedCourses = await Course.find({
        _id: {
            $in: records
                .filter((record) => record.status === "completed")
                .map((record) => record.course),
        },
    })
        .select("courseCode")
        .session(session ?? null)
        .lean();

    const selectedIds = new Set(
        selectedCourses.map((entry) => entry.course.toString()),
    );

    const excludedCourseIds = new Set([
        ...resolvedIds,
        ...mandatoryCandidateIds,
        ...selectedIds,
        // An approved mandatory removal should not reappear
        // as an additional-course suggestion.
        ...approvedRemovalIds,
    ]);

    const courses = await Course.find({
    _id: { $in: offerings.map((offering) => offering.course) },
})
    .sort({ recommendedSemester: 1, courseCode: 1 })
    .session(session ?? null)
    .lean();

    const context: EligibilityContext = {
        student: profile,
        termSeason,
        completedCourseCodes: new Set(
            completedCourses.map((course) => course.courseCode),
        ),
        excludedCourseIds,
    };
    
    const eligibleCourses = courses.filter((course) =>
        offerings.some(
            (offering) =>
                offering.course.toString() === course._id.toString() &&
                isEligibleAdditionalCourse(course, offering, context),
        ),
    );

    const unselectedMandatoryCourseIds = [
        ...mandatoryCandidateIds,
    ].filter((id) => !selectedIds.has(id));

    return {
        eligibleCourses,
        unselectedMandatoryCourseIds,
        mandatoryReasons,
    };
}

class DraftSaveError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

function isCourseIdList(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(
        (id) => typeof id === "string" && mongoose.isObjectIdOrHexString(id),
    );
}

function getCreditDetails(
    courses: readonly { creditHours: number }[],
    semester: number | undefined,
    gpa: number | undefined,
) {
    const selectedHours = courses.reduce((total, course) => total + course.creditHours, 0);
    const validProfile = semester !== undefined && gpa !== undefined &&
        Number.isInteger(semester) && semester >= 3 && semester <= 10 &&
        Number.isFinite(gpa) && gpa >= 0.7 && gpa <= 5;
    const allowance = validProfile ? calculateCreditAllowance(semester, gpa) : null;

    return {
        creditSummary: {
            selectedHours,
            standardHours: allowance?.standardHours ?? null,
            baseAllowedHours: allowance?.allowedHours ?? null,
            isOnProbation: allowance?.isOnProbation ?? null,
        },
        creditAllowanceError: validProfile ? null :
            "A valid semester and GPA are required to calculate the credit allowance.",
    };
}

// Req 62: Create or open an advising student's draft schedule.
advisingScheduleRouter.post<{ studentId: string }>(
    "/:studentId",
    requireAuth,
    async (req, res, next) => {
        try {
            const staff = req.user;

            if (!staff) {
                res.status(401).json({ error: "Not authenticated" });
                return;
            }

            if (
                staff.role !== "Advisor" &&
                staff.role !== "Coordinator"
            ) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            // This is the university student ID, not a MongoDB ObjectId.
            const studentId = req.params.studentId.trim();
            const termId: unknown = req.body?.termId;

            if (
                typeof termId !== "string" ||
                !mongoose.isObjectIdOrHexString(termId)
            ) {
                res.status(400).json({
                    error: "A valid termId is required",
                });
                return;
            }

            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            }).select("_id");

            if (!student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

           const term = await AcademicTerm.findById(termId)
    .select("_id isActive");

            if (!term) {
                res.status(404).json({
                    error: "Academic term not found",
                });
                return;
            }
            if (!term.isActive) {
    res.status(400).json({
        error: "Draft schedules can only be created or opened for the active term",
    });
    return;
}

            const filter = {
                studentId: student._id,
                termId: term._id,
            };

            let schedule = await AdvisingSchedule.findOne(filter);
            let created = false;

            if (!schedule) {
                try {
                    schedule = await AdvisingSchedule.create({
                        ...filter,
                        status: "draft",
                        version: 1,
                        createdBy: staff._id,
                        lastEditedBy: staff._id,
                    });

                    created = true;
                } catch (error) {
                    // Another request may have created this student's
                    // schedule after our initial lookup.
                    const isDuplicateSchedule =
                        error instanceof mongoose.mongo.MongoServerError &&
                        error.code === 11000 &&
                        error.keyPattern?.studentId === 1 &&
                        error.keyPattern?.termId === 1;

                    if (!isDuplicateSchedule) {
                        throw error;
                    }

                    schedule = await AdvisingSchedule.findOne(filter);

                    if (!schedule) {
                        throw error;
                    }
                }
            }

            if (schedule.status !== "draft") {
                res.status(409).json({
                    error:
                        "A schedule already exists for this term and is no longer a draft",
                });
                return;
            }

            res.status(created ? 201 : 200).json({
                message: created
                    ? "Draft schedule created successfully"
                    : "Existing draft schedule opened",
                schedule,
            });
        } catch (error) {
            next(error);
        }
    },
);

// View an existing schedule in any status, including past terms.
advisingScheduleRouter.get<{ studentId: string }>(
    "/:studentId",
    requireAuth,
    async (req, res, next) => {
        try {
            if (
                req.user?.role !== "Advisor" &&
                req.user?.role !== "Coordinator"
            ) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const studentId = req.params.studentId.trim();
            const termId = req.query.termId;

            if (
                termId !== undefined &&
                (
                    typeof termId !== "string" ||
                    !mongoose.isObjectIdOrHexString(termId)
                )
            ) {
                res.status(400).json({
                    error: "A valid termId is required",
                });
                return;
            }

            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            }).select("_id student.currentSemester student.gpa");

            if (!student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

          const term = await AcademicTerm.findOne(
    termId === undefined
        ? { isActive: true }
        : { _id: termId },
).select("_id");

            if (!term) {
                res.status(404).json({
                    error: "Academic term not found",
                });
                return;
            }

            const schedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            });

            if (!schedule) {
                res.status(404).json({
                    error: "No advising schedule exists for this student and term",
                });
                return;
            }

            res.json({
                schedule,
                ...getCreditDetails(
                    [...schedule.mandatoryCourses, ...schedule.additionalCourses],
                    student.student?.currentSemester,
                    student.student?.gpa,
                ),
            });
        } catch (error) {
            next(error);
        }
    },
);

// Req 74: Explicitly save the complete course selection in one transaction.
advisingScheduleRouter.post<{ studentId: string }>(
    "/:studentId/draft-courses",
    requireAuth,
    async (req, res, next) => {
        try {
            const staff = req.user;
            if (!staff || (staff.role !== "Advisor" && staff.role !== "Coordinator")) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { termId, expectedUpdatedAt, mandatoryCourseIds, additionalCourseIds } = req.body ?? {};
            if (
                typeof termId !== "string" || !mongoose.isObjectIdOrHexString(termId) ||
                typeof expectedUpdatedAt !== "string" ||
                !Number.isFinite(Date.parse(expectedUpdatedAt)) ||
                !isCourseIdList(mandatoryCourseIds) || !isCourseIdList(additionalCourseIds)
            ) {
                res.status(400).json({
                    error: "A valid termId, expectedUpdatedAt and both course-ID arrays are required",
                });
                return;
            }

            const mandatoryIds = mandatoryCourseIds.map((id) => new mongoose.Types.ObjectId(id).toHexString());
            const additionalIds = additionalCourseIds.map((id) => new mongoose.Types.ObjectId(id).toHexString());
            const selectedIds = new Set([...mandatoryIds, ...additionalIds]);
            if (selectedIds.size !== mandatoryIds.length + additionalIds.length) {
                res.status(400).json({ error: "Each course can be selected only once" });
                return;
            }

            const result = await mongoose.connection.transaction(async (session) => {
                const student = await User.findOne({
                    role: "Advising Student",
                    "student.studentId": req.params.studentId.trim(),
                }).select("_id student.major student.currentSemester student.gpa").session(session);
                if (!student?.student) {
                    throw new DraftSaveError(404, "Advising student not found");
                }

                const term = await AcademicTerm.findById(termId)
                    .select("_id season isActive").session(session);
                if (!term) throw new DraftSaveError(404, "Academic term not found");
                if (!term.isActive) {
                    throw new DraftSaveError(409, "Only schedules for the active term can be edited");
                }
                if (!term.season) {
                    throw new DraftSaveError(409, "The selected term has no season configured");
                }

                const schedule = await AdvisingSchedule.findOne({
                    studentId: student._id,
                    termId: term._id,
                }).session(session);
                if (!schedule) throw new DraftSaveError(404, "Create a draft schedule first");
                if (schedule.status !== "draft") {
                    throw new DraftSaveError(409, "Only draft schedules can be edited");
                }
                if (schedule.updatedAt.getTime() !== Date.parse(expectedUpdatedAt)) {
                    throw new DraftSaveError(409,
                        "This draft changed since you opened it. Refresh the page before saving again.");
                }

                const snapshot = schedule.toObject();
                // Pass no selected courses so eligibility includes courses being retained.
                const options = await getAdditionalCourseOptions(
                    student._id, student.student, term._id, term.season, [], session,
                );
                const selectedMandatoryIds = new Set(mandatoryIds);
                const missingMandatoryIds = [...options.mandatoryReasons.keys()]
                    .filter((id) => !selectedMandatoryIds.has(id));
                const previousAdditionalIds = new Set(
                    snapshot.additionalCourses.map((course) => course.course.toString()),
                );
                const newAdditionalIds = additionalIds.filter((id) => !previousAdditionalIds.has(id));
                // An incomplete draft may keep its existing additional courses.
                // Only newly added additional courses require all mandatory courses.
                if (newAdditionalIds.length > 0 && missingMandatoryIds.length > 0) {
                    throw new DraftSaveError(409,
                        "Select all mandatory courses before adding additional courses");
                }

                const eligibleAdditionalIds = new Set(
                    options.eligibleCourses.map((course) => course._id.toString()),
                );
                if (newAdditionalIds.some((id) => !eligibleAdditionalIds.has(id))) {
                    throw new DraftSaveError(400,
                        "An additional course is no longer eligible for this student and term");
                }
                // Reclassification cannot turn a mandatory obligation into an additional course.
                if (additionalIds.some((id) => options.mandatoryReasons.has(id))) {
                    throw new DraftSaveError(400,
                        "A mandatory course must be selected in the mandatory list");
                }

                const courses = await Course.find({ _id: { $in: [...selectedIds] } }).session(session);
                const coursesById = new Map(courses.map((course) => [course._id.toString(), course]));
                if (courses.length !== selectedIds.size) {
                    throw new DraftSaveError(400, "A selected course no longer exists");
                }

                const now = new Date();
                const mandatoryCourses = mandatoryIds.map((id) => {
                    const course = coursesById.get(id);
                    const mandatoryReason = options.mandatoryReasons.get(id);
                    if (!course || !mandatoryReason) {
                        throw new DraftSaveError(400,
                            "A selected course is no longer a mandatory-course candidate");
                    }
                    const previous = snapshot.mandatoryCourses.find((entry) => entry.course.toString() === id);
                    return {
                        ...(previous ?? {
                            course: course._id,
                            courseCode: course.courseCode,
                            courseName: course.courseName,
                            creditHours: course.creditHours,
                            addedBy: staff._id,
                            addedAt: now,
                        }),
                        mandatoryReason,
                    };
                });
                const additionalCourses = additionalIds.map((id) => {
                    const course = coursesById.get(id);
                    if (!course) throw new DraftSaveError(400, "Course not found");
                    const previous = snapshot.additionalCourses.find((entry) => entry.course.toString() === id);
                    return previous ?? {
                        course: course._id,
                        courseCode: course.courseCode,
                        courseName: course.courseName,
                        creditHours: course.creditHours,
                        addedBy: staff._id,
                        addedAt: now,
                    };
                });
                const selectedCourses = [...mandatoryCourses, ...additionalCourses];
                if (selectedCourses.some((course) => !Number.isFinite(course.creditHours) || course.creditHours < 0)) {
                    throw new DraftSaveError(409, "A selected course has invalid credit hours");
                }
                const creditDetails = getCreditDetails(
                    selectedCourses, student.student.currentSemester, student.student.gpa,
                );
                const previousIds = new Set([
                    ...snapshot.mandatoryCourses, ...snapshot.additionalCourses,
                ].map((course) => course.course.toString()));
                const hasNewCourses = [...selectedIds].some((id) => !previousIds.has(id));
                const allowedHours = creditDetails.creditSummary.baseAllowedHours;
                if (hasNewCourses && (allowedHours === null || creditDetails.creditAllowanceError)) {
                    throw new DraftSaveError(409,
                        "A valid semester and GPA are required before adding courses");
                }
                if (hasNewCourses && allowedHours !== null && creditDetails.creditSummary.selectedHours > allowedHours) {
                    throw new DraftSaveError(409,
                        "The selected courses exceed the student's base credit allowance");
                }

                const removedSlots = snapshot.selectedSlots.filter(
                    (slot) => !selectedIds.has(slot.course.toString()),
                );
                const selectedSlots = snapshot.selectedSlots.filter(
                    (slot) => selectedIds.has(slot.course.toString()),
                );
                schedule.set({ mandatoryCourses, additionalCourses, selectedSlots });
                await schedule.validate();

                // Release each removed reservation once, in the same transaction as the draft.
                const releasedSlots = new Set<string>();
                for (const slot of removedSlots) {
                    const key = `${slot.offering}:${slot.slotId}`;
                    if (releasedSlots.has(key)) continue;
                    const release = await CourseOffering.updateOne(
                        {
                            _id: slot.offering,
                            term: term._id,
                            course: slot.course,
                            slots: { $elemMatch: { id: slot.slotId, assignedCount: { $gte: 1 } } },
                        },
                        { $inc: { "slots.$.assignedCount": -1 } },
                        { session },
                    );
                    if (release.modifiedCount !== 1) {
                        throw new DraftSaveError(409,
                            "A removed course's seat reservation could not be released. Refresh and try again.");
                    }
                    releasedSlots.add(key);
                }

                const mandatoryChanged = snapshot.mandatoryCourses.length !== mandatoryIds.length ||
                    snapshot.mandatoryCourses.some((course) => !selectedMandatoryIds.has(course.course.toString()));
                const updatedSchedule = await AdvisingSchedule.findOneAndUpdate(
                    {
                        _id: schedule._id,
                        status: "draft",
                        updatedAt: snapshot.updatedAt,
                        __v: snapshot.__v,
                        mandatoryCourses: snapshot.mandatoryCourses,
                        additionalCourses: snapshot.additionalCourses,
                        selectedSlots: snapshot.selectedSlots,
                    },
                    {
                        $set: { mandatoryCourses, additionalCourses, selectedSlots, lastEditedBy: staff._id },
                        ...(mandatoryChanged ? { $unset: { mandatoryConfirmedAt: 1 } } : {}),
                        $inc: { __v: 1 },
                    },
                    { new: true, runValidators: true, session },
                );
                if (!updatedSchedule) {
                    throw new DraftSaveError(409,
                        "The draft changed while saving. Refresh the page and try again.");
                }
                return { schedule: updatedSchedule, ...creditDetails };
            });

            res.json(result);
        } catch (error) {
            if (error instanceof DraftSaveError) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            next(error);
        }
    },
);

// Req 63: Add a mandatory-course candidate to an existing draft.
advisingScheduleRouter.post<{ studentId: string }>(
    "/:studentId/mandatory-courses",
    requireAuth,
    async (req, res, next) => {
        try {
            const staff = req.user;

            if (
                !staff ||
                (
                    staff.role !== "Advisor" &&
                    staff.role !== "Coordinator"
                )
            ) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const studentId = req.params.studentId.trim();
            const termId: unknown = req.body?.termId;
            const courseId: unknown = req.body?.courseId;

            if (
                typeof termId !== "string" ||
                !mongoose.isObjectIdOrHexString(termId) ||
                typeof courseId !== "string" ||
                !mongoose.isObjectIdOrHexString(courseId)
            ) {
                res.status(400).json({
                    error: "Valid termId and courseId are required",
                });
                return;
            }

            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            }).select(
                "_id student.currentSemester student.gpa",
            );

            if (!student || !student.student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            const term = await AcademicTerm.findById(termId)
                .select("_id isActive");

            if (!term) {
                res.status(404).json({
                    error: "Academic term not found",
                });
                return;
            }

            if (!term.isActive) {
                res.status(409).json({
                    error: "Only schedules for the active term can be edited",
                });
                return;
            }

            const schedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            });

            if (!schedule) {
                res.status(404).json({
                    error: "Create a draft schedule first",
                });
                return;
            }

            if (schedule.status !== "draft") {
                res.status(409).json({
                    error: "Only draft schedules can be edited",
                });
                return;
            }

            const course = await Course.findById(courseId);

            if (!course) {
                res.status(404).json({
                    error: "Course not found",
                });
                return;
            }
            const publishedOffering = await CourseOffering.exists({
    course: course._id,
    term: term._id,
    isPublished: true,
});

if (!publishedOffering) {
    res.status(409).json({
        error:
            "This mandatory course has no published offering in the active term",
    });
    return;
}
            const alreadySelected = [
                ...schedule.mandatoryCourses,
                ...schedule.additionalCourses,
            ].some((entry) => entry.course.equals(course._id));

            if (alreadySelected) {
                res.status(409).json({
                    error: "This course is already selected",
                });
                return;
            }

            // Recheck mandatory eligibility on the server.
            // This follows your existing Req 61 candidate logic.
            const [records, approvedRemoval] = await Promise.all([
                AcademicRecord.find({
                    student: student._id,
                    course: course._id,
                }).select("status"),
                MandatoryCourseRemovalRequest.exists({
                    student: student._id,
                    course: course._id,
                    status: "Approved",
                }),
            ]);

            const resolved = records.some(
                (record) =>
                    record.status === "completed" ||
                    record.status === "current",
            );

            const mandatoryReason = records.some(
                (record) => record.status === "failed",
            )
                ? "failed"
                : records.some(
                      (record) => record.status === "unattended",
                  )
                  ? "unattended"
                  : null;

            if (resolved || approvedRemoval || !mandatoryReason) {
                res.status(400).json({
                    error: "Course is not a mandatory-course candidate",
                });
                return;
            }

            const { currentSemester, gpa } = student.student;

            if (
                gpa === undefined ||
                !Number.isFinite(gpa) ||
                gpa < 0.7 ||
                gpa > 5 ||
                !Number.isInteger(currentSemester) ||
                currentSemester < 3 ||
                currentSemester > 10
            ) {
                res.status(409).json({
                    error: "A valid semester and GPA are required to calculate the credit allowance",
                });
                return;
            }

            if (
                !Number.isFinite(course.creditHours) ||
                course.creditHours < 0
            ) {
                res.status(409).json({
                    error: "The course has invalid credit hours",
                });
                return;
            }

            const allowance = calculateCreditAllowance(
                currentSemester,
                gpa,
            );

            const selectedHours = [
                ...schedule.mandatoryCourses,
                ...schedule.additionalCourses,
            ].reduce(
                (total, entry) => total + entry.creditHours,
                0,
            );

            const newSelectedHours =
                selectedHours + course.creditHours;

            if (newSelectedHours > allowance.allowedHours) {
                res.status(409).json({
                    error: "This course exceeds the student's base credit allowance",
                    selectedHours,
                    courseHours: course.creditHours,
                    baseAllowedHours: allowance.allowedHours,
                    shortfallHours:
                        newSelectedHours - allowance.allowedHours,
                });
                return;
            }

            // Match the course arrays we checked so concurrent
            // course edits cannot bypass the allowance or duplicate check.
            const updatedSchedule =
                await AdvisingSchedule.findOneAndUpdate(
                    {
                        _id: schedule._id,
                        status: "draft",
                        __v: schedule.__v,
                        mandatoryCourses:
                            schedule.toObject().mandatoryCourses,
                        additionalCourses:
                            schedule.toObject().additionalCourses,
                    },
                    {
                        $push: {
                            mandatoryCourses: {
                                course: course._id,
                                courseCode: course.courseCode,
                                courseName: course.courseName,
                                creditHours: course.creditHours,
                                mandatoryReason,
                                addedBy: staff._id,
                                addedAt: new Date(),
                            },
                        },
                        $set: {
                            lastEditedBy: staff._id,
                        },
                        // Query updates don't run your document hook.
                        $unset: {
                            mandatoryConfirmedAt: 1,
                        },
                        $inc: {
                            __v: 1,
                        },
                    },
                    {
                        new: true,
                        runValidators: true,
                    },
                );

            if (!updatedSchedule) {
                res.status(409).json({
                    error: "The schedule changed while adding the course. Refresh and try again.",
                });
                return;
            }

            res.status(200).json({
                message: "Mandatory course added to draft",
                schedule: updatedSchedule,
            });
        } catch (error) {
            next(error);
        }
    },
);

// Supporting Req 69: List eligible additional courses.
advisingScheduleRouter.get<{ studentId: string }>(
    "/:studentId/eligible-courses",
    requireAuth,
    async (req, res, next) => {
        try {
            if (
                req.user?.role !== "Advisor" &&
                req.user?.role !== "Coordinator"
            ) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const termId = req.query.termId;

            if (
                typeof termId !== "string" ||
                !mongoose.isObjectIdOrHexString(termId)
            ) {
                res.status(400).json({
                    error: "A valid termId is required",
                });
                return;
            }

            const [student, term] = await Promise.all([
                User.findOne({
                    role: "Advising Student",
                    "student.studentId": req.params.studentId.trim(),
                }).select("_id student.major student.currentSemester"),

                AcademicTerm.findById(termId).select("_id season"),
            ]);

            if (!student?.student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            if (!term) {
                res.status(404).json({
                    error: "Academic term not found",
                });
                return;
            }

            if (!term.season) {
                res.status(409).json({
                    error: "The selected term has no season configured",
                });
                return;
            }

            const schedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            });

            const options = await getAdditionalCourseOptions(
                student._id,
                student.student,
                term._id,
                term.season,
                schedule
                    ? [
                          ...schedule.mandatoryCourses,
                          ...schedule.additionalCourses,
                      ]
                    : [],
            );

            res.json({
                courses: options.eligibleCourses.map((course) => ({
                    _id: course._id,
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    creditHours: course.creditHours,
                    recommendedSemester: course.recommendedSemester,
                    prerequisites: course.prerequisites,
                })),
                unselectedMandatoryCourseIds:
                    options.unselectedMandatoryCourseIds,
            });
        } catch (error) {
            next(error);
        }
    },
);

// Req 71: Add an eligible non-mandatory course to the draft.
advisingScheduleRouter.post<{ studentId: string }>(
    "/:studentId/additional-courses",
    requireAuth,
    async (req, res, next) => {
        try {
            const staff = req.user;

            if (
                !staff ||
                (
                    staff.role !== "Advisor" &&
                    staff.role !== "Coordinator"
                )
            ) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const termId: unknown = req.body?.termId;
            const courseId: unknown = req.body?.courseId;

            if (
                typeof termId !== "string" ||
                !mongoose.isObjectIdOrHexString(termId) ||
                typeof courseId !== "string" ||
                !mongoose.isObjectIdOrHexString(courseId)
            ) {
                res.status(400).json({
                    error: "Valid termId and courseId are required",
                });
                return;
            }

            const [student, term] = await Promise.all([
                User.findOne({
                    role: "Advising Student",
                    "student.studentId": req.params.studentId.trim(),
                }).select(
                    "_id student.major student.currentSemester student.gpa",
                ),

                AcademicTerm.findById(termId)
                    .select("_id season isActive"),
            ]);

            if (!student?.student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            if (!term) {
                res.status(404).json({
                    error: "Academic term not found",
                });
                return;
            }

            if (!term.isActive) {
                res.status(409).json({
                    error: "Only schedules for the active term can be edited",
                });
                return;
            }

            if (!term.season) {
                res.status(409).json({
                    error: "The selected term has no season configured",
                });
                return;
            }

            const schedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            });

            if (!schedule) {
                res.status(404).json({
                    error: "Create a draft schedule first",
                });
                return;
            }

            if (schedule.status !== "draft") {
                res.status(409).json({
                    error: "Only draft schedules can be edited",
                });
                return;
            }

            const selectedCourses = [
                ...schedule.mandatoryCourses,
                ...schedule.additionalCourses,
            ];

            if (
                selectedCourses.some(
                    (entry) => entry.course.toString() === courseId,
                )
            ) {
                res.status(409).json({
                    error: "This course is already selected",
                });
                return;
            }

            const options = await getAdditionalCourseOptions(
                student._id,
                student.student,
                term._id,
                term.season,
                selectedCourses,
            );

            const course = options.eligibleCourses.find(
                (entry) => entry._id.toString() === courseId,
            );

            if (!course) {
                res.status(400).json({
                    error: "Course is not eligible as an additional course for this student and term",
                });
                return;
            }

            if (options.unselectedMandatoryCourseIds.length > 0) {
                res.status(409).json({
                    error: "Select mandatory courses or obtain approved removals before adding additional courses",
                    unselectedMandatoryCourseIds:
                        options.unselectedMandatoryCourseIds,
                });
                return;
            }

            const { currentSemester, gpa } = student.student;

            if (
                gpa === undefined ||
                !Number.isFinite(gpa) ||
                gpa < 0.7 ||
                gpa > 5 ||
                !Number.isInteger(currentSemester) ||
                currentSemester < 3 ||
                currentSemester > 10
            ) {
                res.status(409).json({
                    error: "A valid semester and GPA are required to calculate the credit allowance",
                });
                return;
            }

            if (
                !Number.isFinite(course.creditHours) ||
                course.creditHours < 0
            ) {
                res.status(409).json({
                    error: "The course has invalid credit hours",
                });
                return;
            }

            const allowance = calculateCreditAllowance(
                currentSemester,
                gpa,
            );

            const selectedHours = selectedCourses.reduce(
                (total, entry) => total + entry.creditHours,
                0,
            );

            const newSelectedHours = selectedHours + course.creditHours;

            if (newSelectedHours > allowance.allowedHours) {
                res.status(409).json({
                    error: "This course exceeds the student's base credit allowance",
                    selectedHours,
                    courseHours: course.creditHours,
                    baseAllowedHours: allowance.allowedHours,
                    shortfallHours:
                        newSelectedHours - allowance.allowedHours,
                });
                return;
            }

            const snapshot = schedule.toObject();

            const updatedSchedule =
                await AdvisingSchedule.findOneAndUpdate(
                    {
                        _id: schedule._id,
                        status: "draft",
                        __v: schedule.__v,
                        mandatoryCourses: snapshot.mandatoryCourses,
                        additionalCourses: snapshot.additionalCourses,
                    },
                    {
                        $push: {
                            additionalCourses: {
                                course: course._id,
                                courseCode: course.courseCode,
                                courseName: course.courseName,
                                creditHours: course.creditHours,
                                addedBy: staff._id,
                                addedAt: new Date(),
                            },
                        },
                        $set: {
                            lastEditedBy: staff._id,
                        },
                        $inc: {
                            __v: 1,
                        },
                    },
                    {
                        new: true,
                        runValidators: true,
                    },
                );

            if (!updatedSchedule) {
                res.status(409).json({
                    error: "The schedule changed while adding the course. Refresh and try again.",
                });
                return;
            }

            res.json({
                message: "Additional course added to draft",
                schedule: updatedSchedule,
            });
        } catch (error) {
            next(error);
        }
    },
);

// Req 72: Remove a non-mandatory course from an active-term draft.
advisingScheduleRouter.delete<{
    studentId: string;
    courseId: string;
}>(
    "/:studentId/additional-courses/:courseId",
    requireAuth,
    async (req, res, next) => {
        try {
            const staff = req.user;

            if (
                !staff ||
                (
                    staff.role !== "Advisor" &&
                    staff.role !== "Coordinator"
                )
            ) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { courseId } = req.params;
            const termId = req.query.termId;

            if (
                typeof termId !== "string" ||
                !mongoose.isObjectIdOrHexString(termId) ||
                !mongoose.isObjectIdOrHexString(courseId)
            ) {
                res.status(400).json({
                    error: "Valid termId and courseId are required",
                });
                return;
            }

            const [student, term] = await Promise.all([
                User.findOne({
                    role: "Advising Student",
                    "student.studentId": req.params.studentId.trim(),
                }).select("_id"),

                AcademicTerm.findById(termId)
                    .select("_id isActive"),
            ]);

            if (!student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            if (!term) {
                res.status(404).json({
                    error: "Academic term not found",
                });
                return;
            }

            if (!term.isActive) {
                res.status(409).json({
                    error: "Only schedules for the active term can be edited",
                });
                return;
            }

            const schedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            });

            if (!schedule) {
                res.status(404).json({
                    error: "No advising schedule exists for this student and term",
                });
                return;
            }

            if (schedule.status !== "draft") {
                res.status(409).json({
                    error: "Only draft schedules can be edited",
                });
                return;
            }

            const courseObjectId = new mongoose.Types.ObjectId(courseId);

            const isMandatory = schedule.mandatoryCourses.some(
                (entry) => entry.course.equals(courseObjectId),
            );

            if (isMandatory) {
                res.status(400).json({
                    error: "This endpoint only removes additional courses",
                });
                return;
            }

            const isSelected = schedule.additionalCourses.some(
                (entry) => entry.course.equals(courseObjectId),
            );

            if (!isSelected) {
                res.status(404).json({
                    error: "Additional course is not selected in this draft",
                });
                return;
            }

            const snapshot = schedule.toObject();

            const updatedSchedule =
                await AdvisingSchedule.findOneAndUpdate(
                    {
                        _id: schedule._id,
                        status: "draft",
                        __v: schedule.__v,
                        mandatoryCourses: snapshot.mandatoryCourses,
                        additionalCourses: snapshot.additionalCourses,
                        selectedSlots: snapshot.selectedSlots,
                    },
                    {
                        $pull: {
                            additionalCourses: {
                                course: courseObjectId,
                            },
                            selectedSlots: {
                                course: courseObjectId,
                            },
                        },
                        $set: {
                            lastEditedBy: staff._id,
                        },
                        $inc: {
                            __v: 1,
                        },
                    },
                    {
                        new: true,
                        runValidators: true,
                    },
                );

            if (!updatedSchedule) {
                res.status(409).json({
                    error: "The schedule changed while removing the course. Refresh and try again.",
                });
                return;
            }

            res.json({
                message: "Additional course removed from draft",
                schedule: updatedSchedule,
            });
        } catch (error) {
            next(error);
        }
    },
);