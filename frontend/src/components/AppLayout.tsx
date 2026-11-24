import { Box, Flex } from "@mantine/core";
import { Outlet, useLocation } from "react-router";
import { Sidebar } from "./Sidebar.tsx";
import { AppHeader } from "./AppHeader.tsx";
import { PageBoundary } from "./ui/PageBoundary.tsx";
import "./appShell.css";
import { BackLink } from "./BackLink.tsx";

function layoutHeader(path: string): { title: string; subtitle: string } | undefined {
    if (path === "/profile") {
        return { title: "My profile", subtitle: "Manage your account information and security" };
    }
    if (path === "/user-management") {
        return { title: "User management", subtitle: "Manage system users and roles" };
    }
    if (path === "/advising-history") {
        return { title: "Advising history", subtitle: "View past advising records" };
    }
    if (path === "/schedule-history" || /^\/schedule-history\/[^/]+$/.test(path)) {
        return {
            title: "Schedule history",
            subtitle: "Processing and reopening actions on advising schedules",
        };
    }
    if (path === "/course-offerings/new") {
        return { title: "Create course offering", subtitle: "Publish an offering for the term" };
    }
    if (/^\/course-offerings\/[^/]+\/edit$/.test(path)) {
        return { title: "Edit course offering", subtitle: "Update the offering for this term" };
    }
    if (/^\/course-offerings\/[^/]+$/.test(path)) {
        return { title: "Course offering", subtitle: "View and manage offering details" };
    }
    if (/^\/(?:advising-)?students\/[^/]+$/.test(path)) {
        return { title: "Student details", subtitle: "View student academic information" };
    }
    if (/^\/advising-students\/[^/]+\/draft-schedule$/.test(path)) {
        return { title: "Advising draft builder", subtitle: "Build a student's draft schedule" };
    }
}

export function AppLayout() {
    const { pathname } = useLocation();
    const header = layoutHeader(pathname);

    return (
        <Flex className="app-shell" bg="var(--app-canvas)" mih="100vh" gap={24} p={24}>
            <Sidebar />
            <Box
                component="main"
                id="main-content"
                style={{
                    flex: 1,
                    minWidth: 0,
                    position: "relative",
                    zIndex: 0,
                    display: "flex",
                    flexDirection: "column",
                    gap: 24,
                }}
            >
                <BackLink />
                {header && <AppHeader title={header.title} subtitle={header.subtitle} />}
                <PageBoundary>
                    <Outlet />
                </PageBoundary>
            </Box>
        </Flex>
    );
}
