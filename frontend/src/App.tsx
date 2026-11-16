import { Navigate, Route, Routes, useParams } from "react-router";
import { AuthProvider } from "./context/AuthContext.tsx";
import { ProtectedRoute } from "./components/ProtectedRoute.tsx";
import { AppLayout } from "./components/AppLayout.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage.tsx";
import { ProfilePage } from "./pages/ProfilePage.tsx";
import { NotificationsPage } from "./pages/NotificationsPage.tsx";
import { AdvisingStudentsPage } from "./pages/AdvisingStudentsPage.tsx";
import CourseOfferingsPage from "./pages/CourseOfferingsPage.tsx";
import CreateOfferingPage from "./pages/CreateOfferingPage.tsx";
import OfferingDetailsPage from "./pages/OfferingDetailsPage.tsx";
import { SchedulePage } from "./pages/SchedulePage.tsx";
import { AcademicHistoryPage } from "./pages/AcademicHistoryPage.tsx";
import { AdvisingHistoryListPage } from "./pages/AdvisingHistoryListPage.tsx";
import { TranscriptPage } from "./pages/TranscriptPage.tsx";
import { GraduationPlanPage } from "./pages/GraduationPlanPage.tsx";
import { TermManagementPage } from "./pages/TermManagementPage.tsx";
import { CourseCataloguePage } from "./pages/CourseCataloguePage.tsx";
import { SwapSchedulePage } from "./pages/SwapSchedulePage.tsx";
import { SwapRequestsPage } from "./pages/SwapRequestsPage.tsx";
import { OpenSwapRequestsPage } from "./pages/OpenSwapRequestsPage.tsx";
import { MySwapRequestsPage } from "./pages/MySwapRequestsPage.tsx";
import { WalletPage } from "./pages/WalletPage.tsx";
import { AdvisorsPage } from "./pages/AdvisorsPage.tsx";
import { AdvisorAssignmentPage } from "./pages/AdvisorAssignmentPage.tsx";
import { MyAdvisorPage } from "./pages/MyAdvisorPage.tsx";
import { StudentDirectoryPage } from "./pages/StudentDirectoryPage.tsx";
import { StudentDetailsPage } from "./pages/StudentDetailsPage.tsx";
import { ScheduleTemplatesPage } from "./pages/ScheduleTemplatesPage.tsx";
import { UserManagement } from "./components/UserManagement.tsx";
import { CalendarIntegrationPage } from "./pages/CalendarIntegrationPage.tsx";
import { SlotChangeRequestsPage } from "./pages/SlotChangeRequestsPage.tsx";
import { SlotChangeReviewPage } from "./pages/SlotChangeReviewPage.tsx";
import { AdvisingCourseSelectionPage } from "./pages/AdvisingSchedules/AdvisingCourseSelectionPage.tsx";
import { AdvisingSlotSelectionPage } from "./pages/AdvisingSchedules/AdvisingSlotSelectionPage.tsx";
import { AdvisingScheduleReviewPage } from "./pages/AdvisingSchedules/AdvisingScheduleReviewPage.tsx";
import { PendingWorkDashboardPage } from "./pages/PendingWorkDashboardPage.tsx";
import { GraduationPlansPage } from "./pages/GraduationPlansPage.tsx";
import { GraduationPlanReviewPage } from "./pages/GraduationPlanReviewPage.tsx";
import { ExitExamRequestsPage } from "./pages/ExitExamRequestsPage.tsx";
import { ExitExamRequestReviewPage } from "./pages/ExitExamRequestReviewPage.tsx";

function LegacyDraftScheduleRedirect() {
    const { studentId = "" } = useParams<{ studentId: string }>();
    return (
        <Navigate
            to={`/advising-students/${encodeURIComponent(studentId)}/advising-schedule/courses`}
            replace
        />
    );
}

export function App() {
    return (
        <AuthProvider>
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
                    <Route path="/courses" element={<CourseCataloguePage />} />
                    <Route path="/advising-students/:studentId" element={<StudentDetailsPage />} />
                    <Route
                        path="/advising-students/:studentId/academic-history"
                        element={<AcademicHistoryPage />}
                    />
                    <Route path="/academic-history" element={<AcademicHistoryPage />} />
                    <Route path="/advising-history" element={<AdvisingHistoryListPage />} />
                    <Route path="/advising-history/:studentId" element={<AcademicHistoryPage />} />
                    <Route path="/transcript" element={<TranscriptPage />} />
                    <Route
                        path="/advising-students/:studentId/transcript"
                        element={<TranscriptPage />}
                    />
                    <Route
                        path="/advising-students/:studentId/graduation-plan"
                        element={<GraduationPlanPage />}
                    />
                    <Route path="/graduation-plans" element={<GraduationPlansPage />} />
                    <Route
                        path="/graduation-plans/:planId"
                        element={<GraduationPlanReviewPage />}
                    />
                    <Route path="/exit-exam-requests" element={<ExitExamRequestsPage />} />
                    <Route
                        path="/exit-exam-requests/:requestId"
                        element={<ExitExamRequestReviewPage />}
                    />
                    <Route path="/schedule" element={<SchedulePage />} />
                    <Route
                        path="/advising-students/:studentId/schedule"
                        element={<SchedulePage />}
                    />
                    <Route
                        path="/advising-students/:studentId/draft-schedule"
                        element={<LegacyDraftScheduleRedirect />}
                    />
                    <Route path="/swap-schedule" element={<SwapSchedulePage />} />
                    <Route path="/available-swaps" element={<OpenSwapRequestsPage />} />
                    <Route path="/my-swap-requests" element={<MySwapRequestsPage />} />
                    <Route path="/swap-requests" element={<SwapRequestsPage />} />
                    <Route path="/slot-change-requests" element={<SlotChangeRequestsPage />} />
                    <Route path="/slot-change-review" element={<SlotChangeReviewPage />} />
                    <Route path="/wallet" element={<WalletPage />} />
                    <Route path="/calendar-integration" element={<CalendarIntegrationPage />} />

                    <Route path="/advisors" element={<AdvisorsPage />} />
                    <Route path="/advisor-assignments" element={<AdvisorAssignmentPage />} />
                    <Route path="/my-advisor" element={<MyAdvisorPage />} />
                    <Route path="/pending-work" element={<PendingWorkDashboardPage />} />
                    <Route path="/students" element={<StudentDirectoryPage />} />
                    <Route path="/students/:studentId" element={<StudentDetailsPage />} />
                    <Route
                        path="/advising-students/:studentId/advising-schedule/courses"
                        element={<AdvisingCourseSelectionPage />}
                    />
                    <Route
                        path="/advising-students/:studentId/advising-schedule/slots"
                        element={<AdvisingSlotSelectionPage />}
                    />
                    <Route
                        path="/advising-students/:studentId/advising-schedule/review"
                        element={<AdvisingScheduleReviewPage />}
                    />
                </Route>

                <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
        </AuthProvider>
    );
}
