import { Fragment, useRef, useState, type ComponentType } from "react";
import { useLocation, useNavigate } from "react-router";
import { ActionIcon, Box, Flex, NavLink, Stack, Text, ThemeIcon, Tooltip } from "@mantine/core";
import {
    IconSchool,
    IconCalendar,
    IconChevronDown,
    IconFolder,
    IconForms,
    IconInbox,
    IconLayoutDashboard,
    IconBook,
    IconArrowsLeftRight,
    IconCertificate,
    IconWallet,
    IconUser,
    IconLogout,
    IconUsers,
    IconUserPlus,
    IconList,
    IconTemplate,
    IconHistory,
    IconLayoutSidebarLeftCollapse,
    IconLayoutSidebarLeftExpand,
    IconUserCog,
    IconCalendarTime,
    IconAddressBook,
    IconBooks,
    IconChartBar,
    IconClockPlus,
    IconReceipt,
    IconBuildingBank,
    IconChartBar,
    IconBriefcase,
    IconGift,
} from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";

interface NavItem {
    label: string;
    to?: string;
    icon: ComponentType<{ size?: number }>;
    description?: string;
}

interface NavGroup {
    label: string;
    icon: ComponentType<{ size?: number }>;
    items: NavItem[];
}

type NavEntry = NavItem | NavGroup;

const FORMS_MENU_ITEM: NavItem = { label: "Forms", to: "/forms", icon: IconForms };

const STUDENT_MENU_ITEMS: NavItem[] = [
    { label: "My schedule", to: "/schedule", icon: IconCalendar },
    //{ label: "Requests", icon: IconArrowsLeftRight },
    //{ label: "Academic history", icon: IconCertificate },
];

const NORMAL_STUDENT_MENU_ITEMS: NavItem[] = [
    { label: "My schedule", to: "/schedule", icon: IconCalendar },
    { label: "Schedule swaps", to: "/swap-schedule", icon: IconArrowsLeftRight },
    // Req 129: internship postings open to the student's major and semester
    { label: "Internal internships", to: "/my-internships", icon: IconBriefcase },
    // Extra feature: Sponsor Rewards
    { label: "Rewards", to: "/rewards", icon: IconGift },
];

const ADVISING_STUDENT_MENU_ITEMS: NavItem[] = [
    ...STUDENT_MENU_ITEMS,
    // Req 54-56: only Advising Students have an academic record (courses and transcript)
    { label: "Academic history", to: "/academic-history", icon: IconBook },
    { label: "Wallet & payments", to: "/wallet", icon: IconWallet },

    // Req 114: the graduation plan the Coordinator accepted
    { label: "Graduation plan", to: "/my-graduation-plan", icon: IconCertificate },
    // Req 115: exit-exam requests submitted for the student and their status
    { label: "Exit-exam requests", to: "/my-exit-exam-requests", icon: IconList },
    // Req 129: internship postings open to the student's major and semester
    { label: "Internal internships", to: "/my-internships", icon: IconBriefcase },
    // Extra feature: Sponsor Rewards
    { label: "Rewards", to: "/rewards", icon: IconGift },
];

const ELECTIVES_ITEM: NavItem = { label: "Electives", to: "/electives", icon: IconBooks };

// Grouped like the Coordinator's menu: Home first, then each area of work. Every item
// and group has its own icon, so a page can be found by its icon alone.
const ADMIN_MENU_ITEMS: NavEntry[] = [
    {
    label: "Analytics",
    icon: IconChartBar,
    items: [
        { label: "Ask Your Analytics", to: "/analytics", icon: IconChartBar },
        { label: "Question log", to: "/analytics/question-log", icon: IconHistory },
    ],
},
    {
        label: "Users & students",
        icon: IconUsers,
        items: [
            { label: "User management", to: "/user-management", icon: IconUserCog },
            { label: "Student directory", to: "/students", icon: IconAddressBook },
        ],
    },
    {
        label: "Academic setup",
        // Not the graduation cap: that is the app's logo.
        icon: IconBuildingBank,
        items: [
            { label: "Term management", to: "/academicterm", icon: IconCalendarTime },
            { label: "Course catalogue", to: "/courses", icon: IconBook },
            { label: "Course offerings", to: "/course-offerings", icon: IconBooks },
        ],
    },
    {
        label: "Requests & records",
        icon: IconFolder,
        items: [
            { label: "Extra-hours requests", to: "/extra-hours-requests", icon: IconClockPlus },
            { label: "Financial records", to: "/financial-records", icon: IconReceipt },
            { label: "Schedule history", to: "/schedule-history", icon: IconHistory },
            // Req 129-130: view-only for Administrators
            { label: "Internship postings", to: "/internships", icon: IconBriefcase },
        ],
    },
    // Extra feature: Sponsor Rewards (submissions, tasks, vouchers, sponsors)
    { label: "Sponsor rewards", to: "/rewards-admin", icon: IconGift },
    FORMS_MENU_ITEM,
];

const ADVISOR_MENU_ITEMS: NavItem[] = [
    {
    label: "Ask Your Analytics",
    to: "/analytics",
    icon: IconChartBar,
},
    {
        label: "Advising students",
        to: "/advising-students",
        icon: IconUsers,
    },
    // Req 103-107: straight to the advisor's students and their graduation plans
    { label: "Graduation plans", to: "/graduation-plans", icon: IconCertificate },
    // Req 108-109: the advisor's exit-exam requests and their decisions
    { label: "Exit-exam requests", to: "/exit-exam-requests", icon: IconList },
    //{ label: "Advising requests", icon: IconArrowsLeftRight },
    { label: "Slot-change requests", to: "/slot-change-review", icon: IconArrowsLeftRight },
    //{ label: "Academic records", icon: IconCertificate },
    { label: "Advising history", to: "/advising-history", icon: IconBook },
    // The internal internships this advisor supervises, and who signed up
    { label: "Internships", to: "/internships", icon: IconBriefcase },
    FORMS_MENU_ITEM,
];

// Instructors supervise internal internships too: the postings they supervise.
const INSTRUCTOR_MENU_ITEMS: NavItem[] = [
    { label: "Internships", to: "/internships", icon: IconBriefcase },
];

const COORDINATOR_MENU_ITEMS: NavEntry[] = [
    {
        label: "Pending Work",
        to: "/pending-work",
        icon: IconLayoutDashboard,
    },
    {
    label: "Ask Your Analytics",
    to: "/analytics",
    icon: IconChartBar,
},
    {
        label: "Requests & approvals",
        icon: IconInbox,
        items: [
            { label: "Graduation plans", to: "/graduation-plans/submitted", icon: IconCertificate },
            { label: "Exit-exam requests", to: "/exit-exam-requests", icon: IconList },
            { label: "Swap requests", to: "/swap-requests", icon: IconArrowsLeftRight },
            { label: "Slot-change requests", to: "/slot-change-review", icon: IconArrowsLeftRight },
            { label: "Extra-hours requests", to: "/extra-hours-requests", icon: IconWallet },
            { label: "Removal requests", to: "/removal-requests", icon: IconArrowsLeftRight },
        ],
    },
    {
        label: "Students & advisors",
        icon: IconUsers,
        items: [
            { label: "Advisors", to: "/advisors", icon: IconUsers },
            { label: "Assign advisors", to: "/advisor-assignments", icon: IconUserPlus },
            { label: "Student directory", to: "/students", icon: IconList },
            // Req 129: internal internship postings
            { label: "Internship postings", to: "/internships", icon: IconBriefcase },
            // Req 140-141: 9th- and 10th-semester students' elective selection
            { label: "Elective selection", to: "/elective-selection", icon: IconBooks },
            // Req 142: seats, targets and demand per elective
            { label: "Elective enrollment", to: "/elective-enrollment", icon: IconChartBar },
        ],
    },
    {
        label: "Scheduling",
        icon: IconCalendar,
        items: [
            { label: "Schedules", to: "/schedule", icon: IconCalendar },
            { label: "Schedule templates", to: "/schedule-templates", icon: IconTemplate },
        ],
    },
    {
        label: "Records",
        icon: IconFolder,
        items: [
            { label: "Advising history", to: "/advising-history", icon: IconBook },
            { label: "Schedule history", to: "/schedule-history", icon: IconHistory },
            { label: "Financial records", to: "/financial-records", icon: IconWallet },
        ],
    },
    FORMS_MENU_ITEM,
];

/*
 * Collapsed = a slim icon rail (RAIL_WIDTH) that is all the page layout
 * reserves space for. Hovering the rail expands the full menu on top of the
 * page (overlay, nothing shifts). The pin button keeps it open and pushes
 * the content like a normal sidebar.
 */
const RAIL_WIDTH = 72;
const FULL_WIDTH = 270;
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
    // Unpinning happens with the mouse over the menu: it closes anyway, and
    // hovering opens it again only once the mouse has left.
    const ignoreHover = useRef(false);
    const [openSections, setOpenSections] = useState<Record<string, boolean>>({});

    const expanded = pinned || hovered;

    const roleItems: NavEntry[] =
        user?.role === "Advisor"
            ? ADVISOR_MENU_ITEMS
            : user?.role === "Instructor"
              ? INSTRUCTOR_MENU_ITEMS
              : user?.role === "Coordinator"
                ? COORDINATOR_MENU_ITEMS
                : user?.role === "Administrator"
                  ? ADMIN_MENU_ITEMS
                  : user?.role === "Advising Student"
                    ? ADVISING_STUDENT_MENU_ITEMS
                    : user?.role === "Normal Student"
                      ? NORMAL_STUDENT_MENU_ITEMS
                      : STUDENT_MENU_ITEMS;
    // Req 129-135: electives are chosen in the 9th and 10th semesters only.
    const choosesElectives =
        (user?.role === "Normal Student" || user?.role === "Advising Student") &&
        (user.currentSemester === 9 || user.currentSemester === 10);
    const menuItems: NavEntry[] = choosesElectives ? [...roleItems, ELECTIVES_ITEM] : roleItems;

    const portalLabel =
        user?.role === "Advisor"
            ? "Advisor portal"
            : user?.role === "Instructor"
              ? "Instructor portal"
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
        const next = !pinned;
        setPinned(next);
        savePinned(next);
        if (!next) {
            ignoreHover.current = hovered;
            setHovered(false);
        }
    }

    function handleMouseEnter() {
        if (!ignoreHover.current) setHovered(true);
    }

    function handleMouseLeave() {
        ignoreHover.current = false;
        setHovered(false);
    }

    const labelStyles = { label: { whiteSpace: "nowrap" as const } };

    const fadeStyle = {
        opacity: expanded ? 1 : 0,
        transition: "opacity 150ms ease",
        whiteSpace: "nowrap" as const,
    };

    const isItemActive = (item: NavItem) => {
        const destination = item.to;
        if (destination === "/analytics") return location.pathname === destination;
        const onGraduationPlan = location.pathname.endsWith("/graduation-plan");
        return destination === "/graduation-plans"
            ? location.pathname === destination || onGraduationPlan
            : destination != null &&
                  !(onGraduationPlan && destination === "/advising-students") &&
                  (location.pathname === destination ||
                      location.pathname.startsWith(`${destination}/`));
    };

    const renderNavItem = (item: NavItem, nested = false) => {
        const Icon = item.icon;
        const destination = item.to;
        const sharedProps = {
            label: item.label,
            description: expanded ? item.description : undefined,
            leftSection: <Icon size={20} />,
            active: isItemActive(item),
            variant: "filled" as const,
            h: item.description && expanded ? 54 : 42,
            px: nested && expanded ? 22 : 12,
            styles: labelStyles,
            style: { borderRadius: 12 },
        };

        return destination ? (
            <NavLink
                key={item.label}
                component="button"
                type="button"
                onClick={() => navigate(destination)}
                {...sharedProps}
            />
        ) : (
            <NavLink key={item.label} disabled {...sharedProps} />
        );
    };

    return (
        <Box
            className="print-hidden"
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            style={{
                position: "sticky",
                top: 24,
                height: "calc(100dvh - 48px)",
                alignSelf: "flex-start",
                zIndex: "var(--mantine-z-index-app, 100)",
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
                    overflowX: "hidden",
                    overflowY: "auto",
                    borderRadius: 16,
                    transition: "width 200ms ease, box-shadow 200ms ease",
                    boxShadow: expanded && !pinned ? "0 12px 32px rgba(15, 23, 42, 0.18)" : "none",
                }}
            >
                <Flex
                    align="center"
                    gap={12}
                    pb={user?.role === "Coordinator" ? 16 : 20}
                    mb={user?.role === "Coordinator" ? 16 : 0}
                    pl={expanded ? 8 : 0}
                    wrap="nowrap"
                    style={
                        user?.role === "Coordinator"
                            ? { borderBottom: "1px solid var(--mantine-color-gray-2)" }
                            : undefined
                    }
                >
                    <ThemeIcon size={40} radius="md" color="brand" style={{ flexShrink: 0 }}>
                        <IconSchool size={20} />
                    </ThemeIcon>

                    <Box style={{ ...fadeStyle, flex: 1, minWidth: 0 }}>
                        <Text fz="md" fw={600} lh={1.3}>
                            GUC Schedule
                        </Text>

                        <Text fz="xs" c="dimmed" lh={1.35}>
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
                                aria-label={pinned ? "Unpin sidebar" : "Pin sidebar open"}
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

                {user?.role !== "Coordinator" && (
                    <Text
                        fz="xxs"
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
                )}

                <Stack gap={4}>
                    {menuItems.map((entry) => {
                        if (!("items" in entry)) {
                            return renderNavItem(entry);
                        }
                        const hasActiveChild = entry.items.some(isItemActive);
                        const opened = openSections[entry.label] ?? hasActiveChild;
                        const Icon = entry.icon;
                        return (
                            <Fragment key={entry.label}>
                                <NavLink
                                    component="button"
                                    type="button"
                                    label={entry.label}
                                    leftSection={<Icon size={20} />}
                                    rightSection={
                                        expanded ? (
                                            <IconChevronDown
                                                size={16}
                                                style={{
                                                    transform: opened
                                                        ? "rotate(180deg)"
                                                        : undefined,
                                                    transition: "transform 150ms ease",
                                                }}
                                            />
                                        ) : undefined
                                    }
                                    active={false}
                                    aria-expanded={opened}
                                    variant="filled"
                                    h={46}
                                    px={12}
                                    styles={labelStyles}
                                    style={{ borderRadius: 12 }}
                                    onClick={() =>
                                        setOpenSections((current) => ({
                                            ...current,
                                            [entry.label]: !opened,
                                        }))
                                    }
                                />
                                {opened && expanded && (
                                    <Stack gap={2} ml={8}>
                                        {entry.items.map((item) => renderNavItem(item, true))}
                                    </Stack>
                                )}
                            </Fragment>
                        );
                    })}
                </Stack>

                <Box style={{ flex: 1 }} />

                <Stack
                    gap={4}
                    pt={user?.role === "Coordinator" ? 12 : 0}
                    style={
                        user?.role === "Coordinator"
                            ? { borderTop: "1px solid var(--mantine-color-gray-2)" }
                            : undefined
                    }
                >
                    <NavLink
                        component="button"
                        type="button"
                        onClick={() => navigate("/profile")}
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
