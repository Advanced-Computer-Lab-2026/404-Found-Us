import { Router } from "express";
import { authRouter } from "./auth/auth.route.js";
import { profileRouter } from "./users/profile.route.js";
import { notificationRouter } from "./notifications/notification.route.js";
import { healthRouter } from "./system/health.route.js";
import { advisorRouter } from "./advisors/advisor.route.js";
import { studentDirectoryRouter } from "./users/student.route.js";
import { termRouter } from "./terms/term.route.js";
import { courseRouter } from "./courses/course.route.js";
import { courseScheduleRouter } from "./schedules/course.route.js";
import { scheduleRouter } from "./schedules/schedule.route.js";
import { swapRouter } from "./swaps/swap.route.js";
import { walletRouter } from "./wallet/wallet.route.js";

export const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/profile", profileRouter);
apiRouter.use("/notifications", notificationRouter);
apiRouter.use("/advisors", advisorRouter);
apiRouter.use("/users", studentDirectoryRouter);
apiRouter.use("/academicterm", termRouter);
apiRouter.use("/courses", courseRouter);
apiRouter.use("/schedules", scheduleRouter);
apiRouter.use("/schedulecourses", courseScheduleRouter);
apiRouter.use("/swaps", swapRouter);
apiRouter.use("/wallet", walletRouter);