import { useState, type ComponentType } from "react";
import {
    Link as RouterLink,
    NavLink as RouterNavLink,
    useLocation,
    useNavigate,
} from "react-router";
import {
    ActionIcon,
    Box,
    Flex,
    NavLink,
    Stack,
    Text,
    ThemeIcon,
    Tooltip,
} from "@mantine/core";
import {
    IconSchool,
    IconLayoutDashboard,
    IconCalendar,
    IconCalendarShare,
    IconBook,
    IconArrowsLeftRight,
    IconCertificate,
    IconWallet,
    IconBell,
    IconUser,
    IconLogout,
    IconUsers,
    IconUserPlus,
    IconUserCheck,
    IconList,
    IconUserCog,
    IconTemplate,
    IconLayoutSidebarLeftCollapse,
    IconLayoutSidebarLeftExpand,
} from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";

interface NavItem {
    label: string;
    to?: string;
    icon: ComponentType<{ size?: number }>;
}

const STUDENT_MENU_ITEMS: NavItem[] = [
    { label: "My schedule", to: "/schedule", icon: IconCalendar },
    { label: "Google Calendar", to: "/calendar-integration", icon: IconCalendarShare },
    { label: "Whole-schedule swap", to: "/swap-schedule", icon: IconArrowsLeftRight },
    //{ label: "Requests", icon: IconArrowsLeftRight },
    //{ label: "Academic record", icon: IconCertificate },
    { label: "Wallet & payments", to: "/wallet", icon: IconWallet },
    { label: "Notifications", to: "/notifications", icon: IconBell },
    { label: "Academic History", to: "/academic-history", icon: IconBook }
];

// Req 55: only Advising Students have a transcript page
const ADVISING_STUDENT_MENU_ITEMS: NavItem[] = [
    ...STUDENT_MENU_ITEMS,
    { label: "Transcript", to: "/transcript", icon: IconCertificate },
    { label: "My advisor", to: "/my-advisor", icon: IconUserCheck },
    // Req 41-42: the advising student's slot-change requests
    { label: "Slot-change requests", to: "/slot-change-requests", icon: IconArrowsLeftRight },
];





const ADMIN_MENU_ITEMS: NavItem[] = [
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

    { label: "Student Directory", to: "/students", icon: IconList },
    {
    label: "User Management",
    to: "/user-management",
    icon: IconUsers,
},

    {
        label: "Course Offerings",
        to: "/course-offerings",
        icon: IconBook,
    },
    // {
    //     label: "Import Courses (CSV)",
    //     to: "/404",
    //     icon: IconBook,
    // },
    // {
    //     label: "Duplicate Offerings",
    //     to: "/404",
    //     icon: IconBook,
    // },
    /*{
        label: "User Management",
        to: "/404",
        icon: IconUsers,
    },

    {
        label: "Advising Requests",
        to: "/404",
        icon: IconArrowsLeftRight,
    },*/

    {
         label: "Schedules",
         to: "/schedule",
         icon: IconCalendar,
    },
    // {
    //     label: "Academic Records",
    //     to: "/404",
    //     icon: IconCertificate,
    // },
    {
        label: "Notifications",
        to: "/notifications",
        icon: IconBell,
    },
    

   
];



const ADVISOR_MENU_ITEMS: NavItem[] = [
    //{ label: "Dashboard", icon: IconLayoutDashboard },
    {
        label: "Advising students",
        to: "/advising-students",
        icon: IconUsers,
    },
    // Req 103-107: straight to the advisor's students and their graduation plans
    { label: "Graduation plans", to: "/graduation-plans", icon: IconCertificate },
    //{ label: "Advising requests", icon: IconArrowsLeftRight },
    { label: "Swap requests", to: "/swap-requests", icon: IconArrowsLeftRight },
    { label: "Slot-change requests", to: "/slot-change-review", icon: IconArrowsLeftRight },
    { label: "Schedules", to: "/schedule", icon: IconCalendar },
    //{ label: "Academic records", icon: IconCertificate },
    { label: "Notifications", to: "/notifications", icon: IconBell },
    { label: "Advising History", to: "/advising-history", icon: IconBook },
];


const COORDINATOR_MENU_ITEMS: NavItem[] = [
    { label: "Advisors", to: "/advisors", icon: IconUsers },
    { label: "Assign advisors", to: "/advisor-assignments", icon: IconUserPlus },
    { label: "Student Directory", to: "/students", icon: IconList },
    { label: "Schedules", to: "/schedule", icon: IconCalendar },
    { label: "Swap requests", to: "/swap-requests", icon: IconArrowsLeftRight },
    { label: "Slot-change requests", to: "/slot-change-review", icon: IconArrowsLeftRight },
    { label: "Schedule templates", to: "/schedule-templates", icon: IconTemplate },
    { label: "Notifications", to: "/notifications", icon: IconBell },
    { label: "Advising History", to: "/advising-history", icon: IconBook },
];

/*
 * Collapsed = a slim icon rail (RAIL_WIDTH) that is all the page layout
 * reserves space for. Hovering the rail expands the full menu on top of the
 * page (overlay, nothing shifts). The pin button keeps it open and pushes
 * the content like a normal sidebar.
 */
const RAIL_WIDTH = 72;
const FULL_WIDTH = 248;
const PIN_STORAGE_KEY = "sidebar-pinned";

function readPinned(): boolean {
    try {
        return localStorage.getItem(PIN_STORAGE_KEY) === "true";
    } catch {
        return false;
    }
}

function savePinned(value: boolean) {
    try {
        localStorage.setItem(PIN_STORAGE_KEY, String(value));
    } catch {
        // Ignore storage errors (private mode, etc.)
    }
}

export function Sidebar() {
    const location = useLocation();
    const navigate = useNavigate();
    const { user, logout } = useAuth();

    const [pinned, setPinned] = useState<boolean>(readPinned);
    const [hovered, setHovered] = useState(false);

    const expanded = pinned || hovered;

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

    function togglePinned() {
        setPinned((current) => {
            const next = !current;
            savePinned(next);
            return next;
        });
    }

    const labelStyles = { label: { whiteSpace: "nowrap" as const } };

    const fadeStyle = {
        opacity: expanded ? 1 : 0,
        transition: "opacity 150ms ease",
        whiteSpace: "nowrap" as const,
    };

    return (
        // This wrapper is what the page layout sees: 72px collapsed,
        // 248px only when pinned. The visible panel inside is absolutely
        // positioned so hover-expanding overlays the page instead of
        // pushing it.
        <Box
            className="print-hidden"
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            style={{
                position: "relative",
                flexShrink: 0,
                width: pinned ? FULL_WIDTH : RAIL_WIDTH,
                transition: "width 200ms ease",
            }}
        >
            <Flex
                direction="column"
                bg="white"
                px={16}
                py={20}
                style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    left: 0,
                    width: expanded ? FULL_WIDTH : RAIL_WIDTH,
                    overflow: "hidden",
                    borderRadius: 24,
                    zIndex: 200,
                    transition: "width 200ms ease, box-shadow 200ms ease",
                    boxShadow:
                        expanded && !pinned
                            ? "0 12px 32px rgba(15, 23, 42, 0.18)"
                            : "none",
                }}
            >
                <Flex
                    align="center"
                    gap={12}
                    pb={20}
                    pl={expanded ? 8 : 0}
                    wrap="nowrap"
                >
                    <ThemeIcon
                        size={40}
                        radius="md"
                        color="brand"
                        style={{ flexShrink: 0 }}
                    >
                        <IconSchool size={20} />
                    </ThemeIcon>

                    <Box style={{ ...fadeStyle, flex: 1, minWidth: 0 }}>
                        <Text fz={16} fw={600} lh={1.3}>
                            GUC Schedule
                        </Text>

                        <Text fz={12} c="dimmed" lh={1.35}>
                            {portalLabel}
                        </Text>
                    </Box>

                    {expanded && (
                        <Tooltip
                            label={pinned ? "Unpin sidebar" : "Pin sidebar open"}
                            position="bottom"
                        >
                            <ActionIcon
                                variant="subtle"
                                color="gray"
                                size={28}
                                aria-label={
                                    pinned ? "Unpin sidebar" : "Pin sidebar open"
                                }
                                onClick={togglePinned}
                            >
                                {pinned ? (
                                    <IconLayoutSidebarLeftCollapse size={18} />
                                ) : (
                                    <IconLayoutSidebarLeftExpand size={18} />
                                )}
                            </ActionIcon>
                        </Tooltip>
                    )}
                </Flex>

                <Text
                    fz={11}
                    fw={600}
                    c="dimmed"
                    tt="uppercase"
                    lts={0.5}
                    pl={12}
                    pb={4}
                    style={fadeStyle}
                >
                    Menu
                </Text>

                <Stack gap={4}>
                    {menuItems.map((item) => {
                        const Icon = item.icon;

                        // A student's graduation plan lives under
                        // /advising-students/:id but belongs to "Graduation plans".
                        const onGraduationPlan = location.pathname.endsWith("/graduation-plan");
                        const isActive =
                            item.to === "/graduation-plans"
                                ? location.pathname === item.to || onGraduationPlan
                                : item.to != null &&
                                  !(onGraduationPlan && item.to === "/advising-students") &&
                                  (location.pathname === item.to ||
                                      location.pathname.startsWith(`${item.to}/`));

                        const sharedProps = {
                            label: item.label,
                            leftSection: <Icon size={20} />,
                            active: isActive,
                            variant: "filled" as const,
                            h: 42,
                            px: 12,
                            styles: labelStyles,
                            style: { borderRadius: 12 },
                        };

                        // A plain Link: react-router's NavLink would also mark
                        // "Advising students" current on every /advising-students/...
                        // page (aria-current), which Mantine highlights too.
                        return item.to ? (
                            <NavLink
                                key={item.label}
                                component={RouterLink}
                                to={item.to}
                                aria-current={isActive ? "page" : undefined}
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
                        styles={labelStyles}
                        style={{ borderRadius: 12 }}
                    />

                    <NavLink
                        label="Log out"
                        leftSection={<IconLogout size={20} />}
                        onClick={() => void handleLogout()}
                        variant="filled"
                        h={42}
                        px={12}
                        styles={labelStyles}
                        style={{ borderRadius: 12 }}
                    />
                </Stack>
            </Flex>
        </Box>
    );
}