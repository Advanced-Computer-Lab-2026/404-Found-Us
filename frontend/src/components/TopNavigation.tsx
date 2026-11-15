import { useEffect, useState, type ComponentType, type CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router";
import {
    ActionIcon,
    Avatar,
    Box,
    Burger,
    Button,
    Collapse,
    Divider,
    Flex,
    Group,
    Indicator,
    Menu,
    SimpleGrid,
    Text,
    ThemeIcon,
    Tooltip,
    UnstyledButton,
} from "@mantine/core";
import {
    IconArrowsLeftRight,
    IconBell,
    IconBook,
    IconCalendar,
    IconCalendarShare,
    IconCertificate,
    IconChevronDown,
    IconDots,
    IconLayoutDashboard,
    IconList,
    IconLogout,
    IconPalette,
    IconSettings,
    IconTemplate,
    IconUser,
    IconUserCheck,
    IconUserPlus,
    IconUsers,
    IconWallet,
} from "@tabler/icons-react";
import { listNotifications } from "../api/notifications.ts";
import { useAuth } from "../context/AuthContext.tsx";
import {
    PALETTES,
    useThemePreferences,
    type PaletteId,
} from "../context/ThemePreferencesContext.tsx";
import { pageHeaderMeta } from "./pageHeaderMeta.ts";

interface NavItem {
    label: string;
    to: string;
    icon: ComponentType<{ size?: number }>;
}

const COMMON_STUDENT_ITEMS: NavItem[] = [
    { label: "My schedule", to: "/schedule", icon: IconCalendar },
    { label: "Google Calendar", to: "/calendar-integration", icon: IconCalendarShare },
    { label: "Whole-schedule swap", to: "/swap-schedule", icon: IconArrowsLeftRight },
    { label: "Wallet & payments", to: "/wallet", icon: IconWallet },
    { label: "Notifications", to: "/notifications", icon: IconBell },
    { label: "Academic History", to: "/academic-history", icon: IconBook },
];

const NORMAL_STUDENT_ITEMS: NavItem[] = [
    ...COMMON_STUDENT_ITEMS,
    { label: "Available swaps", to: "/available-swaps", icon: IconArrowsLeftRight },
    { label: "My swap requests", to: "/my-swap-requests", icon: IconArrowsLeftRight },
];

const ADVISING_STUDENT_ITEMS: NavItem[] = [
    ...COMMON_STUDENT_ITEMS,
    { label: "Transcript", to: "/transcript", icon: IconCertificate },
    { label: "My advisor", to: "/my-advisor", icon: IconUserCheck },
    { label: "Slot-change requests", to: "/slot-change-requests", icon: IconArrowsLeftRight },
];

const ADMIN_ITEMS: NavItem[] = [
    { label: "Term Management", to: "/academicterm", icon: IconCalendar },
    { label: "Course Catalogue", to: "/courses", icon: IconBook },
    { label: "Student Directory", to: "/students", icon: IconList },
    { label: "User Management", to: "/user-management", icon: IconUsers },
    { label: "Course Offerings", to: "/course-offerings", icon: IconBook },
    { label: "Schedules", to: "/schedule", icon: IconCalendar },
    { label: "Notifications", to: "/notifications", icon: IconBell },
];

const ADVISOR_ITEMS: NavItem[] = [
    { label: "Advising students", to: "/advising-students", icon: IconUsers },
    { label: "Graduation plans", to: "/graduation-plans", icon: IconList },
    { label: "Exit-exam requests", to: "/exit-exam-requests", icon: IconCertificate },
    { label: "Swap requests", to: "/swap-requests", icon: IconArrowsLeftRight },
    { label: "Slot-change requests", to: "/slot-change-review", icon: IconArrowsLeftRight },
    { label: "Schedules", to: "/schedule", icon: IconCalendar },
    { label: "Notifications", to: "/notifications", icon: IconBell },
    { label: "Advising History", to: "/advising-history", icon: IconBook },
];

const COORDINATOR_ITEMS: NavItem[] = [
    { label: "Advisors", to: "/advisors", icon: IconUsers },
    { label: "Assign advisors", to: "/advisor-assignments", icon: IconUserPlus },
    { label: "Student Directory", to: "/students", icon: IconList },
    { label: "Graduation plan reviews", to: "/graduation-plans", icon: IconCertificate },
    { label: "Exit-exam requests", to: "/exit-exam-requests", icon: IconList },
    { label: "Schedules", to: "/schedule", icon: IconCalendar },
    { label: "Swap requests", to: "/swap-requests", icon: IconArrowsLeftRight },
    { label: "Slot-change requests", to: "/slot-change-review", icon: IconArrowsLeftRight },
    { label: "Schedule templates", to: "/schedule-templates", icon: IconTemplate },
    { label: "Pending work", to: "/pending-work", icon: IconLayoutDashboard },
    { label: "Notifications", to: "/notifications", icon: IconBell },
    { label: "Advising History", to: "/advising-history", icon: IconBook },
];

const PRIMARY_ITEM_COUNT = 6;

function initials(fullName: string): string {
    return fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join("");
}

function isActivePath(pathname: string, destination: string): boolean {
    return pathname === destination || pathname.startsWith(`${destination}/`);
}

function roleItems(role: string | undefined): NavItem[] {
    if (role === "Advisor") return ADVISOR_ITEMS;
    if (role === "Coordinator") return COORDINATOR_ITEMS;
    if (role === "Administrator") return ADMIN_ITEMS;
    if (role === "Advising Student") return ADVISING_STUDENT_ITEMS;
    if (role === "Normal Student") return NORMAL_STUDENT_ITEMS;
    return COMMON_STUDENT_ITEMS;
}

export function TopNavigation() {
    const location = useLocation();
    const navigate = useNavigate();
    const { user, logout } = useAuth();
    const { palette, setPalette, reset } = useThemePreferences();
    const [mobileOpened, setMobileOpened] = useState(false);
    const [themeMenuOpen, setThemeMenuOpen] = useState(false);
    const [hasUnread, setHasUnread] = useState(false);

    const items = roleItems(user?.role);
    const pageHeader = pageHeaderMeta(location.pathname, user?.role);
    const PageIcon = pageHeader.icon;
    const primaryItems = items.slice(0, PRIMARY_ITEM_COUNT);
    const overflowItems = items.slice(PRIMARY_ITEM_COUNT);

    useEffect(() => {
        listNotifications()
            .then((response) => setHasUnread(response.notifications.some((item) => !item.isRead)))
            .catch(() => undefined);
    }, []);

    function go(to: string) {
        navigate(to);
        setMobileOpened(false);
    }

    async function handleLogout() {
        await logout();
        navigate("/login");
    }

    const navButton = (item: NavItem, compact = false) => {
        const Icon = item.icon;
        const active = isActivePath(location.pathname, item.to);
        return (
            <UnstyledButton
                key={item.to}
                className={`top-nav-link ${active ? "is-active" : ""} ${compact ? "is-compact" : ""}`}
                onClick={() => go(item.to)}
                aria-current={active ? "page" : undefined}
            >
                <Icon size={compact ? 20 : 21} />
                <span>{item.label}</span>
            </UnstyledButton>
        );
    };

    return (
        <Box component="header" className="top-navigation print-hidden">
            <Box className="top-nav-inner">
                <Flex
                    className="top-nav-main"
                    align="center"
                    gap={{ base: 10, lg: 18 }}
                    wrap="nowrap"
                >
                    <Group className="top-nav-page-header" gap={14} wrap="nowrap">
                        <ThemeIcon size={54} radius={14} color="brand" variant="light">
                            <PageIcon size={27} />
                        </ThemeIcon>
                        <Box className="top-nav-page-copy">
                            <Text className="top-nav-page-section">{pageHeader.section}</Text>
                            <Text className="top-nav-page-title" truncate>
                                {pageHeader.title}
                            </Text>
                            <Text className="top-nav-page-subtitle" visibleFrom="sm" truncate>
                                {pageHeader.subtitle}
                            </Text>
                        </Box>
                    </Group>

                    <Box style={{ flex: 1 }} />

                    <Group gap={4} wrap="nowrap">
                        <Menu
                            shadow="lg"
                            width={themeMenuOpen ? 272 : 190}
                            position="bottom-end"
                            closeOnItemClick={false}
                            onChange={(opened) => {
                                if (!opened) setThemeMenuOpen(false);
                            }}
                        >
                            <Menu.Target>
                                <Tooltip label="Settings">
                                    <ActionIcon
                                        variant="subtle"
                                        color="gray"
                                        size={44}
                                        radius="xl"
                                        aria-label="Settings"
                                    >
                                        <IconSettings size={22} />
                                    </ActionIcon>
                                </Tooltip>
                            </Menu.Target>
                            <Menu.Dropdown p="md">
                                {!themeMenuOpen ? (
                                    <Menu.Item
                                        leftSection={<IconPalette size={16} />}
                                        onClick={() => setThemeMenuOpen(true)}
                                    >
                                        Change theme
                                    </Menu.Item>
                                ) : (
                                    <>
                                        <Text size="sm" fw={700} mb="sm">
                                            Choose a color theme
                                        </Text>
                                        <div
                                            className="palette-grid"
                                            role="radiogroup"
                                            aria-label="Color theme"
                                        >
                                            {PALETTES.map(([id, label]) => (
                                                <button
                                                    key={id}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={palette === id}
                                                    aria-label={`${label} theme`}
                                                    className={`palette-swatch ${palette === id ? "is-selected" : ""}`}
                                                    style={
                                                        {
                                                            "--swatch": `var(--palette-${id})`,
                                                        } as CSSProperties
                                                    }
                                                    onClick={() => setPalette(id as PaletteId)}
                                                >
                                                    <span />
                                                    <Text size="xs">{label}</Text>
                                                </button>
                                            ))}
                                        </div>
                                        <Button
                                            variant="subtle"
                                            size="compact-sm"
                                            mt="sm"
                                            px={0}
                                            onClick={reset}
                                        >
                                            Reset to default
                                        </Button>
                                    </>
                                )}
                            </Menu.Dropdown>
                        </Menu>

                        <Indicator disabled={!hasUnread} size={8} offset={4} color="brand">
                            <Tooltip label="Notifications">
                                <ActionIcon
                                    variant="subtle"
                                    color="gray"
                                    size={44}
                                    radius="xl"
                                    aria-label="Open notifications"
                                    onClick={() => go("/notifications")}
                                >
                                    <IconBell size={23} />
                                </ActionIcon>
                            </Tooltip>
                        </Indicator>

                        {user && (
                            <Menu shadow="lg" width={220} position="bottom-end" radius="lg">
                                <Menu.Target>
                                    <UnstyledButton
                                        className="top-nav-account"
                                        aria-label="Open user menu"
                                    >
                                        <Avatar radius="xl" color="brand" size={44}>
                                            {initials(user.fullName)}
                                        </Avatar>
                                        <Box visibleFrom="md" className="top-nav-account-copy">
                                            <Text fz={15} fw={650} lh={1.25} truncate>
                                                {user.fullName}
                                            </Text>
                                            <Text fz={13} c="dimmed" lh={1.3}>
                                                {user.role}
                                            </Text>
                                        </Box>
                                        <IconChevronDown
                                            className="top-nav-account-chevron"
                                            size={15}
                                        />
                                    </UnstyledButton>
                                </Menu.Target>
                                <Menu.Dropdown p={8}>
                                    <Box px="sm" py={6} hiddenFrom="md">
                                        <Text fz={13} fw={650}>
                                            {user.fullName}
                                        </Text>
                                        <Text fz={11} c="dimmed">
                                            {user.role}
                                        </Text>
                                    </Box>
                                    <Divider my={6} hiddenFrom="md" />
                                    <Menu.Item
                                        leftSection={<IconUser size={16} />}
                                        onClick={() => go("/profile")}
                                    >
                                        My profile
                                    </Menu.Item>
                                    <Menu.Item
                                        leftSection={<IconBell size={16} />}
                                        onClick={() => go("/notifications")}
                                    >
                                        Notifications
                                    </Menu.Item>
                                    <Menu.Divider />
                                    <Menu.Item
                                        color="red"
                                        leftSection={<IconLogout size={16} />}
                                        onClick={() => void handleLogout()}
                                    >
                                        Log out
                                    </Menu.Item>
                                </Menu.Dropdown>
                            </Menu>
                        )}

                        <Burger
                            hiddenFrom="xl"
                            opened={mobileOpened}
                            onClick={() => setMobileOpened((current) => !current)}
                            size="md"
                            color="var(--mantine-color-gray-7)"
                            aria-label={mobileOpened ? "Close navigation" : "Open navigation"}
                        />
                    </Group>
                </Flex>

                <Group gap={6} wrap="nowrap" visibleFrom="xl" className="top-nav-desktop">
                    {primaryItems.map((item) => navButton(item))}
                    {overflowItems.length > 0 && (
                        <Menu position="bottom-start" width={250} shadow="lg" radius="lg">
                            <Menu.Target>
                                <UnstyledButton
                                    className={`top-nav-link ${overflowItems.some((item) => isActivePath(location.pathname, item.to)) ? "is-active" : ""}`}
                                >
                                    <IconDots size={21} />
                                    <span>More</span>
                                </UnstyledButton>
                            </Menu.Target>
                            <Menu.Dropdown p={8}>
                                {overflowItems.map((item) => {
                                    const Icon = item.icon;
                                    return (
                                        <Menu.Item
                                            key={item.to}
                                            leftSection={<Icon size={20} />}
                                            onClick={() => go(item.to)}
                                            className={
                                                isActivePath(location.pathname, item.to)
                                                    ? "top-nav-menu-active"
                                                    : undefined
                                            }
                                        >
                                            {item.label}
                                        </Menu.Item>
                                    );
                                })}
                            </Menu.Dropdown>
                        </Menu>
                    )}
                </Group>

                <Collapse expanded={mobileOpened} hiddenFrom="xl">
                    <Divider my="md" />
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={6}>
                        {items.map((item) => navButton(item, true))}
                    </SimpleGrid>
                </Collapse>
            </Box>
        </Box>
    );
}
