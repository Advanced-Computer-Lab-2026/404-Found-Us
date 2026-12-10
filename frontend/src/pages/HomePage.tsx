import { Navigate } from "react-router";
import { useAuth } from "../context/AuthContext.tsx";
import { homePath } from "../utils/homePath.ts";

/** Advisors and Administrators start here; every other role starts on a page of its own. */
export function HomePage() {
    const { user } = useAuth();
    return <Navigate to={homePath(user?.role)} replace />;
}
