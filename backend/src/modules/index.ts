import { Router } from "express";
import { authRouter } from "./auth/auth.route.js";
import { profileRouter } from "./users/profile.route.js";
import { notificationRouter } from "./notifications/notification.route.js";
import { healthRouter } from "./system/health.route.js";
import { advisorRouter } from "./advisors/advisor.route.js";
import { advisorManagementRouter } from "./advisors/advisorManagement.route.js";
import { advisorAssignmentRouter } from "./advisors/advisorAssignment.route.js";
import { advisorStudentViewRouter } from "./advisors/advisorStudentView.route.js";
export const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/profile", profileRouter);
apiRouter.use("/notifications", notificationRouter);
apiRouter.use("/advisors", advisorRouter);
apiRouter.use("/advisors", advisorManagementRouter);
apiRouter.use("/advisors", advisorAssignmentRouter);
apiRouter.use("/advisors", advisorStudentViewRouter);