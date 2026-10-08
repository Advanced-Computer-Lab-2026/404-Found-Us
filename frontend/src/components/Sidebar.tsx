import type { ComponentType } from "react";
import { NavLink as RouterNavLink, useLocation, useNavigate } from "react-router";
import { Box, Flex, NavLink, Stack, Text, ThemeIcon } from "@mantine/core";
import {
    IconSchool,
    IconLayoutDashboard,
    IconCalendar,
    IconBook,
    IconArrowsLeftRight,
    IconCertificate,
    IconWallet,
    IconBell,
    IconUser,
    IconLogout,
    IconUsers,
} from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";

interface NavItem {
    label: string;
    to?: string;
    icon: ComponentType<{ size?: number }>;
}

const STUDENT_MENU_ITEMS: NavItem[] = [
    { label: "Dashboard", icon: IconLayoutDashboard },
    { label: "My schedule", to: "/schedule", icon: IconCalendar },
    { label: "Whole-schedule swap", to: "/swap-schedule", icon: IconArrowsLeftRight },
    { label: "Requests", icon: IconArrowsLeftRight },
    { label: "Academic record", icon: IconCertificate },
    { label: "Notifications", to: "/notifications", icon: IconBell },
];

const ADVISING_STUDENT_MENU_ITEMS: NavItem[] = [
    { label: "Dashboard", icon: IconLayoutDashboard },
    { label: "My schedule", to: "/schedule", icon: IconCalendar },
    { label: "Courses", icon: IconBook },
    { label: "Requests", icon: IconArrowsLeftRight },
    { label: "Academic record", icon: IconCertificate },
    { label: "Wallet & payments", to: "/wallet", icon: IconWallet },
    { label: "Notifications", to: "/notifications", icon: IconBell },
];

const ADMIN_MENU_ITEMS: NavItem[] = [
    { label: "Dashboard", icon: IconLayoutDashboard },
    {
        label: "Term Management",
        to: "/academicterm",
        icon: IconCalendar,
    },
    {
        label: "Course Catalogue",
        to: "/courses",
        icon: IconBook,
    },
    
    { label: "Advising requests", icon: IconArrowsLeftRight },
    { label: "Schedules", to: "/schedule", icon: IconCalendar },
    { label: "Academic records", icon: IconCertificate },
    { label: "Notifications", to: "/notifications", icon: IconBell },
    { label: "Academic History", to: "/academic-history", icon: IconBook },
];

// Req 55: only Advising Students have a transcript page
const ADVISING_STUDENT_MENU_ITEMS: NavItem[] = [
    ...STUDENT_MENU_ITEMS,
    { label: "Transcript", to: "/transcript", icon: IconCertificate },
];

const ADVISOR_MENU_ITEMS: NavItem[] = [
    { label: "Dashboard", icon: IconLayoutDashboard },
    {
        label: "Advising students",
        to: "/advising-students",
        icon: IconUsers,
    },
    { label: "Advising requests", icon: IconArrowsLeftRight },
    { label: "Schedules", to: "/schedule", icon: IconCalendar },
    { label: "Academic records", icon: IconCertificate },
    { label: "Notifications", to: "/notifications", icon: IconBell },
    { label: "Advising History", to: "/advising-history", icon: IconBook },
];


const COORDINATOR_MENU_ITEMS: NavItem[] = [
    { label: "Schedules", to: "/schedule", icon: IconCalendar },
    { label: "Notifications", to: "/notifications", icon: IconBell },
    { label: "Advising History", to: "/advising-history", icon: IconBook },
];

const ADMIN_MENU_ITEMS: NavItem[] = [
    { label: "Schedules", to: "/schedule", icon: IconCalendar },
    { label: "Notifications", to: "/notifications", icon: IconBell },
];

const COORDINATOR_MENU_ITEMS: NavItem[] = [
    { label: "Schedules", to: "/schedule", icon: IconCalendar },
    { label: "Notifications", to: "/notifications", icon: IconBell },
];


export function Sidebar() {
    const location = useLocation();
    const navigate = useNavigate();
    const { user, logout } = useAuth();

    const menuItems =
        user?.role === "Advisor"
            ? ADVISOR_MENU_ITEMS
            : user?.role === "Coordinator"
              ? COORDINATOR_MENU_ITEMS
              : user?.role === "Administrator"
                ? ADMIN_MENU_ITEMS
                : user?.role === "Advising Student"
                  ? ADVISING_STUDENT_MENU_ITEMS
                  : STUDENT_MENU_ITEMS;

    const portalLabel =
        user?.role === "Advisor"
            ? "Advisor portal"
            : user?.role === "Coordinator"
              ? "Coordinator portal"
              : user?.role === "Administrator"
                ? "Administrator portal"
                : "Student portal";

    async function handleLogout() {
        await logout();
        navigate("/login");
    }

    return (
        <Flex direction="column" bg="white" w={248} px={16} py={20} style={{ borderRadius: 24 }}>
            <Flex align="center" gap={12} pb={20} pl={8}>
                <ThemeIcon size={40} radius="md" color="brand">
                    <IconSchool size={20} />
                </ThemeIcon>

                <Box>
                    <Text fz={16} fw={600} lh={1.3}>
                        GUC Schedule
                    </Text>

                    <Text fz={12} c="dimmed" lh={1.35}>
                        {portalLabel}
                    </Text>
                </Box>
            </Flex>

            <Text fz={11} fw={600} c="dimmed" tt="uppercase" lts={0.5} pl={12} pb={4}>
                Menu
            </Text>

            <Stack gap={4}>
                {menuItems.map((item) => {
                    const Icon = item.icon;

                    const isActive =
                        item.to != null &&
                        (location.pathname === item.to ||
                            location.pathname.startsWith(`${item.to}/`));

                    const sharedProps = {
                        label: item.label,
                        leftSection: <Icon size={20} />,
                        active: isActive,
                        variant: "filled" as const,
                        h: 42,
                        px: 12,
                        style: { borderRadius: 12 },
                    };

                    return item.to ? (
                        <NavLink
                            key={item.label}
                            component={RouterNavLink}
                            to={item.to}
                            {...sharedProps}
                        />
                    ) : (
                        <NavLink key={item.label} disabled {...sharedProps} />
                    );
                })}
            </Stack>

            <Box style={{ flex: 1 }} />

            <Stack gap={4}>
                <NavLink
                    component={RouterNavLink}
                    to="/profile"
                    label="My profile"
                    leftSection={<IconUser size={20} />}
                    active={location.pathname === "/profile"}
                    variant="filled"
                    h={42}
                    px={12}
                    style={{ borderRadius: 12 }}
                />

                <NavLink
                    label="Log out"
                    leftSection={<IconLogout size={20} />}
                    onClick={() => void handleLogout()}
                    variant="filled"
                    h={42}
                    px={12}
                    style={{ borderRadius: 12 }}
                />
            </Stack>
        </Flex>
    );
}
