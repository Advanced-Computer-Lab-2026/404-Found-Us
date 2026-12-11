import { Router } from "express";
import { authRouter } from "./auth/auth.route.js";
import { profileRouter } from "./users/profile.route.js";
import { notificationRouter } from "./notifications/notification.route.js";
import { healthRouter } from "./system/health.route.js";
import { advisorRouter } from "./advisors/advisor.route.js";
import { studentDirectoryRouter } from "./users/student.route.js";
import courseOfferingRouter from "./offerings/courseOffering.route.js";
import offeringDuplicateRouter from "./offerings/offeringDuplicate.route.js";
import scheduleTemplateRouter from "./scheduleTemplates/scheduleTemplate.route.js";
import { termRouter } from "./terms/term.route.js";
import { courseRouter } from "./courses/course.route.js";
import { scheduleRouter } from "./schedules/schedule.route.js";
import { draftScheduleRouter } from "./schedules/draftSchedule.route.js";
import { swapRouter } from "./swaps/swap.route.js";
import { calendarRouter } from "./calendar/calendar.route.js";
import { walletRouter } from "./wallet/wallet.route.js";
import { advisorManagementRouter } from "./advisors/advisorManagement.route.js";
import { advisorAssignmentRouter } from "./advisors/advisorAssignment.route.js";
import { advisorStudentViewRouter } from "./advisors/advisorStudentView.route.js";
import { courseScheduleRouter } from "./schedules/course.route.js";
import { slotChangeRouter } from "./slotChanges/slotChange.route.js";
import { advisingScheduleRouter } from "./advising_schedule/advisingSchedule.route.js";
import { removalRouter } from "./advising_requests/removal.route.js";
import { paymentRouter } from "./payments/payment.route.js";
import { financialRecordRouter } from "./payments/financialRecord.route.js";
import { graduationPlanRouter } from "./graduationPlans/graduationPlan.route.js";
import { exitExamRouter } from "./graduationPlans/exitExam.route.js";
import { topicRouter } from "./bachelorTopics/topic.route.js";
import { internshipRouter } from "./internships/internship.route.js";
import { rewardsRouter } from "./rewards/rewards.route.js";
import { formRouter } from "./forms/form.route.js";
import { respondRouter } from "./forms/respond.route.js";
import { templateRouter } from "./forms/template.route.js";
import { electiveRouter } from "./electives/electives.route.js";
import { electiveSelectionRouter } from "./electives/electiveSelection.route.js";
export const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/profile", profileRouter);
apiRouter.use("/notifications", notificationRouter);
apiRouter.use("/advisors", advisorRouter);
apiRouter.use("/advisors", advisorManagementRouter);
apiRouter.use("/advisors", advisorAssignmentRouter);
apiRouter.use("/advisors", advisorStudentViewRouter);
apiRouter.use("/users", studentDirectoryRouter);
apiRouter.use("/course-offerings", courseOfferingRouter);
apiRouter.use("/course-offerings", offeringDuplicateRouter);
apiRouter.use("/schedule-templates", scheduleTemplateRouter);
apiRouter.use("/academicterm", termRouter);
apiRouter.use("/courses", courseRouter);
apiRouter.use("/schedules", scheduleRouter);
apiRouter.use("/schedules/draft", draftScheduleRouter);
apiRouter.use("/swaps", swapRouter);
apiRouter.use("/calendar", calendarRouter);
apiRouter.use("/wallet", walletRouter);
apiRouter.use("/payments", paymentRouter);
apiRouter.use("/financial-records", financialRecordRouter);
apiRouter.use("/schedulecourses", courseScheduleRouter);
apiRouter.use("/slot-changes", slotChangeRouter);
apiRouter.use("/advising-schedules", advisingScheduleRouter);
apiRouter.use("/removal-requests", removalRouter);
apiRouter.use("/graduation-plans", graduationPlanRouter);
// Req 108-109: exit-exam requests for a graduation plan's one unplaceable course.
apiRouter.use("/exit-exam-requests", exitExamRouter);
apiRouter.use("/bachelor-topics", topicRouter);
// Req 129: internal internship postings, linked to each eligible student.
apiRouter.use("/internships", internshipRouter);
// Extra feature: Sponsor Rewards (earn points from surveys and AI logs, redeem vouchers).
apiRouter.use("/rewards", rewardsRouter);
apiRouter.use("/forms", formRouter);
apiRouter.use("/respond", respondRouter);
apiRouter.use("/form-templates", templateRouter);
// Req 136-137: ranking and submitting choices. Before electiveRouter, whose
// GET /:courseCode would otherwise catch /selection.
apiRouter.use("/electives/selection", electiveSelectionRouter);
// Req 129-135, 138: elective survey, eligible electives and recommendations.
apiRouter.use("/electives", electiveRouter);
