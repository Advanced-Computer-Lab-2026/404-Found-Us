import { Box, Flex } from "@mantine/core";
import { Outlet, useLocation } from "react-router";
import { TopNavigation } from "./TopNavigation.tsx";
import { AppHeader } from "./AppHeader.tsx";

function layoutHeader(path: string): { title: string; subtitle: string } | undefined {
    if (path === "/profile") {
        return { title: "My profile", subtitle: "Manage your account information and security" };
    }
    if (path === "/user-management") {
        return { title: "User Management", subtitle: "Manage system users and roles" };
    }
    if (path === "/advising-history") {
        return { title: "Advising History", subtitle: "View past advising records" };
    }
    if (path === "/swap-schedule") {
        return { title: "Swap Schedule", subtitle: "Request and manage schedule swaps" };
    }
    if (path === "/course-offerings/new") {
        return { title: "Create Course Offering", subtitle: "Publish an offering for the term" };
    }
    if (/^\/course-offerings\/[^/]+\/edit$/.test(path)) {
        return { title: "Edit Course Offering", subtitle: "Update the offering for this term" };
    }
    if (/^\/course-offerings\/[^/]+$/.test(path)) {
        return { title: "Course Offering", subtitle: "View and manage offering details" };
    }
    if (/^\/(?:advising-)?students\/[^/]+$/.test(path)) {
        return { title: "Student Details", subtitle: "View student academic information" };
    }
    if (/^\/advising-students\/[^/]+\/draft-schedule$/.test(path)) {
        return { title: "Advising Draft Builder", subtitle: "Build a student's draft schedule" };
    }
}

export function AppLayout() {
    const { pathname } = useLocation();
    const header = layoutHeader(pathname);

    return (
        <Flex direction="column" bg="var(--app-canvas)" mih="100vh">
            <TopNavigation />
            <Box
                className="app-content"
                p={{ base: 12, sm: 20, lg: 24 }}
                style={{
                    flex: 1,
                    minWidth: 0,
                    display: "flex",
                    flexDirection: "column",
                    gap: 24,
                }}
            >
                {header && <AppHeader title={header.title} subtitle={header.subtitle} />}
                <Outlet />
            </Box>
        </Flex>
    );
}
