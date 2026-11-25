import { Navigate } from "react-router";
import { AdminHome } from "../components/home/AdminHome.tsx";
import { AdvisorHome } from "../components/home/AdvisorHome.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { homePath } from "../utils/homePath.ts";

/** Advisors and Administrators start here; every other role starts on a page of its own. */
export function HomePage() {
    const { user } = useAuth();
    if (user?.role === "Advisor") return <AdvisorHome />;
    if (user?.role === "Administrator") return <AdminHome />;
    return <Navigate to={homePath(user?.role)} replace />;
}
