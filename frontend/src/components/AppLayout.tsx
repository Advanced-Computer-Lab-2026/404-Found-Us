import { Box } from "@mantine/core";
import { Outlet, useLocation } from "react-router";
import { useAuth } from "../context/AuthContext.tsx";
import { TopNavigation } from "./TopNavigation.tsx";
import { AppHeader } from "./AppHeader.tsx";
import { pageHeaderMeta } from "./pageHeaderMeta.ts";
import { RouteWorkflowRibbon } from "./RouteWorkflowRibbon.tsx";

export function AppLayout() {
    const { pathname } = useLocation();
    const { user } = useAuth();
    const header = pageHeaderMeta(pathname, user?.role);
    return <div className="app-shell"><TopNavigation /><Box component="main" className="app-content"><AppHeader {...header} /><RouteWorkflowRibbon /><Outlet /></Box></div>;
}
