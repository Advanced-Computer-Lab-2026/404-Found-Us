
import { Navigate, Route, Routes } from "react-router";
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
import DraftSchedulePage from "./pages/DraftSchedulePage.tsx";
import { AcademicHistoryPage } from "./pages/AcademicHistoryPage.tsx";
import { AdvisingHistoryListPage } from "./pages/AdvisingHistoryListPage.tsx";
import { TranscriptPage } from "./pages/TranscriptPage.tsx";
import { GraduationPlanPage } from "./pages/GraduationPlanPage.tsx";
import { GraduationPlansPage } from "./pages/GraduationPlansPage.tsx";
import { SubmittedGraduationPlansPage } from "./pages/SubmittedGraduationPlansPage.tsx";
import { ExitExamRequestsPage } from "./pages/ExitExamRequestsPage.tsx";
import { ExitExamRequestReviewPage } from "./pages/ExitExamRequestReviewPage.tsx";
import { MyExitExamRequestsPage } from "./pages/MyExitExamRequestsPage.tsx";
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
import { ExtraHoursRequestPage } from "./pages/ExtraHoursRequestPage.tsx";
import { CoordinatorExtraHoursRequestsPage } from "./pages/CoordinatorExtraHoursRequestsPage.tsx";
import { FinancialRecordsPage } from "./pages/FinancialRecordsPage.tsx";
import { BachelorTopicsPage } from "./pages/BachelorTopicsPage.tsx";
import RemovalRequestsPage from "./pages/RemovalRequestsPage.tsx";
import { AdvisingSlotSelectionPage } from "./pages/AdvisingSchedules/AdvisingSlotSelectionPage.tsx";
import { PendingWorkDashboardPage } from "./pages/PendingWorkDashboardPage.tsx";
import { ScheduleHistoryPage, StudentScheduleHistoryPage } from "./pages/ScheduleHistoryPage.tsx";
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
                    <Route path="/bachelor-topics" element={<BachelorTopicsPage />} />
                    {/* Req 84, 85 and 86: Coordinator views, searches and filters requests */}
<Route
    path="/extra-hours-requests"
    element={<CoordinatorExtraHoursRequestsPage />}
/>

    
                    <Route
                        path="/advising-students/:studentId/draft-schedule"
                        element={<DraftSchedulePage />}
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
                    <Route
                        path="/advising-students/:studentId/advising-schedule/slots"
                        element={<AdvisingSlotSelectionPage />}
                    />
                </Route>

                <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
        </AuthProvider>
    );
}
