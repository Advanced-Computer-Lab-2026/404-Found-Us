import { Box, Flex } from "@mantine/core";
import { Outlet } from "react-router";
import { Sidebar } from "./Sidebar.tsx";
import { AppHeader } from "./AppHeader.tsx";
import { useLocation } from "react-router";

export function AppLayout() {
    const location = useLocation();

    // Basic mapping of routes to titles and subtitles
    const routeConfigs: Record<string, { title: string; subtitle: string }> = {
        "/profile": { title: "My profile", subtitle: "Your account and academic information" },
        "/notifications": { title: "Notifications", subtitle: "Stay updated with the latest university alerts" },
        "/advising-students": { title: "Advising Students", subtitle: "Manage students assigned to your advising" },
        "/course-offerings": { title: "Course Offerings", subtitle: "Manage published course offerings for the term" },
        "/academicterm": { title: "Term Management", subtitle: "Configure academic terms and dates" },
        "/user-management": { title: "User Management", subtitle: "Manage system users and roles" },
        "/schedule-templates": { title: "Schedule Templates", subtitle: "Create and manage schedule templates" },
        "/courses": { title: "Course Catalogue", subtitle: "Browse and manage all available courses" },
        "/advising-history": { title: "Advising History", subtitle: "View past advising records" },
        "/transcript": { title: "Transcript", subtitle: "Official academic records" },
        "/schedule": { title: "Weekly Schedule", subtitle: "Your academic timetable" },
        "/swap-schedule": { title: "Swap Schedule", subtitle: "Request and manage schedule swaps" },
        "/swap-requests": { title: "Swap Requests", subtitle: "Review and process swap requests" },
        "/slot-change-requests": { title: "Slot Change Requests", subtitle: "Manage student slot change requests" },
        "/slot-change-review": { title: "Slot Change Review", subtitle: "Review pending slot changes" },
        "/wallet": { title: "Wallet", subtitle: "Manage your payment credits" },
        "/calendar-integration": { title: "Calendar Integration", subtitle: "Sync your schedule with external calendars" },
        "/advisors": { title: "Advisors", subtitle: "University advising staff directory" },
        "/advisor-assignments": { title: "Advisor Assignments", subtitle: "Assign students to advisors" },
        "/my-advisor": { title: "My Advisor", subtitle: "Your assigned academic advisor" },
        "/students": { title: "Student Directory", subtitle: "Search and browse all students" },
    };

    const path = location.pathname;
    const config = routeConfigs[path] || { title: "University Portal", subtitle: "Academic Management System" };

    return (
        <Flex bg="var(--app-canvas)" mih="100vh" gap={24} p={24}>
            <Sidebar />
            <Box style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 24 }}>
                <AppHeader title={config.title} subtitle={config.subtitle} />
                <Outlet />
            </Box>
        </Flex>
    );
}
