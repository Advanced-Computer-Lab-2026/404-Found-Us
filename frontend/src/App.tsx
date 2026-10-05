import { Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "./context/AuthContext.tsx";
import { ProtectedRoute } from "./components/ProtectedRoute.tsx";
import { AppLayout } from "./components/AppLayout.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { ProfilePage } from "./pages/ProfilePage.tsx";
import { NotificationsPage } from "./pages/NotificationsPage.tsx";
import { AdvisingStudentsPage } from "./pages/AdvisingStudentsPage.tsx";
import { SchedulePage } from "./pages/SchedulePage.tsx";
import { WalletPage } from "./pages/WalletPage.tsx";
export function App() {
    return (
        <AuthProvider>
            <Routes>
                <Route path="/login" element={<LoginPage />} />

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
                    <Route path="/advising-students/:studentId" element={<SchedulePage />} />
                    <Route path="/schedule" element={<SchedulePage />} />
                    <Route path="/wallet" element={<WalletPage />} />
                </Route>

                <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
        </AuthProvider>
    );
}
