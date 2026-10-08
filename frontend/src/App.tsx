import { Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "./context/AuthContext.tsx";
import { ProtectedRoute } from "./components/ProtectedRoute.tsx";
import { AppLayout } from "./components/AppLayout.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage.tsx";
import { ProfilePage } from "./pages/ProfilePage.tsx";
import { NotificationsPage } from "./pages/NotificationsPage.tsx";
import { AdvisingStudentsPage } from "./pages/AdvisingStudentsPage.tsx";
import { AdvisingStudentDetailsPage } from "./pages/AdvisingStudentDetailsPage.tsx";
import { AdvisorsPage } from "./pages/AdvisorsPage.tsx";
import { AdvisorAssignmentPage } from "./pages/AdvisorAssignmentPage.tsx";
import { MyAdvisorPage } from "./pages/MyAdvisorPage.tsx";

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
                    <Route
                        path="advising-students/:studentId"
                        element={<AdvisingStudentDetailsPage />}
                    />
                    <Route path="/advisors" element={<AdvisorsPage />} />
                    <Route path="/advisor-assignments" element={<AdvisorAssignmentPage />} />
                    <Route path="/my-advisor" element={<MyAdvisorPage />} />
                </Route>

                <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
        </AuthProvider>
    );
}