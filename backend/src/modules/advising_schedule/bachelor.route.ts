import { releaseStudentTopic } from "../bachelorTopics/topicService.js";
import { releaseSlot } from "./advisingSlots.js";
import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AdvisingSchedule } from "./AdvisingSchedule.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { calculate } from "../advisors/Calculations.js";
import { PaymentError } from "../payments/payment.service.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { eligibleGroupsCondition, isOfferingEligible } from "../offerings/offeringEligibility.js";
import { DUMMY_BACHELOR_PROJECT, isDummyBachelorProject } from "./bachelorRules.js";
export const bachelorRouter = Router({ mergeParams: true });
bachelorRouter.all("/", requireAuth, async (req, res, next) => {
    try {
        if (!["Advisor", "Coordinator"].includes(req.user!.role))
            throw new PaymentError(
                403,
                "Only advisors and coordinators may manage the bachelor project",
            );
        const params = req.params as { studentId?: string };
        const termId = req.body?.termId ?? req.query.termId;
        if (!mongoose.isValidObjectId(termId))
            throw new PaymentError(400, "A valid term is required");
        const student = await User.findOne({
            role: "Advising Student",
            "student.studentId": params.studentId,
        });
        if (!student?.student) throw new PaymentError(404, "Student not found");
        const term = await AcademicTerm.findById(termId);
        const draft = await AdvisingSchedule.findOne({ studentId: student._id, termId });
        if (!draft || !term?.isActive || draft.status !== "draft")
            throw new PaymentError(409, "An editable draft in an active term is required");
        if (req.method === "GET") {
            const eligibility = await calculate(student._id, student.student);
            const offerings = await CourseOffering.find({ term: term._id, isPublished: true });
            const courses = await Course.find({
                courseType: "project",
                courseName: /bachelor/i,
                offeringSeason: term.season as "Winter" | "Spring",
                _id: {
                    $in: offerings
                        .filter((o) =>
                            isOfferingEligible(
                                o.eligibleGroups,
                                student.student!.major,
                                student.student!.currentSemester,
                            ),
                        )
                        .map((o) => o.course),
                },
            });
            // res.json({ eligibility: eligibility.bachelorProjectEligibility, courses });
            // No project course in the catalogue: offer the dummy project instead (Req 60).
            res.json({
                eligibility: eligibility.bachelorProjectEligibility,
                courses: courses.length
                    ? courses
                    : [{ ...DUMMY_BACHELOR_PROJECT, _id: String(DUMMY_BACHELOR_PROJECT.course) }],
            });
            return;
        }
        if (!["POST", "DELETE"].includes(req.method)) {
            res.sendStatus(405);
            return;
        }
        if (
            await ExtraHoursRequest.exists({
                student: student._id,
                term: term._id,
                status: { $in: ["Pending", "Approved"] },
            })
        )
            throw new PaymentError(
                409,
                "Resolve or cancel the extra-hours request before changing the project",
            );
        if (req.method === "DELETE") {
            draft.bachelorProject = null;
        } else {
            const eligibility = await calculate(student._id, student.student);
            if (!eligibility.bachelorProjectEligibility.eligible)
                throw new PaymentError(409, eligibility.bachelorProjectEligibility.reason);
            if (
                (draft.mandatoryCourses.length || draft.additionalCourses.length) &&
                req.body.replaceCourses !== true
            )
                throw new PaymentError(
                    409,
                    "Add the project before accompanying courses. Remove the existing course selections first; they must follow the project extra-hours flow.",
                );
            const { courseId, season } = req.body;
            if (
                !mongoose.isValidObjectId(courseId) ||
                !["Winter", "Spring"].includes(season) ||
                season !== term.season
            )
                throw new PaymentError(
                    400,
                    "Choose Winter or Spring matching the draft's academic term",
                );
            // The dummy bachelor project (Req 60) has no course or offering to look up.
            if (isDummyBachelorProject(courseId)) {
                draft.bachelorProject = {
                    ...DUMMY_BACHELOR_PROJECT,
                    season,
                    addedBy: req.user!._id,
                    addedAt: new Date(),
                };
            } else {
            const course = await Course.findOne({
                _id: courseId,
                courseType: "project",
                courseName: /bachelor/i,
                offeringSeason: season,
            });
            const offering = await CourseOffering.findOne({
                course: courseId,
                term: term._id,
                isPublished: true,
                eligibleGroups: eligibleGroupsCondition(
                    student.student.major,
                    student.student.currentSemester,
                ),
            });
            if (!course || !offering)
                throw new PaymentError(
                    409,
                    "No eligible published bachelor-project offering exists in this term",
                );
            if (course.creditHours > 34)
                throw new PaymentError(409, "Project exceeds the 34-hour maximum");
            draft.bachelorProject = {
                course: course._id,
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
                season,
                addedBy: req.user!._id,
                addedAt: new Date(),
            };
            }
        }
        const previousSlots = [...draft.selectedSlots];
        draft.selectedSlots = [];
        draft.version += 1;
        draft.lastEditedBy = req.user!._id;
        const updated = await mongoose.connection.transaction(async (session) => {
            const weekly = await StudentSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            }).session(session);
            if (weekly?.status === "processed")
                throw new PaymentError(409, "A processed schedule cannot change schedule type");
            if (req.body?.replaceCourses === true) {
                if (req.body.expectedUpdatedAt !== draft.updatedAt.toISOString())
                    throw new PaymentError(
                        409,
                        "The draft changed. Refresh and review the selected courses before switching.",
                    );
                draft.mandatoryCourses = [];
                draft.additionalCourses = [];
            }
            const result = await AdvisingSchedule.findOneAndUpdate(
                { _id: draft._id, updatedAt: draft.updatedAt, status: "draft" },
                {
                    $set: {
                        bachelorProject: draft.bachelorProject,
                        mandatoryCourses: draft.mandatoryCourses,
                        additionalCourses: draft.additionalCourses,
                        selectedSlots: [],
                        version: draft.version,
                        lastEditedBy: req.user!._id,
                    },
                },
                { session, returnDocument: "after", runValidators: true },
            );
            if (!result)
                throw new PaymentError(
                    409,
                    "The draft changed. Refresh before switching schedule type.",
                );
            await releaseStudentTopic(student._id, term._id, session, draft.bachelorProject ? String(draft.bachelorProject.course) : undefined);
            for (const slot of previousSlots) await releaseSlot(slot.offering, slot.slotId, session);
            if (weekly) {
                weekly.registeredCourses = [];
                weekly.meetings = [];
                weekly.requiredSessions = [];
                weekly.status = "draft";
                await weekly.save({ session });
            }
            return result;
        });
        res.json({ schedule: updated });
    } catch (error) {
        next(error);
    }
});
