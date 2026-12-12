import { validateSelectedDraft, DraftTransferError } from "../schedules/advisingDraftTransfer.js";
import { Router, type Request } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validate } from "../../middleware/validate.js";
import { User, type UserDocument } from "../users/User.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AdvisingSchedule, type AdvisingScheduleDocument } from "./AdvisingSchedule.js";
import { AdvisingScheduleHistory } from "./AdvisingScheduleHistory.js";
import { findUnresolvedApprovalOrPaymentBlocker } from "./processingBlockers.js";
import { calculateCreditAllowance } from "./creditAllowance.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import MandatoryCourseRemovalRequest from "../advising_requests/MandatoryCourseRemoval.js";
import {
    CourseOffering,
    findOfferingSession,
    getAllOfferingSessions,
} from "../offerings/CourseOffering.js";
import { Notification } from "../notifications/Notification.js";
import { notify } from "../notifications/notify.js";
import { SlotChangeRequest } from "../slotChanges/SlotChangeRequest.js";
import {
    StudentSchedule,
    type StudentScheduleDocument,
} from "../schedules/StudentSchedule.js";
import {
    AdvisingSlotError,
    assertNoClash,
    releaseSlot,
    requiredSlotTypes,
    requiredSlotCounts,
    reserveSlot,
    scheduleSlotCompleteness,
    selectedOfferingSlots,
    slotsOverlap,
} from "./advisingSlots.js";

import { settledExtraHours, hasUnsettledApproval } from "../payments/settledAllowance.js";
import { bachelorRouter } from "./bachelor.route.js";
import { scheduleHistoryRouter } from "./advisingScheduleHistory.route.js";
import { isOfferingEligible } from "../offerings/offeringEligibility.js";
import { ElectiveWindow } from "../electives/ElectiveWindow.js";
import { ElectiveSelection } from "../electives/ElectiveSelection.js";
export const advisingScheduleRouter = Router();

// Req 123: mounted before the "/:studentId" handlers so "schedule-history" is
// never read as a student ID.
advisingScheduleRouter.use("/schedule-history", scheduleHistoryRouter);

const reopenScheduleBodySchema = z.object({
    termId: z.string().min(1),
    reason: z
        .string()
        .trim()
        .min(1, "A reopening reason is required")
        .max(1000, "The reopening reason cannot exceed 1000 characters"),
});
advisingScheduleRouter.use("/:studentId", requireAuth, async (req, res, next) => {
    try {
        if (!["POST", "PATCH", "DELETE", "PUT"].includes(req.method) || !req.user || !["Advisor", "Coordinator"].includes(req.user.role)) { next(); return; }
        const student = await User.findOne({ "student.studentId": String(req.params.studentId) }).select("_id");
        const key = req.body?.termId ?? req.query.termId;
        if (key && !mongoose.isValidObjectId(String(key))) { next(); return; }
        const term = await AcademicTerm.findOne(key ? { _id: key } : { isActive: true }).select("_id");
        if (student && term && await hasUnsettledApproval(student._id, term._id)) {
            res.status(409).json({ error: "This approved request is awaiting settlement. Course selection is locked until settlement completes." }); return;
        }
        next();
    } catch (error) { next(error); }
});
advisingScheduleRouter.use("/:studentId/bachelor-project", bachelorRouter);
advisingScheduleRouter.use("/:studentId", requireAuth, async(req,res,next)=>{
    if(req.method!=="POST" || !/\/(mandatory-courses|additional-courses)/.test(req.path)) {next();return;}
    if(mongoose.isValidObjectId(req.body?.courseId) && await Course.exists({_id:req.body.courseId,courseType:"project",courseName:/bachelor/i})) {res.status(409).json({error:"Use the bachelor-project controls to select the project and its season."});return;}
    const student=await User.findOne({"student.studentId":String(req.params.studentId)}).select("_id");
    if(student && await AdvisingSchedule.exists({studentId:student._id,termId:req.body?.termId,"bachelorProject.course":{$exists:true}})) {res.status(409).json({error:"Courses accompanying the bachelor project require extra-hours approval and settlement."});return;}
    next();
});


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
    const { student, termSeason, completedCourseCodes, excludedCourseIds } = context;

    if (excludedCourseIds.has(course._id.toString())) {
        return false;
    }

    if (!offering.isPublished) {
        return false;
    }

    if (course.offeringSeason !== termSeason) {
        return false;
    }

    if (course.recommendedSemester % 2 !== student.currentSemester % 2) {
        return false;
    }

    const groupEligible = isOfferingEligible(
        offering.eligibleGroups,
        student.major,
        student.currentSemester,
    );

    return groupEligible && course.prerequisites.every((code) => completedCourseCodes.has(code));
}

export async function getAdditionalCourseOptions(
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
        .select("course status")
        .session(session ?? null)
        .lean();
    const approvedRemovals = await MandatoryCourseRemovalRequest.find({
        student: studentId,
        status: "Approved",
    })
        .select("course")
        .session(session ?? null)
        .lean();
    const offerings = await CourseOffering.find({
        term: termId,
        isPublished: true,
    })
        .select("course isPublished eligibleGroups")
        .session(session ?? null)
        .lean();
    const publishedCourseIds = new Set(offerings.map((offering) => offering.course.toString()));
    const resolvedIds = new Set(
        records
            .filter((record) => record.status === "completed" || record.status === "current")
            .map((record) => record.course.toString()),
    );

    const approvedRemovalIds = new Set(approvedRemovals.map((entry) => entry.course.toString()));

    const mandatoryCandidateIds = new Set(
        records
            .filter(
                (record) =>
                    (record.status === "failed" || record.status === "unattended") &&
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

    const selectedIds = new Set(selectedCourses.map((entry) => entry.course.toString()));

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
        completedCourseCodes: new Set(completedCourses.map((course) => course.courseCode)),
        excludedCourseIds,
    };

    // Sprint 3, Req 139: in a term with elective selection, an elective course is
    // offered here only once the Advisor has approved it among the student's
    // ranked choices. Elective placeholders ("ELEC 9-I") and other courses are
    // unaffected, and so are terms without an elective window.
    const electiveWindow = await ElectiveWindow.exists({ term: termId }).session(session ?? null);
    const approvedElectiveIds = new Set<string>();
    if (electiveWindow) {
        const selection = await ElectiveSelection.findOne({ student: studentId, term: termId })
            .select("choices")
            .session(session ?? null)
            .lean();
        for (const choice of selection?.choices ?? []) {
            if (choice.status === "approved") approvedElectiveIds.add(choice.course.toString());
        }
    }
    const electiveAllowed = (course: { _id: mongoose.Types.ObjectId; courseType?: string; courseCode: string }) =>
        !electiveWindow ||
        course.courseType !== "elective" ||
        /^ELEC\b/i.test(course.courseCode) ||
        approvedElectiveIds.has(course._id.toString());

    const eligibleCourses = courses.filter(
        (course) =>
            electiveAllowed(course) &&
            offerings.some(
                (offering) =>
                    offering.course.toString() === course._id.toString() &&
                    isEligibleAdditionalCourse(course, offering, context),
            ),
    );

    const unselectedMandatoryCourseIds = [...mandatoryCandidateIds].filter(
        (id) => !selectedIds.has(id),
    );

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
    return (
        Array.isArray(value) &&
        value.every((id) => typeof id === "string" && mongoose.isObjectIdOrHexString(id))
    );
}

function getCreditDetails(
    courses: readonly { creditHours: number }[],
    semester: number | undefined,
    gpa: number | undefined,
) {
    const selectedHours = courses.reduce((total, course) => total + course.creditHours, 0);
    const validProfile =
        semester !== undefined &&
        gpa !== undefined &&
        Number.isInteger(semester) &&
        semester >= 3 &&
        semester <= 10 &&
        Number.isFinite(gpa) &&
        gpa >= 0.7 &&
        gpa <= 5;
    const allowance = validProfile ? calculateCreditAllowance(semester, gpa) : null;

    return {
        creditSummary: {
            selectedHours,
            standardHours: allowance?.standardHours ?? null,
            baseAllowedHours: allowance?.allowedHours ?? null,
            isOnProbation: allowance?.isOnProbation ?? null,
        },
        creditAllowanceError: validProfile
            ? null
            : "A valid semester and GPA are required to calculate the credit allowance.",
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

            if (staff.role !== "Advisor" && staff.role !== "Coordinator") {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            // This is the university student ID, not a MongoDB ObjectId.
            const studentId = req.params.studentId.trim();
            const termId: unknown = req.body?.termId;

            if (typeof termId !== "string" || !mongoose.isObjectIdOrHexString(termId)) {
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

            const term = await AcademicTerm.findById(termId).select("_id isActive");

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
                    error: "A schedule already exists for this term and is no longer a draft",
                });
                return;
            }
            await User.updateOne(
    {
        _id: student._id,
        "student.workflow.status": "Not Started",
    },
    {
        $set: {
            "student.workflow.status": "Draft",
            "student.workflow.termId": term._id,
            "student.workflow.updatedAt": new Date(),
        },
    },
    { runValidators: true },
);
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
// Advisor/Coordinator schedule list.
// Schedule status comes exclusively from AdvisingSchedule.
advisingScheduleRouter.get("/", requireAuth, async (req, res, next) => {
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
            termId !== undefined &&
            (
                typeof termId !== "string" ||
                !mongoose.isObjectIdOrHexString(termId)
            )
        ) {
            res.status(400).json({ error: "A valid termId is required" });
            return;
        }

        const term = await AcademicTerm.findOne(
            termId === undefined
                ? { isActive: true }
                : { _id: termId },
        ).select("_id name isActive");

        if (!term) {
            res.status(404).json({ error: "Academic term not found" });
            return;
        }

        const search =
            typeof req.query.search === "string"
                ? req.query.search.trim()
                : "";

        const escapedSearch = search.replace(
            /[.*+?^${}()|[\]\\]/g,
            "\\$&",
        );

        const students = await User.find({
            role: "Advising Student",
            ...(search
                ? {
                      $or: [
                          {
                              fullName: {
                                  $regex: escapedSearch,
                                  $options: "i",
                              },
                          },
                          {
                              email: {
                                  $regex: escapedSearch,
                                  $options: "i",
                              },
                          },
                          {
                              "student.studentId": {
                                  $regex: escapedSearch,
                                  $options: "i",
                              },
                          },
                      ],
                  }
                : {}),
        })
            .select(
                "_id fullName email student.studentId student.major student.currentSemester",
            )
            .sort({ fullName: 1, _id: 1 });

        const schedules = await AdvisingSchedule.find({
            termId: term._id,
            studentId: {
                $in: students.map((student) => student._id),
            },
        }).select("_id studentId status updatedAt");

        const scheduleByStudent = new Map(
            schedules.map((schedule) => [
                String(schedule.studentId),
                schedule,
            ]),
        );

        res.json({
            term: {
                id: String(term._id),
                name: term.name,
                isActive: term.isActive,
            },
            students: students
                .filter((student) => student.student)
                .map((student) => {
                    const schedule = scheduleByStudent.get(
                        String(student._id),
                    );

                    return {
                        studentId: student.student!.studentId,
                        fullName: student.fullName,
                        email: student.email,
                        major: student.student!.major,
                        currentSemester:
                            student.student!.currentSemester,
                        schedule: schedule
                            ? {
                                  id: String(schedule._id),
                                  status: schedule.status,
                                  updatedAt: schedule.updatedAt,
                              }
                            : null,
                    };
                }),
        });
    } catch (error) {
        next(error);
    }
});

// View an existing schedule in any status, including past terms.
advisingScheduleRouter.get<{ studentId: string }>(
    "/:studentId",
    requireAuth,
    async (req, res, next) => {
        try {
            if (req.user?.role !== "Advisor" && req.user?.role !== "Coordinator") {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const studentId = req.params.studentId.trim();
            const termId = req.query.termId;

            if (
                termId !== undefined &&
                (typeof termId !== "string" || !mongoose.isObjectIdOrHexString(termId))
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
                termId === undefined ? { isActive: true } : { _id: termId },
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

            const selectedHours = [
    ...schedule.mandatoryCourses,
    ...schedule.additionalCourses,
    ...(schedule.bachelorProject ? [schedule.bachelorProject] : []),
].reduce((total, course) => total + course.creditHours, 0);

const semester = student.student?.currentSemester;
const gpa = student.student?.gpa;

let creditAllowance = null;
let creditAllowanceError: string | null = null;

if (
    semester === undefined ||
    gpa === undefined ||
    !Number.isInteger(semester) ||
    semester < 3 ||
    semester > 10 ||
    !Number.isFinite(gpa) ||
    gpa < 0.7 ||
    gpa > 5
) {
    creditAllowanceError =
        "A valid semester and GPA are required to calculate the credit allowance.";
} else {
    creditAllowance = calculateCreditAllowance(semester, gpa);
}

const approvedExtraHours = await settledExtraHours(student._id, term._id);
res.json({
    schedule,
    creditSummary: {
        selectedHours,
        standardHours: creditAllowance?.standardHours ?? null,
        baseAllowedHours: creditAllowance?.allowedHours ?? null,
        approvedExtraHours,
        effectiveAllowedHours: creditAllowance ? Math.min(34, creditAllowance.allowedHours + approvedExtraHours) : null,
        isOnProbation: creditAllowance?.isOnProbation ?? null,
    },
    creditAllowanceError,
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

            const { termId, expectedUpdatedAt, mandatoryCourseIds, additionalCourseIds } =
                req.body ?? {};
            if (
                typeof termId !== "string" ||
                !mongoose.isObjectIdOrHexString(termId) ||
                typeof expectedUpdatedAt !== "string" ||
                !Number.isFinite(Date.parse(expectedUpdatedAt)) ||
                !isCourseIdList(mandatoryCourseIds) ||
                !isCourseIdList(additionalCourseIds)
            ) {
                res.status(400).json({
                    error: "A valid termId, expectedUpdatedAt and both course-ID arrays are required",
                });
                return;
            }

            const mandatoryIds = mandatoryCourseIds.map((id) =>
                new mongoose.Types.ObjectId(id).toHexString(),
            );
            const additionalIds = additionalCourseIds.map((id) =>
                new mongoose.Types.ObjectId(id).toHexString(),
            );
            const selectedIds = new Set([...mandatoryIds, ...additionalIds]);
            if (selectedIds.size !== mandatoryIds.length + additionalIds.length) {
                res.status(400).json({ error: "Each course can be selected only once" });
                return;
            }

            const result = await mongoose.connection.transaction(async (session) => {
                const student = await User.findOne({
                    role: "Advising Student",
                    "student.studentId": req.params.studentId.trim(),
                })
                    .select("_id student.major student.currentSemester student.gpa")
                    .session(session);
                if (!student?.student) {
                    throw new DraftSaveError(404, "Advising student not found");
                }

                const term = await AcademicTerm.findById(termId)
                    .select("_id season isActive")
                    .session(session);
                if (!term) throw new DraftSaveError(404, "Academic term not found");
                if (!term.isActive) {
                    throw new DraftSaveError(
                        409,
                        "Only schedules for the active term can be edited",
                    );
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
                    throw new DraftSaveError(
                        409,
                        "This draft changed since you opened it. Refresh the page before saving again.",
                    );
                }

                if (schedule.bachelorProject) {
                    throw new DraftSaveError(409, "Use the bachelor extra-hours controls to change accompanying courses");
                }
                const snapshot = schedule.toObject();
                // Pass no selected courses so eligibility includes courses being retained.
                const options = await getAdditionalCourseOptions(
                    student._id,
                    student.student,
                    term._id,
                    term.season,
                    [],
                    session,
                );
                const selectedMandatoryIds = new Set(mandatoryIds);
                const missingMandatoryIds = [...options.mandatoryReasons.keys()].filter(
                    (id) => !selectedMandatoryIds.has(id),
                );
                const previousAdditionalIds = new Set(
                    snapshot.additionalCourses.map((course) => course.course.toString()),
                );
                const newAdditionalIds = additionalIds.filter(
                    (id) => !previousAdditionalIds.has(id),
                );
                // An incomplete draft may keep its existing additional courses.
                // Only newly added additional courses require all mandatory courses.
                if (newAdditionalIds.length > 0 && missingMandatoryIds.length > 0) {
                    throw new DraftSaveError(
                        409,
                        "Select all mandatory courses before adding additional courses",
                    );
                }

                const eligibleAdditionalIds = new Set(
                    options.eligibleCourses.map((course) => course._id.toString()),
                );
                if (newAdditionalIds.some((id) => !eligibleAdditionalIds.has(id))) {
                    throw new DraftSaveError(
                        400,
                        "An additional course is no longer eligible for this student and term",
                    );
                }
                // Reclassification cannot turn a mandatory obligation into an additional course.
                if (additionalIds.some((id) => options.mandatoryReasons.has(id))) {
                    throw new DraftSaveError(
                        400,
                        "A mandatory course must be selected in the mandatory list",
                    );
                }

                const courses = await Course.find({ _id: { $in: [...selectedIds] } }).session(
                    session,
                );
                const coursesById = new Map(
                    courses.map((course) => [course._id.toString(), course]),
                );
                if (courses.length !== selectedIds.size) {
                    throw new DraftSaveError(400, "A selected course no longer exists");
                }

                const now = new Date();
                const mandatoryCourses = mandatoryIds.map((id) => {
                    const course = coursesById.get(id);
                    const mandatoryReason = options.mandatoryReasons.get(id);
                    if (!course || !mandatoryReason) {
                        throw new DraftSaveError(
                            400,
                            "A selected course is no longer a mandatory-course candidate",
                        );
                    }
                    const previous = snapshot.mandatoryCourses.find(
                        (entry) => entry.course.toString() === id,
                    );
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
                    const previous = snapshot.additionalCourses.find(
                        (entry) => entry.course.toString() === id,
                    );
                    return (
                        previous ?? {
                            course: course._id,
                            courseCode: course.courseCode,
                            courseName: course.courseName,
                            creditHours: course.creditHours,
                            addedBy: staff._id,
                            addedAt: now,
                        }
                    );
                });
                const selectedCourses = [...mandatoryCourses, ...additionalCourses];
                if (
                    selectedCourses.some(
                        (course) => !Number.isFinite(course.creditHours) || course.creditHours < 0,
                    )
                ) {
                    throw new DraftSaveError(409, "A selected course has invalid credit hours");
                }
                const creditDetails = getCreditDetails(
                    selectedCourses,
                    student.student.currentSemester,
                    student.student.gpa,
                );
                const previousIds = new Set(
                    [...snapshot.mandatoryCourses, ...snapshot.additionalCourses].map((course) =>
                        course.course.toString(),
                    ),
                );
                const hasNewCourses = [...selectedIds].some((id) => !previousIds.has(id));
                const baseHours = creditDetails.creditSummary.baseAllowedHours;
                const allowedHours = baseHours === null ? null : Math.min(34, baseHours + await settledExtraHours(student._id, term._id));
                if (hasNewCourses && (allowedHours === null || creditDetails.creditAllowanceError)) {
                    throw new DraftSaveError(409,
                        "A valid semester and GPA are required before adding courses");
                }
                if (
                    hasNewCourses &&
                    allowedHours !== null &&
                    creditDetails.creditSummary.selectedHours > allowedHours
                ) {
                    throw new DraftSaveError(
                        409,
                        "The selected courses exceed the student's base credit allowance",
                    );
                }

                const removedSlots = snapshot.selectedSlots.filter(
                    (slot) => !selectedIds.has(slot.course.toString()),
                );
                const selectedSlots = snapshot.selectedSlots.filter((slot) =>
                    selectedIds.has(slot.course.toString()),
                );
                schedule.set({ mandatoryCourses, additionalCourses, selectedSlots });
                await schedule.validate();

                // Release each removed reservation once, in the same transaction as the draft.
                const releasedSlots = new Set<string>();
                for (const slot of removedSlots) {
                    const key = `${slot.offering}:${slot.slotId}`;
                    if (releasedSlots.has(key)) continue;
                    try {
                        await releaseSlot(slot.offering, slot.slotId, session);
                    } catch (error) {
                        if (!(error instanceof AdvisingSlotError)) throw error;
                        throw new DraftSaveError(
                            409,
                            "A removed course's seat reservation could not be released. Refresh and try again.",
                        );
                    }
                    releasedSlots.add(key);
                }

                const mandatoryChanged =
                    snapshot.mandatoryCourses.length !== mandatoryIds.length ||
                    snapshot.mandatoryCourses.some(
                        (course) => !selectedMandatoryIds.has(course.course.toString()),
                    );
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
                        $set: {
                            mandatoryCourses,
                            additionalCourses,
                            selectedSlots,
                            lastEditedBy: staff._id,
                        },
                        ...(mandatoryChanged ? { $unset: { mandatoryConfirmedAt: 1 } } : {}),
                        $inc: { __v: 1 },
                    },
                    { new: true, runValidators: true, session },
                );
                if (!updatedSchedule) {
                    throw new DraftSaveError(
                        409,
                        "The draft changed while saving. Refresh the page and try again.",
                    );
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

            if (!staff || (staff.role !== "Advisor" && staff.role !== "Coordinator")) {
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
            }).select("_id student.currentSemester student.gpa");

            if (!student || !student.student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            const term = await AcademicTerm.findById(termId).select("_id isActive");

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
                    error: "This mandatory course has no published offering in the active term",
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
                (record) => record.status === "completed" || record.status === "current",
            );

            const mandatoryReason = records.some((record) => record.status === "failed")
                ? "failed"
                : records.some((record) => record.status === "unattended")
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

            if (!Number.isFinite(course.creditHours) || course.creditHours < 0) {
                res.status(409).json({
                    error: "The course has invalid credit hours",
                });
                return;
            }

            const allowance = calculateCreditAllowance(
                currentSemester,
                gpa,
            );
            allowance.allowedHours = Math.min(34, allowance.allowedHours + await settledExtraHours(student._id, term._id));

            const selectedHours = [
                ...schedule.mandatoryCourses,
                ...schedule.additionalCourses,
            ].reduce((total, entry) => total + entry.creditHours, 0);

            const newSelectedHours = selectedHours + course.creditHours;

            if (newSelectedHours > allowance.allowedHours) {
                res.status(409).json({
                    error: "This course exceeds the student's base credit allowance",
                    selectedHours,
                    courseHours: course.creditHours,
                    baseAllowedHours: allowance.allowedHours,
                    shortfallHours: newSelectedHours - allowance.allowedHours,
                });
                return;
            }

            // Match the course arrays we checked so concurrent
            // course edits cannot bypass the allowance or duplicate check.
            const updatedSchedule = await AdvisingSchedule.findOneAndUpdate(
                {
                    _id: schedule._id,
                    status: "draft",
                    __v: schedule.__v,
                    mandatoryCourses: schedule.toObject().mandatoryCourses,
                    additionalCourses: schedule.toObject().additionalCourses,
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
            if (req.user?.role !== "Advisor" && req.user?.role !== "Coordinator") {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const termId = req.query.termId;

            if (typeof termId !== "string" || !mongoose.isObjectIdOrHexString(termId)) {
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
                schedule ? [...schedule.mandatoryCourses, ...schedule.additionalCourses] : [],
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
                unselectedMandatoryCourseIds: options.unselectedMandatoryCourseIds,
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

            if (!staff || (staff.role !== "Advisor" && staff.role !== "Coordinator")) {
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
                }).select("_id student.major student.currentSemester student.gpa"),

                AcademicTerm.findById(termId).select("_id season isActive"),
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

            const selectedCourses = [...schedule.mandatoryCourses, ...schedule.additionalCourses];

            if (selectedCourses.some((entry) => entry.course.toString() === courseId)) {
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
                    unselectedMandatoryCourseIds: options.unselectedMandatoryCourseIds,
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

            if (!Number.isFinite(course.creditHours) || course.creditHours < 0) {
                res.status(409).json({
                    error: "The course has invalid credit hours",
                });
                return;
            }

            const allowance = calculateCreditAllowance(
                currentSemester,
                gpa,
            );
            allowance.allowedHours = Math.min(34, allowance.allowedHours + await settledExtraHours(student._id, term._id));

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
                    shortfallHours: newSelectedHours - allowance.allowedHours,
                });
                return;
            }

            const snapshot = schedule.toObject();

            const updatedSchedule = await AdvisingSchedule.findOneAndUpdate(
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

// Req 72: autosaved course removal releases its reserved class seats atomically.
advisingScheduleRouter.delete<{studentId: string; courseId: string}>(
    "/:studentId/additional-courses/:courseId", requireAuth, async (req,res,next) => {
        try {
            if (!staffCanEdit(req)) return void res.status(403).json({error:"Forbidden"});
            const termId=requiredStringId(req.query.termId,"termId");
            const courseId=requiredStringId(req.params.courseId,"courseId");
            const schedule=await mongoose.connection.transaction(async(session)=>{
                const {schedule}=await loadDraftForSlotChange(req.params.studentId.trim(),String(termId),session);
                if (schedule.mandatoryCourses.some(c=>c.course.equals(courseId)))
                    throw new AdvisingSlotError("This endpoint only removes additional courses",400);
                if (!schedule.additionalCourses.some(c=>c.course.equals(courseId)))
                    throw new AdvisingSlotError("Additional course is not selected in this draft",404);
                for(const slot of schedule.selectedSlots.filter(slot=>slot.course.equals(courseId)))
                    await releaseSlot(slot.offering,slot.slotId,session);
                schedule.selectedSlots=schedule.selectedSlots.filter(slot=>!slot.course.equals(courseId));
                schedule.additionalCourses=schedule.additionalCourses.filter(c=>!c.course.equals(courseId));
                schedule.lastEditedBy=req.user!._id;
                await schedule.save({session});
                return schedule;
            });
            res.json({message:"Additional course removed from draft",schedule});
        } catch(error){
            if(error instanceof AdvisingSlotError) return void res.status(error.status).json({error:error.message});
            next(error);
        }
    });

function staffCanEdit(req: Request): boolean {
    return req.user?.role === "Advisor" || req.user?.role === "Coordinator";
}

async function loadDraftForSlotChange(
    studentNumber: string,
    termId: string,
    session?: mongoose.ClientSession,
) {
    const student = await User.findOne({
        role: "Advising Student",
        "student.studentId": studentNumber,
    }).session(session ?? null);
    if (!student) throw new AdvisingSlotError("Advising student not found", 404);
    const term = await AcademicTerm.findById(termId).session(session ?? null);
    if (!term) throw new AdvisingSlotError("Academic term not found", 404);
    if (!term.isActive)
        throw new AdvisingSlotError("Only schedules for the active term can be edited");
    const schedule = await AdvisingSchedule.findOne({
        studentId: student._id,
        termId: term._id,
    }).session(session ?? null);
    if (!schedule) throw new AdvisingSlotError("Create a draft schedule first", 404);
    if (schedule.status !== "draft")
        throw new AdvisingSlotError("Only draft schedules can be edited");
    return { student, term, schedule };
}

function requiredStringId(value: unknown, name: string): mongoose.Types.ObjectId {
    if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value))
        throw new AdvisingSlotError(`A valid ${name} is required`, 400);
    return new mongoose.Types.ObjectId(value);
}

function requiredStudentNumber(req: Request): string {
    const value = req.params.studentId;
    if (typeof value !== "string" || !value.trim()) {
        throw new AdvisingSlotError("A valid student ID is required", 400);
    }
    return value.trim();
}

type ValidationIssue = {
    code: string;
    message: string;
    severity: "blocking" | "warning";
    courseId?: string;
    courseCode?: string;
    courseName?: string;
    relatedCourseIds?: string[];
    slotId?: string;
};

async function getDraftValidationIssues(
    student: UserDocument,
    schedule: AdvisingScheduleDocument,
    term: { _id: mongoose.Types.ObjectId; season: string },
    session?: mongoose.ClientSession,
): Promise<ValidationIssue[]> {
    if (!student.student) throw new AdvisingSlotError("Advising student not found", 404);
    const issues: ValidationIssue[] = [];
    try {
        await validateSelectedDraft(student, term);
    } catch (error) {
        if (!(error instanceof DraftTransferError)) throw error;
        issues.push({code: "COURSE_PLAN_INVALID", message: error.message, severity: "blocking"});
    }
    const selectedCourses = [...schedule.mandatoryCourses, ...schedule.additionalCourses,
        ...(schedule.bachelorProject ? [schedule.bachelorProject] : [])];
    const options = await getAdditionalCourseOptions(
        student._id,
        student.student,
        term._id,
        term.season,
        selectedCourses,
        session,
    );
    const unselectedMandatoryCourses = await Course.find({
        _id: { $in: options.unselectedMandatoryCourseIds },
    })
        .select("courseCode courseName")
        .lean();
    const unselectedMandatoryById = new Map(
        unselectedMandatoryCourses.map((course) => [String(course._id), course]),
    );
    for (const id of options.unselectedMandatoryCourseIds) {
        const course = unselectedMandatoryById.get(id);
        issues.push({
            code: "MISSING_MANDATORY_COURSE",
            message: course
                ? `${course.courseCode} is a failed or unattended mandatory course and has not been selected.`
                : "A failed or unattended mandatory course has not been selected.",
            severity: "blocking",
            courseId: id,
            courseCode: course?.courseCode,
            courseName: course?.courseName,
        });
    }
    for (const missing of await scheduleSlotCompleteness(schedule, session)) {
        issues.push({
            code: "MISSING_REQUIRED_SLOT",
            message: `${missing.course.courseCode} is missing a ${missing.type.toLowerCase()} assignment.`,
            severity: "blocking",
            courseId: String(missing.course._id),
            courseCode: missing.course.courseCode,
            courseName: missing.course.courseName,
        });
    }
    const courses = await Course.find({
        _id: { $in: selectedCourses.map((entry) => entry.course) },
    })
        .session(session ?? null)
        .lean();
    const passed = await AcademicRecord.find({ student: student._id, status: "completed" })
        .populate("course", "courseCode")
        .session(session ?? null)
        .lean();
    const passedCodes = new Set(
        passed.flatMap((record) => {
            const course = record.course as unknown;
            return course &&
                typeof course === "object" &&
                "courseCode" in course &&
                typeof course.courseCode === "string"
                ? [course.courseCode]
                : [];
        }),
    );
    const offerings = await CourseOffering.find({
        term: term._id,
        course: { $in: courses.map((course) => course._id) },
    })
        .session(session ?? null)
        .lean();
    for (const course of courses) {
        if (String(course._id) !== String(schedule.bachelorProject?.course) && !course.prerequisites.every((code) => passedCodes.has(code))) {
            issues.push({
                code: "UNMET_PREREQUISITES",
                message: `${course.courseCode} has unmet prerequisites.`,
                severity: "blocking",
                courseId: String(course._id),
                courseCode: course.courseCode,
                courseName: course.courseName,
            });
        }
        if (
            !offerings.some(
                (offering) => offering.course.equals(course._id) && offering.isPublished,
            )
        ) {
            issues.push({
                code: "UNPUBLISHED_OFFERING",
                message: `${course.courseCode} has no published offering for this term.`,
                severity: "blocking",
                courseId: String(course._id),
                courseCode: course.courseCode,
                courseName: course.courseName,
            });
        }
    }
    const assigned = await selectedOfferingSlots(schedule, session);
    const assignedByKey = new Map(
        assigned.map((entry) => [
            `${entry.selected.offering.toString()}:${entry.selected.slotId.toString()}`,
            entry,
        ]),
    );
    const courseById = new Map(courses.map((course) => [String(course._id), course]));
    for (const selected of schedule.selectedSlots) {
        const key = `${selected.offering.toString()}:${selected.slotId.toString()}`;
        const resolved = assignedByKey.get(key);
        const course = courseById.get(String(selected.course));
        if (
            !resolved ||
            !course ||
            !resolved.offering.course.equals(selected.course) ||
            !resolved.offering.term.equals(term._id) ||
            !resolved.offering.isPublished ||
            requiredSlotCounts(course)[resolved.slot.type] === 0
        ) {
            issues.push({
                code: "INVALID_SELECTED_SLOT",
                message: "An assigned slot must belong to this course's published offering for the active term.",
                severity: "blocking",
                courseId: String(selected.course),
                slotId: String(selected.slotId),
            });
        }
    }
    assigned.forEach(({ selected, slot }, index) => {
        if (slot.assignedCount > slot.maxCapacity) {
            issues.push({
                code: "OVER_CAPACITY_SLOT",
                message: "An assigned slot is over capacity.",
                severity: "blocking",
                courseId: String(selected.course),
                slotId: String(selected.slotId),
            });
        }
        const overlapping = assigned
            .slice(index + 1)
            .filter(({ slot: other }) => slotsOverlap(slot, other));
        if (overlapping.length > 0) {
            issues.push({
                code: "TIMETABLE_OVERLAP",
                message: "Assigned slots overlap in the timetable.",
                severity: "blocking",
                relatedCourseIds: [
                    String(selected.course),
                    ...overlapping.map(({ selected: other }) => String(other.course)),
                ],
                slotId: String(selected.slotId),
            });
        }
    });
    try {
        const allowance = calculateCreditAllowance(
            student.student.currentSemester,
            student.student.gpa!,
        );
        allowance.allowedHours = Math.min(34, allowance.allowedHours + await settledExtraHours(student._id, term._id));
        const hours = selectedCourses.reduce((sum, course) => sum + course.creditHours, 0);
        if (hours > allowance.allowedHours) {
            issues.push({
                code: "CREDIT_ALLOWANCE_EXCEEDED",
                message: `Selected credit hours (${hours}) exceed the allowed ${allowance.allowedHours}.`,
                severity: "blocking",
            });
        }
    } catch {
        issues.push({
            code: "CREDIT_ALLOWANCE_UNAVAILABLE",
            message: "Student semester or GPA cannot be used to calculate the credit allowance.",
            severity: "blocking",
        });
    }
    return issues;
}

async function buildStudentScheduleSnapshot(
    schedule: AdvisingScheduleDocument,
    session?: mongoose.ClientSession,
) {
    const selectedCourses = [...schedule.mandatoryCourses, ...schedule.additionalCourses,
        ...(schedule.bachelorProject ? [schedule.bachelorProject] : [])];
    const courses = await Course.find({
        _id: { $in: selectedCourses.map((entry) => entry.course) },
    })
        .session(session ?? null)
        .lean();
    const courseById = new Map(courses.map((course) => [String(course._id), course]));
    const offerings = await CourseOffering.find({
        _id: { $in: schedule.selectedSlots.map((entry) => entry.offering) },
    })
        .session(session ?? null)
        .lean();
    const offeringById = new Map(offerings.map((offering) => [String(offering._id), offering]));
    const meetings = schedule.selectedSlots.map((selected) => {
        const course = courseById.get(String(selected.course));
        const offering = offeringById.get(String(selected.offering));
        const slot = offering ? findOfferingSession(offering, selected.slotId) : undefined;
        if (!course || !slot) {
            throw new AdvisingSlotError("An assigned slot can no longer be displayed", 409);
        }
        const groupNumber = Number(/(\d+)\s*$/.exec(slot.groupNumber)?.[1]);
        if (!Number.isInteger(groupNumber) || groupNumber < 1) {
            throw new AdvisingSlotError("An assigned slot has an invalid group number", 409);
        }
        return {
            courseCode: course.courseCode,
            courseName: course.courseName,
            sessionType: slot.type.toLowerCase() as "lecture" | "tutorial" | "lab",
            groupNumber,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            location: slot.room,
        };
    });
    return {
        registeredCourses: selectedCourses.map((course) => ({
            courseCode: course.courseCode,
            courseName: course.courseName,
            creditHours: course.creditHours,
        })),
        requiredSessions: courses.filter((course) => String(course._id) !== String(schedule.bachelorProject?.course)).flatMap((course) =>
            Object.entries(requiredSlotCounts(course)).flatMap(([type, slotCount]) =>
                slotCount > 0
                    ? [
                          {
                              courseCode: course.courseCode,
                              courseName: course.courseName,
                              sessionType: type.toLowerCase() as "lecture" | "tutorial" | "lab",
                              slotCount,
                          },
                      ]
                    : [],
            ),
        ),
        meetings,
    };
}

export async function releaseAdvisingScheduleForReview(
    studentNumber: string,
    actor: UserDocument,
    termId?: mongoose.Types.ObjectId,
) {
    if (actor.role !== "Advisor" && actor.role !== "Coordinator") {
        throw new AdvisingSlotError("Forbidden", 403);
    }

    const dbSession = await mongoose.startSession();
    let result:
        | {
              student: UserDocument;
              term: InstanceType<typeof AcademicTerm>;
              schedule: AdvisingScheduleDocument;
              studentSchedule: StudentScheduleDocument;
          }
        | undefined;
    try {
        await dbSession.withTransaction(async () => {
            let requestedTermId = termId;
            if (!requestedTermId) {
                const activeTerm = await AcademicTerm.findOne({ isActive: true })
                    .select("_id")
                    .session(dbSession);
                if (!activeTerm) {
                    throw new AdvisingSlotError("No current academic term is configured", 404);
                }
                requestedTermId = activeTerm._id;
            }

            const { student, term, schedule } = await loadDraftForSlotChange(
                studentNumber,
                requestedTermId.toString(),
                dbSession,
            );
            const issues = await getDraftValidationIssues(student, schedule, term, dbSession);
            if (issues.some((issue) => issue.severity === "blocking")) {
                throw new AdvisingSlotError(
                    "Resolve every blocking issue and assign all required slots first",
                );
            }

            const snapshot = await buildStudentScheduleSnapshot(schedule, dbSession);
            const existingStudentSchedule = await StudentSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            }).session(dbSession);
            if (existingStudentSchedule?.status === "processed") {
                throw new AdvisingSlotError("A processed schedule cannot be replaced", 409);
            }

            const studentSchedule =
                existingStudentSchedule ??
                new StudentSchedule({
                    studentId: student._id,
                    termId: term._id,
                    kind: "advising",
                });
            studentSchedule.kind = "advising";
            studentSchedule.status = "ready_for_review";
            studentSchedule.blockingIssues = [];
            studentSchedule.registeredCourses = snapshot.registeredCourses;
            studentSchedule.requiredSessions = snapshot.requiredSessions;
            studentSchedule.meetings = snapshot.meetings;
            studentSchedule.meetingsSourcedFromOfferings = true;
            studentSchedule.offeringDataWarnings = [];
            await studentSchedule.save({ session: dbSession });

            schedule.status = "ready_for_review";
            schedule.lastEditedBy = actor._id;
            await schedule.save({ session: dbSession });

            if (!student.student) {
                throw new AdvisingSlotError("Advising student not found", 404);
            }
            student.student.workflow.status = "Ready for Student Review";
            student.student.workflow.termId = term._id;
            student.student.workflow.updatedAt = new Date();
            await student.save({ session: dbSession });

            await Notification.updateOne(
                { dedupeKey: `advising-ready:${schedule._id.toString()}` },
                {
                    $setOnInsert: {
                        userId: student._id,
                        type: "SCHEDULE",
                        title: "Schedule ready for review",
                        body: "Your advising schedule is ready to review. You can request a slot change before the advising deadline.",
                        link: { kind: "schedule", id: studentSchedule._id.toString() },
                        dedupeKey: `advising-ready:${schedule._id.toString()}`,
                    },
                },
                { upsert: true, session: dbSession },
            );
            result = { student, term, schedule, studentSchedule };
        });
        return result!;
    } finally {
        await dbSession.endSession();
    }
}

export async function processAdvisingSchedule(
    studentNumber: string,
    actor: UserDocument,
    termId: mongoose.Types.ObjectId,
) {
    if (actor.role !== "Advisor" && actor.role !== "Coordinator") {
        throw new AdvisingSlotError("Forbidden", 403);
    }
    const staffRole: "Advisor" | "Coordinator" = actor.role;

    const dbSession = await mongoose.startSession();
    let result:
        | {
              schedule: AdvisingScheduleDocument;
          }
        | undefined;
    try {
        await dbSession.withTransaction(async () => {
            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentNumber,
            }).session(dbSession);
            if (!student || !student.student) {
                throw new AdvisingSlotError("Advising student not found", 404);
            }
            const studentProfile = student.student;

            const term = await AcademicTerm.findById(termId).session(dbSession);
            if (!term) throw new AdvisingSlotError("Academic term not found", 404);
            if (!term.isActive) {
                throw new AdvisingSlotError(
                    "Only schedules for the active term can be processed",
                );
            }

            const schedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            }).session(dbSession);
            if (!schedule) {
                throw new AdvisingSlotError("Advising schedule not found", 404);
            }
            if (schedule.status !== "ready_for_review") {
                throw new AdvisingSlotError(
                    "Only schedules ready for student review can be processed",
                );
            }

            const studentSchedule = await StudentSchedule.findOne({
                studentId: student._id,
                termId: term._id,
                kind: "advising",
            }).session(dbSession);
            if (!studentSchedule || studentSchedule.status !== "ready_for_review") {
                throw new AdvisingSlotError(
                    "The student schedule is not ready for student review",
                );
            }

            const pendingSlotChange = await SlotChangeRequest.exists({
                scheduleId: studentSchedule._id,
                status: "pending",
            }).session(dbSession);
            if (pendingSlotChange) {
                throw new AdvisingSlotError(
                    "Resolve all pending slot-change requests before processing",
                );
            }

            const approvalOrPaymentBlocker =
                await findUnresolvedApprovalOrPaymentBlocker(student, dbSession);
            if (approvalOrPaymentBlocker) {
                throw new AdvisingSlotError(approvalOrPaymentBlocker);
            }

            if (
                studentProfile.workflow.status !== "Ready for Student Review" &&
                studentProfile.workflow.status !== "Deferred to Next Installment" &&
                studentProfile.workflow.status !== "Ready to Process"
            ) {
                throw new AdvisingSlotError(
                    "The advising workflow is not ready for processing",
                );
            }

            const issues = await getDraftValidationIssues(
                student,
                schedule,
                term,
                dbSession,
            );
            if (issues.some((issue) => issue.severity === "blocking")) {
                throw new AdvisingSlotError(
                    "Resolve every blocking issue and assign all required slots before processing",
                );
            }

            const snapshot = await buildStudentScheduleSnapshot(schedule, dbSession);
            const processedSchedule = await AdvisingSchedule.findOneAndUpdate(
                {
                    _id: schedule._id,
                    status: "ready_for_review",
                    __v: schedule.__v,
                },
                {
                    $set: { status: "processed", lastEditedBy: actor._id },
                    $inc: { __v: 1 },
                },
                { returnDocument: "after", runValidators: true, session: dbSession },
            );
            if (!processedSchedule) {
                throw new AdvisingSlotError(
                    "The schedule changed while processing. Refresh and try again",
                );
            }

            const finalizedStudentSchedule =
                await StudentSchedule.findOneAndUpdate(
                    {
                        _id: studentSchedule._id,
                        status: "ready_for_review",
                        __v: studentSchedule.__v,
                    },
                    {
                        $set: {
                            status: "processed",
                            blockingIssues: [],
                            registeredCourses: snapshot.registeredCourses,
                            requiredSessions: snapshot.requiredSessions,
                            meetings: snapshot.meetings,
                            meetingsSourcedFromOfferings: true,
                            offeringDataWarnings: [],
                        },
                        $inc: { __v: 1 },
                    },
                    { returnDocument: "after", runValidators: true, session: dbSession },
                );
            if (!finalizedStudentSchedule) {
                throw new AdvisingSlotError(
                    "The student schedule changed while processing. Refresh and try again",
                );
            }

            studentProfile.workflow.status = "Processed";
            studentProfile.workflow.updatedAt = new Date();
            studentProfile.workflow.termId = term._id;
            await student.save({ session: dbSession });

            await AdvisingScheduleHistory.create(
                [
                    {
                        scheduleId: processedSchedule._id,
                        studentRef: student._id,
                        studentId: studentProfile.studentId,
                        action: "Processed",
                        scheduleVersion: processedSchedule.version,
                        // Req 123: keep a copy of the schedule that was processed.
                        scheduleSnapshot: {
                            registeredCourses: snapshot.registeredCourses,
                            meetings: snapshot.meetings,
                        },
                        staffFullName: actor.fullName,
                        staffEmail: actor.email,
                        staffRole,
                        dateTime: new Date(),
                    },
                ],
                { session: dbSession },
            );

            result = { schedule: processedSchedule };
        });
        if (!result) {
            throw new Error("Schedule processing transaction completed without a result");
        }
        return result;
    } finally {
        await dbSession.endSession();
    }
}

export async function reopenAdvisingSchedule(
    studentNumber: string,
    actor: UserDocument,
    termId: mongoose.Types.ObjectId,
    reason: string,
) {
    if (actor.role !== "Advisor" && actor.role !== "Coordinator") {
        throw new AdvisingSlotError("Forbidden", 403);
    }

    const normalizedReason = typeof reason === "string" ? reason.trim() : "";
    if (!normalizedReason || normalizedReason.length > 1000) {
        throw new AdvisingSlotError("A valid reopening reason is required", 400);
    }

    const staffRole: "Advisor" | "Coordinator" = actor.role;
    const dbSession = await mongoose.startSession();
    let result: { schedule: AdvisingScheduleDocument } | undefined;
    try {
        await dbSession.withTransaction(async () => {
            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentNumber,
            }).session(dbSession);
            if (!student?.student) {
                throw new AdvisingSlotError("Advising student not found", 404);
            }

            const term = await AcademicTerm.findById(termId).session(dbSession);
            if (!term) throw new AdvisingSlotError("Academic term not found", 404);
            if (!term.isActive) {
                throw new AdvisingSlotError(
                    "Only schedules for the active term can be reopened",
                );
            }

            const schedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            }).session(dbSession);
            if (!schedule) {
                throw new AdvisingSlotError("Advising schedule not found", 404);
            }
            if (schedule.status !== "processed") {
                throw new AdvisingSlotError(
                    "Only processed schedules can be reopened",
                );
            }

            const studentSchedule = await StudentSchedule.findOne({
                studentId: student._id,
                termId: term._id,
                kind: "advising",
            }).session(dbSession);
            if (!studentSchedule || studentSchedule.status !== "processed") {
                throw new AdvisingSlotError(
                    "The student schedule is not in the processed state",
                );
            }

            const reopenedSchedule = await AdvisingSchedule.findOneAndUpdate(
                {
                    _id: schedule._id,
                    status: "processed",
                    version: schedule.version,
                    __v: schedule.__v,
                },
                {
                    $set: { status: "draft", lastEditedBy: actor._id },
                    $inc: { version: 1, __v: 1 },
                },
                { returnDocument: "after", runValidators: true, session: dbSession },
            );
            if (!reopenedSchedule) {
                throw new AdvisingSlotError(
                    "The schedule changed while reopening. Refresh and try again",
                );
            }

            const hiddenStudentSchedule = await StudentSchedule.findOneAndUpdate(
                {
                    _id: studentSchedule._id,
                    status: "processed",
                    __v: studentSchedule.__v,
                },
                { $set: { status: "draft" }, $inc: { __v: 1 } },
                { returnDocument: "after", runValidators: true, session: dbSession },
            );
            if (!hiddenStudentSchedule) {
                throw new AdvisingSlotError(
                    "The student schedule changed while reopening. Refresh and try again",
                );
            }

            student.student.workflow.status = "Reopened";
            student.student.workflow.termId = term._id;
            student.student.workflow.updatedAt = new Date();
            await student.save({ session: dbSession });

            // Req 123: keep a copy of the processed schedule that is being reopened.
            const reopenedCopy = studentSchedule.toObject();
            await AdvisingScheduleHistory.create(
                [
                    {
                        scheduleId: reopenedSchedule._id,
                        studentRef: student._id,
                        studentId: student.student.studentId,
                        action: "Reopened",
                        scheduleVersion: reopenedSchedule.version,
                        scheduleSnapshot: {
                            registeredCourses: reopenedCopy.registeredCourses,
                            meetings: reopenedCopy.meetings,
                        },
                        reason: normalizedReason,
                        staffFullName: actor.fullName,
                        staffEmail: actor.email,
                        staffRole,
                        dateTime: new Date(),
                    },
                ],
                { session: dbSession },
            );

            result = { schedule: reopenedSchedule };
        });
        if (!result) {
            throw new Error("Schedule reopening transaction completed without a result");
        }
        return result;
    } finally {
        await dbSession.endSession();
    }
}

// Req 75: retrieve the live offering slots, including capacity, for one selected course.
advisingScheduleRouter.get<{ studentId: string }>(
    "/:studentId/slots",
    requireAuth,
    async (req, res, next) => {
        try {
            if (!staffCanEdit(req)) return void res.status(403).json({ error: "Forbidden" });
            const termId = requiredStringId(req.query.termId, "termId");
            const courseId = requiredStringId(req.query.courseId, "courseId");
            const { schedule } = await loadDraftForSlotChange(
                req.params.studentId.trim(),
                String(termId),
            );
            if (
                ![...schedule.mandatoryCourses, ...schedule.additionalCourses].some((entry) =>
                    entry.course.equals(courseId),
                )
            ) {
                return void res.status(409).json({ error: "Course is not selected in this draft" });
            }
            const [course, offering] = await Promise.all([
                Course.findById(courseId).lean(),
                CourseOffering.findOne({
                    course: courseId,
                    term: termId,
                    isPublished: true,
                }).lean(),
            ]);
            if (!course || !offering)
                return void res
                    .status(404)
                    .json({ error: "No published offering exists for this course and term" });
            const instructor = await User.findById(offering.assignedInstructors?.[0])
                .select("fullName")
                .lean();
            res.json({
                course: {
                    _id: course._id,
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    requiredSessionTypes: requiredSlotTypes(course),
                    requiredSessionCounts: requiredSlotCounts(course),
                },
                offering: {
                    _id: offering._id,
                    instructor: instructor?.fullName ?? null,
                    slots: getAllOfferingSessions(offering).map((slot) => ({
                        ...slot,
                        remainingCapacity: slot.maxCapacity - slot.assignedCount,
                    })),
                },
            });
        } catch (error) {
            next(error);
        }
    },
);

async function mutateSlot(
    req: Request<{ studentId: string; slotId?: string }>,
    mode: "assign" | "replace" | "remove",
) {
    if (!staffCanEdit(req)) throw new AdvisingSlotError("Forbidden", 403);
    const termId = requiredStringId(req.body?.termId ?? req.query.termId, "termId");
    const courseId = requiredStringId(req.body?.courseId ?? req.query.courseId, "courseId");
    const offeringId =
        mode === "remove" ? undefined : requiredStringId(req.body?.offeringId, "offeringId");
    const slotId =
        mode === "assign"
            ? requiredStringId(req.body?.slotId, "slotId")
            : requiredStringId(req.params.slotId, "slotId");
    const replacementSlotId =
        mode === "replace" ? requiredStringId(req.body?.slotId, "slotId") : undefined;
    const session = await mongoose.startSession();
    try {
        let result: AdvisingScheduleDocument | undefined;
        await session.withTransaction(async () => {
            const { student, term, schedule } = await loadDraftForSlotChange(
                requiredStudentNumber(req),
                String(termId),
                session,
            );
            // Removing a reservation must remain possible while correcting an
            // invalid plan, for example after prerequisites or offerings change.
            if (mode !== "remove") {
                try {
                    await validateSelectedDraft(student, term, undefined, {
                        allowIncompleteMandatorySelection: true,
                    });
                } catch (error) {
                    if (error instanceof DraftTransferError) throw new AdvisingSlotError(error.message);
                    throw error;
                }
            }
            if (
                ![...schedule.mandatoryCourses, ...schedule.additionalCourses].some((entry) =>
                    entry.course.equals(courseId),
                )
            )
                throw new AdvisingSlotError("Course is not selected in this draft");
            const old =
                mode === "assign"
                    ? undefined
                    : schedule.selectedSlots.find(
                          (entry) => entry.course.equals(courseId) && entry.slotId.equals(slotId),
                      );
            if (mode !== "assign" && !old)
                throw new AdvisingSlotError("Assigned slot was not found", 404);
            if (mode === "remove") {
                await releaseSlot(old!.offering, old!.slotId, session);
                schedule.selectedSlots = schedule.selectedSlots.filter((entry) => entry !== old);
            } else {
                const targetSlotId = replacementSlotId ?? slotId;
                const offering = await CourseOffering.findOne({
                    _id: offeringId,
                    course: courseId,
                    term: termId,
                    isPublished: true,
                }).session(session);
                const candidate = offering
                    ? findOfferingSession(offering, targetSlotId)
                    : undefined;
                if (!offering || !candidate)
                    throw new AdvisingSlotError(
                        "The requested slot is not part of a published offering for this course",
                        400,
                    );
                const course = await Course.findById(courseId).session(session);
                if (!course || !requiredSlotTypes(course).includes(candidate.type))
                    throw new AdvisingSlotError(
                        "This session type is not required for the course",
                        400,
                    );
                if (old && old.offering.equals(offering._id) && old.slotId.equals(targetSlotId)) {
                    result = schedule;
                    return;
                }
                if (
                    schedule.selectedSlots.some(
                        (entry) =>
                            entry.offering.equals(offering._id) &&
                            entry.slotId.equals(targetSlotId),
                    )
                )
                    throw new AdvisingSlotError("This slot is already assigned");
                const sameSessionAlreadyAssigned = (
                    await selectedOfferingSlots(schedule, session)
                ).some(
                    ({ selected, slot }) =>
                        selected.course.equals(courseId) &&
                        slot.type === candidate.type &&
                        !(
                            old &&
                            selected.offering.equals(old.offering) &&
                            selected.slotId.equals(old.slotId)
                        ),
                );
                const requiredForType = requiredSlotCounts(course)[candidate.type];
                const assignedForType = (await selectedOfferingSlots(schedule, session)).filter(
                    ({ selected, slot }) =>
                        selected.course.equals(courseId) &&
                        slot.type === candidate.type &&
                        !(
                            old &&
                            selected.offering.equals(old.offering) &&
                            selected.slotId.equals(old.slotId)
                        ),
                ).length;
                if (sameSessionAlreadyAssigned && assignedForType >= requiredForType)
                    throw new AdvisingSlotError(
                        `All required ${candidate.type.toLowerCase()} sessions are already assigned for this course. Change one instead.`,
                    );
                await assertNoClash(
                    schedule,
                    candidate,
                    old ? { offering: old.offering, slotId: old.slotId } : undefined,
                    session,
                );
                await reserveSlot(offering._id, targetSlotId, session);
                if (old) {
                    await releaseSlot(old.offering, old.slotId, session);
                    schedule.selectedSlots = schedule.selectedSlots.filter(
                        (entry) => entry !== old,
                    );
                }
                schedule.selectedSlots.push({
                    course: courseId,
                    offering: offering._id,
                    slotId: targetSlotId,
                });
            }
            schedule.lastEditedBy = req.user!._id;
            await schedule.save({ session });
            result = schedule;
        });
        return result!;
    } finally {
        await session.endSession();
    }
}

// Req 76–78: mutation endpoints share a single transactional reservation path.
advisingScheduleRouter.post<{ studentId: string }>(
    "/:studentId/slots",
    requireAuth,
    async (req, res, next) => {
        try {
            const schedule = await mutateSlot(req, "assign");
            res.status(201).json({ message: "Slot assigned", schedule });
        } catch (error) {
            if (error instanceof AdvisingSlotError)
                return void res.status(error.status).json({ error: error.message });
            next(error);
        }
    },
);
advisingScheduleRouter.put<{ studentId: string; slotId: string }>(
    "/:studentId/slots/:slotId",
    requireAuth,
    async (req, res, next) => {
        try {
            const schedule = await mutateSlot(req, "replace");
            res.json({ message: "Slot changed", schedule });
        } catch (error) {
            if (error instanceof AdvisingSlotError)
                return void res.status(error.status).json({ error: error.message });
            next(error);
        }
    },
);
advisingScheduleRouter.delete<{ studentId: string; slotId: string }>(
    "/:studentId/slots/:slotId",
    requireAuth,
    async (req, res, next) => {
        try {
            const schedule = await mutateSlot(req, "remove");
            res.json({ message: "Slot removed", schedule });
        } catch (error) {
            if (error instanceof AdvisingSlotError)
                return void res.status(error.status).json({ error: error.message });
            next(error);
        }
    },
);

// Req 79. This stays server-side and is also reusable by any future processing endpoint.
advisingScheduleRouter.post<{ studentId: string }>(
    "/:studentId/validate",
    requireAuth,
    async (req, res, next) => {
        try {
            if (!staffCanEdit(req)) return void res.status(403).json({ error: "Forbidden" });
            const termId = requiredStringId(req.body?.termId, "termId");
            const { student, term, schedule } = await loadDraftForSlotChange(
                requiredStudentNumber(req),
                String(termId),
            );
            const issues = await getDraftValidationIssues(student, schedule, term);
            res.json({ valid: !issues.some((issue) => issue.severity === "blocking"), issues });
        } catch (error) {
            if (error instanceof AdvisingSlotError)
                return void res.status(error.status).json({ error: error.message });
            next(error);
        }
    },
);

// Req 80: release a complete, valid draft to the student for read-only review.
advisingScheduleRouter.patch<{ studentId: string }>(
    "/:studentId/ready-for-review",
    requireAuth,
    async (req, res, next) => {
        try {
            const termId = requiredStringId(req.body?.termId, "termId");
            const { schedule } = await releaseAdvisingScheduleForReview(
                req.params.studentId.trim(),
                req.user!,
                termId,
            );
            res.json({
                message: "Schedule marked ready for student review",
                schedule,
            });
        } catch (error) {
            if (error instanceof AdvisingSlotError) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            next(error);
        }
    },
);

/**
 * Req 117: the student hears that their advising schedule was processed or
 * reopened. Sent after the change is saved; a failure is only logged.
 */
async function notifyStudentOfScheduleChange(
    studentNumber: string,
    schedule: { _id: mongoose.Types.ObjectId; version: number },
    change: "processed" | "reopened",
): Promise<void> {
    let student;
    try {
        student = await User.findOne({ "student.studentId": studentNumber }).select("_id");
    } catch (error) {
        console.error("[notifications] Could not load the student of a schedule change", error);
        return;
    }
    if (!student) return;
    await notify(student._id, {
        type: "SCHEDULE",
        title: change === "processed" ? "Schedule processed" : "Schedule reopened",
        body:
            change === "processed"
                ? "Your advising schedule has been processed. You can now view your final schedule."
                : "Your advising schedule was reopened for changes. It is hidden until it is completed, validated and marked Ready for Student Review again.",
        link: { kind: "schedule", id: schedule._id.toString() },
        event: `schedule-${change}:${schedule._id.toString()}:${schedule.version}`,
    });
}

// Req 81: finalize a review-ready schedule after all validation and workflow blockers clear.
advisingScheduleRouter.patch<{ studentId: string }>(
    "/:studentId/process",
    requireAuth,
    async (req, res, next) => {
        try {
            const termId = requiredStringId(req.body?.termId, "termId");
            const { schedule } = await processAdvisingSchedule(
                req.params.studentId.trim(),
                req.user!,
                termId,
            );
            await notifyStudentOfScheduleChange(req.params.studentId.trim(), schedule, "processed");
            res.json({ message: "Schedule processed successfully", schedule });
        } catch (error) {
            if (error instanceof AdvisingSlotError) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            next(error);
        }
    },
);

// Req 82: reopen a processed schedule as a hidden draft and record the reason.
advisingScheduleRouter.patch<{ studentId: string }>(
    "/:studentId/reopen",
    requireAuth,
    validate({ body: reopenScheduleBodySchema }),
    async (req, res, next) => {
        try {
            const { termId: rawTermId, reason } = req.body as z.infer<
                typeof reopenScheduleBodySchema
            >;
            const { schedule } = await reopenAdvisingSchedule(
                requiredStudentNumber(req),
                req.user!,
                requiredStringId(rawTermId, "termId"),
                reason,
            );
            await notifyStudentOfScheduleChange(requiredStudentNumber(req), schedule, "reopened");
            res.json({ message: "Schedule reopened successfully", schedule });
        } catch (error) {
            if (error instanceof AdvisingSlotError) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            next(error);
        }
    },
);
