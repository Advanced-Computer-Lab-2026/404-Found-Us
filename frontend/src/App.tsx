import { Suspense, lazy } from "react";
import { Center, Loader } from "@mantine/core";
import { Navigate, Route, Routes, useParams } from "react-router";
import { AuthProvider } from "./context/AuthContext.tsx";
import { ProtectedRoute } from "./components/ProtectedRoute.tsx";
import { AppLayout } from "./components/AppLayout.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";

// Each page is its own download. Inside the layout PageBoundary shows its
// loading state; the Suspense here covers the pages outside it.
const ForgotPasswordPage = lazy(() =>
    import("./pages/ForgotPasswordPage.tsx").then((module) => ({
        default: module.ForgotPasswordPage,
    })),
);
const HomePage = lazy(() =>
    import("./pages/HomePage.tsx").then((module) => ({ default: module.HomePage })),
);
const NotFoundPage = lazy(() =>
    import("./pages/NotFoundPage.tsx").then((module) => ({ default: module.NotFoundPage })),
);
const ProfilePage = lazy(() =>
    import("./pages/ProfilePage.tsx").then((module) => ({ default: module.ProfilePage })),
);
const NotificationsPage = lazy(() =>
    import("./pages/NotificationsPage.tsx").then((module) => ({
        default: module.NotificationsPage,
    })),
);
const AdvisingStudentsPage = lazy(() =>
    import("./pages/AdvisingStudentsPage.tsx").then((module) => ({
        default: module.AdvisingStudentsPage,
    })),
);
const CourseOfferingsPage = lazy(() => import("./pages/CourseOfferingsPage.tsx"));
const CreateOfferingPage = lazy(() => import("./pages/CreateOfferingPage.tsx"));
const OfferingDetailsPage = lazy(() => import("./pages/OfferingDetailsPage.tsx"));
const SchedulePage = lazy(() =>
    import("./pages/SchedulePage.tsx").then((module) => ({ default: module.SchedulePage })),
);
const MyCoursesPage = lazy(() =>
    import("./pages/MyCoursesPage.tsx").then((module) => ({ default: module.MyCoursesPage })),
);
const DraftSchedulePage = lazy(() => import("./pages/DraftSchedulePage.tsx"));
const AcademicHistoryPage = lazy(() =>
    import("./pages/AcademicHistoryPage.tsx").then((module) => ({
        default: module.AcademicHistoryPage,
    })),
);
const AdvisingHistoryListPage = lazy(() =>
    import("./pages/AdvisingHistoryListPage.tsx").then((module) => ({
        default: module.AdvisingHistoryListPage,
    })),
);
// A student's transcript is the Transcript tab of their details page; old links land there.
function StudentTranscriptRedirect() {
    const { studentId = "" } = useParams<{ studentId: string }>();
    return (
        <Navigate
            to={`/advising-students/${encodeURIComponent(studentId)}?tab=transcript`}
            replace
        />
    );
}
const GraduationPlanPage = lazy(() =>
    import("./pages/GraduationPlanPage.tsx").then((module) => ({
        default: module.GraduationPlanPage,
    })),
);
const GraduationPlansPage = lazy(() =>
    import("./pages/GraduationPlansPage.tsx").then((module) => ({
        default: module.GraduationPlansPage,
    })),
);
const SubmittedGraduationPlansPage = lazy(() =>
    import("./pages/SubmittedGraduationPlansPage.tsx").then((module) => ({
        default: module.SubmittedGraduationPlansPage,
    })),
);
const ExitExamRequestsPage = lazy(() =>
    import("./pages/ExitExamRequestsPage.tsx").then((module) => ({
        default: module.ExitExamRequestsPage,
    })),
);
const ExitExamRequestReviewPage = lazy(() =>
    import("./pages/ExitExamRequestReviewPage.tsx").then((module) => ({
        default: module.ExitExamRequestReviewPage,
    })),
);
const MyExitExamRequestsPage = lazy(() =>
    import("./pages/MyExitExamRequestsPage.tsx").then((module) => ({
        default: module.MyExitExamRequestsPage,
    })),
);
const TermManagementPage = lazy(() =>
    import("./pages/TermManagementPage.tsx").then((module) => ({
        default: module.TermManagementPage,
    })),
);
const CourseCataloguePage = lazy(() =>
    import("./pages/CourseCataloguePage.tsx").then((module) => ({
        default: module.CourseCataloguePage,
    })),
);
const SwapRequestsPage = lazy(() =>
    import("./pages/SwapRequestsPage.tsx").then((module) => ({ default: module.SwapRequestsPage })),
);
const SwapComparisonPage = lazy(() =>
    import("./pages/SwapComparisonPage.tsx").then((module) => ({
        default: module.SwapComparisonPage,
    })),
);
const ScheduleSwapHubPage = lazy(() =>
    import("./pages/ScheduleSwapHubPage.tsx").then((module) => ({
        default: module.ScheduleSwapHubPage,
    })),
);
const WalletPage = lazy(() =>
    import("./pages/WalletPage.tsx").then((module) => ({ default: module.WalletPage })),
);
const AdvisorsPage = lazy(() =>
    import("./pages/AdvisorsPage.tsx").then((module) => ({ default: module.AdvisorsPage })),
);
const AdvisorAssignmentPage = lazy(() =>
    import("./pages/AdvisorAssignmentPage.tsx").then((module) => ({
        default: module.AdvisorAssignmentPage,
    })),
);
const MyAdvisorPage = lazy(() =>
    import("./pages/MyAdvisorPage.tsx").then((module) => ({ default: module.MyAdvisorPage })),
);
const StudentDirectoryPage = lazy(() =>
    import("./pages/StudentDirectoryPage.tsx").then((module) => ({
        default: module.StudentDirectoryPage,
    })),
);
const StudentDetailsPage = lazy(() =>
    import("./pages/StudentDetailsPage.tsx").then((module) => ({
        default: module.StudentDetailsPage,
    })),
);
const CreateScheduleTemplatePage = lazy(() =>
    import("./pages/CreateScheduleTemplatePage.tsx").then((module) => ({
        default: module.CreateScheduleTemplatePage,
    })),
);
const EditScheduleTemplatePage = lazy(() =>
    import("./pages/ScheduleTemplateWorkPages.tsx").then((module) => ({
        default: module.EditScheduleTemplatePage,
    })),
);
const ScheduleTemplateStudentsPage = lazy(() =>
    import("./pages/ScheduleTemplateWorkPages.tsx").then((module) => ({
        default: module.ScheduleTemplateStudentsPage,
    })),
);
const ScheduleTemplatesPage = lazy(() =>
    import("./pages/ScheduleTemplatesPage.tsx").then((module) => ({
        default: module.ScheduleTemplatesPage,
    })),
);
const UserManagement = lazy(() =>
    import("./components/UserManagement.tsx").then((module) => ({
        default: module.UserManagement,
    })),
);
const CalendarIntegrationPage = lazy(() =>
    import("./pages/CalendarIntegrationPage.tsx").then((module) => ({
        default: module.CalendarIntegrationPage,
    })),
);
const SlotChangeRequestsPage = lazy(() =>
    import("./pages/SlotChangeRequestsPage.tsx").then((module) => ({
        default: module.SlotChangeRequestsPage,
    })),
);
const SlotChangeReviewPage = lazy(() =>
    import("./pages/SlotChangeReviewPage.tsx").then((module) => ({
        default: module.SlotChangeReviewPage,
    })),
);
const SlotChangeRequestPage = lazy(() =>
    import("./pages/SlotChangeReviewPage.tsx").then((module) => ({
        default: module.SlotChangeRequestPage,
    })),
);
const AdvisingCourseSelectionPage = lazy(() =>
    import("./pages/AdvisingSchedules/AdvisingCourseSelectionPage.tsx").then((module) => ({
        default: module.AdvisingCourseSelectionPage,
    })),
);
const ExtraHoursRequestPage = lazy(() =>
    import("./pages/ExtraHoursRequestPage.tsx").then((module) => ({
        default: module.ExtraHoursRequestPage,
    })),
);
const CoordinatorExtraHoursRequestsPage = lazy(() =>
    import("./pages/CoordinatorExtraHoursRequestsPage.tsx").then((module) => ({
        default: module.CoordinatorExtraHoursRequestsPage,
    })),
);
const CoordinatorExtraHoursRequestPage = lazy(() =>
    import("./pages/CoordinatorExtraHoursRequestPage.tsx").then((module) => ({
        default: module.CoordinatorExtraHoursRequestPage,
    })),
);
const FinancialRecordsPage = lazy(() =>
    import("./pages/FinancialRecordsPage.tsx").then((module) => ({
        default: module.FinancialRecordsPage,
    })),
);
// Bachelor topics page is switched off: no route, no sidebar link. The page code
// stays in pages/BachelorTopicsPage.tsx. To bring it back, restore this lazy import and
// <Route path="/bachelor-topics" element={<BachelorTopicsPage />} /> below, and the
// "Bachelor topics" item in components/Sidebar.tsx.
// Req 129: internal internship postings (Coordinator) and a student's linked postings.
const InternshipPostingsPage = lazy(() =>
    import("./pages/InternshipPostingsPage.tsx").then((module) => ({
        default: module.InternshipPostingsPage,
    })),
);
// Req 130: a posting's details, seats and signed-up students.
const InternshipPostingDetailsPage = lazy(() =>
    import("./pages/InternshipPostingDetailsPage.tsx").then((module) => ({
        default: module.InternshipPostingDetailsPage,
    })),
);
// Req 129 and 131: the create / edit posting page.
const InternshipPostingFormPage = lazy(() =>
    import("./pages/InternshipPostingFormPage.tsx").then((module) => ({
        default: module.InternshipPostingFormPage,
    })),
);
const MyInternshipsPage = lazy(() =>
    import("./pages/MyInternshipsPage.tsx").then((module) => ({
        default: module.MyInternshipsPage,
    })),
);
// Req 133: a student's view of one internship, with their eligibility.
const MyInternshipDetailsPage = lazy(() =>
    import("./pages/MyInternshipDetailsPage.tsx").then((module) => ({
        default: module.MyInternshipDetailsPage,
    })),
);
// Req 135: a student's internship sign-ups, with withdrawing.
const MyInternshipSignUpsPage = lazy(() =>
    import("./pages/MyInternshipSignUpsPage.tsx").then((module) => ({
        default: module.MyInternshipSignUpsPage,
    })),
);
const RemovalRequestsPage = lazy(() => import("./pages/RemovalRequestsPage.tsx"));
const AdvisingSlotSelectionPage = lazy(() =>
    import("./pages/AdvisingSchedules/AdvisingSlotSelectionPage.tsx").then((module) => ({
        default: module.AdvisingSlotSelectionPage,
    })),
);
const PendingWorkDashboardPage = lazy(() =>
    import("./pages/PendingWorkDashboardPage.tsx").then((module) => ({
        default: module.PendingWorkDashboardPage,
    })),
);
const ScheduleHistoryPage = lazy(() =>
    import("./pages/ScheduleHistoryPage.tsx").then((module) => ({
        default: module.ScheduleHistoryPage,
    })),
);
const StudentScheduleHistoryPage = lazy(() =>
    import("./pages/ScheduleHistoryPage.tsx").then((module) => ({
        default: module.StudentScheduleHistoryPage,
    })),
);

export function App() {
    return (
        <AuthProvider>
            <Suspense
                fallback={
                    <Center h="100vh">
                        <Loader />
                    </Center>
                }
            >
                <Routes>
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />

                    <Route
                        element={
                            <ProtectedRoute>
                                <AppLayout />
                            </ProtectedRoute>
                        }
                    >
                        <Route index element={<HomePage />} />
                        <Route path="/home" element={<HomePage />} />
                        <Route path="/profile" element={<ProfilePage />} />
                        <Route path="/notifications" element={<NotificationsPage />} />
                        <Route path="/advising-students" element={<AdvisingStudentsPage />} />
                        <Route path="/course-offerings" element={<CourseOfferingsPage />} />
                        <Route path="/course-offerings/new" element={<CreateOfferingPage />} />
                        <Route path="/course-offerings/:id/edit" element={<CreateOfferingPage />} />
                        <Route path="/course-offerings/:id" element={<OfferingDetailsPage />} />
                        <Route path="/academicterm" element={<TermManagementPage />} />
                        <Route path="/user-management" element={<UserManagement />} />
                        <Route path="/schedule-templates" element={<ScheduleTemplatesPage />} />
                        <Route
                            path="/schedule-templates/new"
                            element={<CreateScheduleTemplatePage />}
                        />
                        {/* Req 29-30: editing a template and its students, as pages */}
                        <Route
                            path="/schedule-templates/:id/edit"
                            element={<EditScheduleTemplatePage />}
                        />
                        <Route
                            path="/schedule-templates/:id/students"
                            element={<ScheduleTemplateStudentsPage />}
                        />
                        <Route path="/courses" element={<CourseCataloguePage />} />
                        <Route
                            path="/advising-students/:studentId"
                            element={<StudentDetailsPage />}
                        />
                        <Route
                            path="/advising-students/:studentId/academic-history"
                            element={<AcademicHistoryPage />}
                        />
                        <Route path="/academic-history" element={<AcademicHistoryPage />} />
                        <Route path="/advising-history" element={<AdvisingHistoryListPage />} />
                        <Route
                            path="/advising-history/:studentId"
                            element={<AcademicHistoryPage />}
                        />
                        <Route
                            path="/transcript"
                            element={<Navigate to="/academic-history?tab=transcript" replace />}
                        />

                        <Route
                            path="/advising-students/:studentId/transcript"
                            element={<StudentTranscriptRedirect />}
                        />
                        <Route path="/graduation-plans" element={<GraduationPlansPage />} />
                        <Route
                            path="/graduation-plans/submitted"
                            element={<SubmittedGraduationPlansPage />}
                        />
                        <Route
                            path="/graduation-plans/submitted/:planId"
                            element={<GraduationPlanPage />}
                        />
                        {/* Req 114: an advising student's accepted graduation plan */}
                        <Route path="/my-graduation-plan" element={<GraduationPlanPage own />} />
                        {/* Req 108-109: exit-exam requests (pages by Heba) */}
                        <Route path="/exit-exam-requests" element={<ExitExamRequestsPage />} />
                        {/* Req 115: an advising student's own exit-exam requests */}
                        <Route path="/my-exit-exam-requests" element={<MyExitExamRequestsPage />} />
                        <Route
                            path="/exit-exam-requests/:requestId"
                            element={<ExitExamRequestReviewPage />}
                        />
                        <Route
                            path="/advising-students/:studentId/graduation-plan"
                            element={<GraduationPlanPage />}
                        />
                        <Route path="/schedule" element={<SchedulePage />} />
                        <Route path="/my-courses" element={<MyCoursesPage />} />

                        <Route
                            path="/advising-students/:studentId/schedule"
                            element={<SchedulePage />}
                        />

                        {/* Req 83: Advisor submits an extra-hours request */}
                        <Route
                            path="/advising-students/:studentId/extra-hours"
                            element={<ExtraHoursRequestPage />}
                        />
                        <Route path="/financial-records" element={<FinancialRecordsPage />} />
                        {/* Req 84, 85 and 86: Coordinator views, searches and filters requests */}
                        <Route
                            path="/extra-hours-requests"
                            element={<CoordinatorExtraHoursRequestsPage />}
                        />
                        <Route
                            path="/extra-hours-requests/:id"
                            element={<CoordinatorExtraHoursRequestPage />}
                        />

                        <Route
                            path="/advising-students/:studentId/draft-schedule"
                            element={<DraftSchedulePage />}
                        />
                        <Route path="/swap-schedule" element={<ScheduleSwapHubPage />} />
                        <Route path="/available-swaps" element={<ScheduleSwapHubPage />} />
                        <Route path="/my-swap-requests" element={<ScheduleSwapHubPage />} />
                        <Route
                            path="/swap-schedule/compare/:id"
                            element={<SwapComparisonPage of="group" />}
                        />
                        <Route
                            path="/available-swaps/compare/:id"
                            element={<SwapComparisonPage of="request" />}
                        />
                        <Route path="/swap-requests" element={<SwapRequestsPage />} />
                        <Route path="/slot-change-requests" element={<SlotChangeRequestsPage />} />
                        <Route path="/slot-change-review" element={<SlotChangeReviewPage />} />
                        <Route path="/slot-change-review/:id" element={<SlotChangeRequestPage />} />

                        <Route path="/wallet" element={<WalletPage />} />
                        <Route path="/calendar-integration" element={<CalendarIntegrationPage />} />

                        <Route path="/advisors" element={<AdvisorsPage />} />
                        <Route path="/advisor-assignments" element={<AdvisorAssignmentPage />} />
                        <Route path="/my-advisor" element={<MyAdvisorPage />} />
                        <Route path="/pending-work" element={<PendingWorkDashboardPage />} />
                        {/* Req 123: history of schedule processing and reopening actions */}
                        <Route path="/schedule-history" element={<ScheduleHistoryPage />} />
                        <Route
                            path="/schedule-history/:studentId"
                            element={<StudentScheduleHistoryPage />}
                        />
                        <Route path="/students" element={<StudentDirectoryPage />} />
                        <Route path="/students/:studentId" element={<StudentDetailsPage />} />

                        <Route
                            path="/advising-students/:studentId/advising-schedule/courses"
                            element={<AdvisingCourseSelectionPage />}
                        />
                        <Route path="/removal-requests" element={<RemovalRequestsPage />} />
                        {/* Req 129: internal internship postings */}
                        <Route path="/internships" element={<InternshipPostingsPage />} />
                        {/* Req 129 and 131: create and edit a posting, as pages */}
                        <Route path="/internships/new" element={<InternshipPostingFormPage />} />
                        <Route
                            path="/internships/:id/edit"
                            element={<InternshipPostingFormPage />}
                        />
                        {/* Req 130: one posting's details and signed-up students */}
                        <Route path="/internships/:id" element={<InternshipPostingDetailsPage />} />
                        <Route path="/my-internships" element={<MyInternshipsPage />} />
                        {/* Req 133: one internship's full details and my eligibility */}
                        <Route
                            path="/my-internships/:id"
                            element={<MyInternshipDetailsPage />}
                        />
                        {/* Req 135: my internship sign-ups, and withdrawing one */}
                        <Route
                            path="/my-internship-signups"
                            element={<MyInternshipSignUpsPage />}
                        />
                        <Route
                            path="/advising-students/:studentId/advising-schedule/slots"
                            element={<AdvisingSlotSelectionPage />}
                        />
                        <Route path="*" element={<NotFoundPage />} />
                    </Route>
                </Routes>
            </Suspense>
        </AuthProvider>
    );
}
