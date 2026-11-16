import { useEffect, useState, type ComponentType, type CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router";
import {
    ActionIcon,
    Avatar,
    Box,
    Burger,
    Button,
    Drawer,
    Group,
    Indicator,
    Menu,
    Modal,
    ScrollArea,
    Stack,
    Text,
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
    IconChevronRight,
    IconDeviceDesktop,
    IconLayoutDashboard,
    IconList,
    IconLock,
    IconLogout,
    IconMoon,
    IconPalette,
    IconSun,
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
    type ThemeMode,
} from "../context/ThemePreferencesContext.tsx";
import { pageHeaderMeta } from "./pageHeaderMeta.ts";

interface NavItem {
    label: string;
    to: string;
    icon: ComponentType<{ size?: number }>;
}

interface NavGroup {
    label: string;
    items: NavItem[];
}

const item = (label: string, to: string, icon: NavItem["icon"]): NavItem => ({ label, to, icon });

const studentCore = [
    item("My schedule", "/schedule", IconCalendar),
    item("Academic history", "/academic-history", IconBook),
    item("Calendar sync", "/calendar-integration", IconCalendarShare),
];

const roleGroups = (role?: string): NavGroup[] => {
    if (role === "Administrator") {
        return [
            { label: "University records", items: [item("Students", "/students", IconUsers), item("Users", "/user-management", IconUserCheck), item("Academic terms", "/academicterm", IconCalendar)] },
            { label: "Academic structure", items: [item("Course catalogue", "/courses", IconBook), item("Course offerings", "/course-offerings", IconList), item("Schedules", "/schedule", IconCalendar)] },
            { label: "Oversight", items: [item("Activity history", "/advising-history", IconCertificate), item("Notifications", "/notifications", IconBell)] },
        ];
    }
    if (role === "Coordinator") {
        return [
            { label: "Today's work", items: [item("Pending work", "/pending-work", IconLayoutDashboard), item("Students", "/students", IconUsers), item("Schedules", "/schedule", IconCalendar)] },
            { label: "Advising operations", items: [item("Advisors", "/advisors", IconUserCheck), item("Assign advisors", "/advisor-assignments", IconUserPlus), item("Schedule templates", "/schedule-templates", IconTemplate), item("Slot changes", "/slot-change-review", IconArrowsLeftRight), item("Swap requests", "/swap-requests", IconArrowsLeftRight)] },
            { label: "Completion", items: [item("Graduation plans", "/graduation-plans", IconCertificate), item("Exit exams", "/exit-exam-requests", IconBook), item("Activity history", "/advising-history", IconList), item("Notifications", "/notifications", IconBell)] },
        ];
    }
    if (role === "Advisor") {
        return [
            { label: "Student work", items: [item("Advising students", "/advising-students", IconUsers), item("Schedules", "/schedule", IconCalendar), item("Slot changes", "/slot-change-review", IconArrowsLeftRight)] },
            { label: "Completion", items: [item("Graduation plans", "/graduation-plans", IconCertificate), item("Exit exams", "/exit-exam-requests", IconBook), item("Activity history", "/advising-history", IconList)] },
            { label: "Updates", items: [item("Swap requests", "/swap-requests", IconArrowsLeftRight), item("Notifications", "/notifications", IconBell)] },
        ];
    }
    if (role === "Advising Student") {
        return [
            { label: "My studies", items: studentCore },
            { label: "Advising", items: [item("My advisor", "/my-advisor", IconUserCheck), item("Transcript", "/transcript", IconCertificate), item("Slot-change requests", "/slot-change-requests", IconArrowsLeftRight)] },
            { label: "Account", items: [item("Wallet & payments", "/wallet", IconWallet), item("Notifications", "/notifications", IconBell)] },
        ];
    }
    return [
        { label: "My studies", items: studentCore },
        { label: "Schedule changes", items: [item("Request a swap", "/swap-schedule", IconArrowsLeftRight), item("Available swaps", "/available-swaps", IconList), item("My swap requests", "/my-swap-requests", IconArrowsLeftRight)] },
        { label: "Account", items: [item("Wallet & payments", "/wallet", IconWallet), item("Notifications", "/notifications", IconBell)] },
    ];
};

function initials(fullName: string): string {
    return fullName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

function isActivePath(pathname: string, destination: string): boolean {
    return pathname === destination || pathname.startsWith(`${destination}/`);
}

export function TopNavigation() {
    const location = useLocation();
    const navigate = useNavigate();
    const { user, logout } = useAuth();
    const { palette, mode, setPalette, setMode, reset } = useThemePreferences();
    const [mobileOpened, setMobileOpened] = useState(false);
    const [hasUnread, setHasUnread] = useState(false);
    const [changePasswordOpen, setChangePasswordOpen] = useState(false);
    const groups = roleGroups(user?.role);
    const currentPage = pageHeaderMeta(location.pathname, user?.role);

    useEffect(() => {
        listNotifications().then((response) => setHasUnread(response.notifications.some((entry) => !entry.isRead))).catch(() => undefined);
    }, []);

    function go(to: string) {
        navigate(to);
        setMobileOpened(false);
    }

    async function handleLogout() {
        await logout();
        navigate("/login");
    }

    async function handleChangePassword() {
        if (!user) return;
        navigate("/forgot-password", { state: { email: user.email } });
        await logout();
    }

    const nav = (
        <>
            <button type="button" className="registrar-brand" onClick={() => go("/profile")}>
                <span className="registrar-mark" aria-hidden="true">404</span>
                <span><strong>Found Us</strong><small>University system</small></span>
            </button>
            <ScrollArea className="side-nav-scroll" type="auto" scrollbarSize={6}>
                <nav className="side-nav" aria-label="Primary navigation">
                    {groups.map((group) => (
                        <section key={group.label} className="side-nav-group">
                            <Text component="h2" className="side-nav-label">{group.label}</Text>
                            {group.items.map((entry) => {
                                const Icon = entry.icon;
                                const active = isActivePath(location.pathname, entry.to);
                                return (
                                    <UnstyledButton key={entry.to} className={`side-nav-link ${active ? "is-active" : ""}`} onClick={() => go(entry.to)} aria-current={active ? "page" : undefined}>
                                        <Icon size={19} /><span>{entry.label}</span>
                                        {entry.to === "/notifications" && hasUnread && <span className="side-nav-unread" aria-label="Unread notifications" />}
                                    </UnstyledButton>
                                );
                            })}
                        </section>
                    ))}
                </nav>
            </ScrollArea>
            <div className="side-nav-footer">
                {user && (
                    <Menu position="top-start" width={268} shadow="lg" radius="md">
                        <Menu.Target>
                            <UnstyledButton className="side-account" aria-label="Open account menu">
                                <Avatar size={38} color="brand" radius="sm">{initials(user.fullName)}</Avatar>
                                <span className="side-account-copy"><strong>{user.fullName}</strong><small>{user.role}</small></span>
                                <IconChevronRight size={16} />
                            </UnstyledButton>
                        </Menu.Target>
                        <Menu.Dropdown p="sm">
                            <Menu.Label>Appearance</Menu.Label>
                            <div className="mode-control" role="radiogroup" aria-label="Color mode">
                                {([["light", IconSun, "Light"], ["dark", IconMoon, "Dark"], ["auto", IconDeviceDesktop, "Auto"]] as const).map(([value, Icon, label]) => (
                                    <button key={value} type="button" className={mode === value ? "is-active" : ""} role="radio" aria-checked={mode === value} onClick={() => setMode(value as ThemeMode)}>
                                        <Icon size={15} />{label}
                                    </button>
                                ))}
                            </div>
                            <Menu.Label mt="md">Accent</Menu.Label>
                            <div className="palette-grid" role="radiogroup" aria-label="Accent color">
                                {PALETTES.map(([id, label]) => (
                                    <button key={id} type="button" role="radio" aria-checked={palette === id} aria-label={`${label} accent`} className={`palette-swatch ${palette === id ? "is-selected" : ""}`} style={{ "--swatch": `var(--palette-${id})` } as CSSProperties} onClick={() => setPalette(id as PaletteId)}>
                                        <span /><Text size="xs">{label}</Text>
                                    </button>
                                ))}
                            </div>
                            <Menu.Divider />
                            <Menu.Item leftSection={<IconUser size={16} />} onClick={() => go("/profile")}>My profile</Menu.Item>
                            <Menu.Item leftSection={<IconPalette size={16} />} onClick={reset}>Reset appearance</Menu.Item>
                            <Menu.Item leftSection={<IconLock size={16} />} onClick={() => setChangePasswordOpen(true)}>Change password</Menu.Item>
                            <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={() => void handleLogout()}>Log out</Menu.Item>
                        </Menu.Dropdown>
                    </Menu>
                )}
            </div>
        </>
    );

    return (
        <>
            <Box component="aside" className="registrar-sidebar print-hidden" visibleFrom="md">{nav}</Box>
            <Box component="header" className="mobile-app-bar print-hidden" hiddenFrom="md">
                <Group justify="space-between" wrap="nowrap">
                    <Group gap="sm" wrap="nowrap">
                        <Burger
                            opened={mobileOpened}
                            onClick={() => setMobileOpened((opened) => !opened)}
                            aria-label={mobileOpened ? "Close navigation" : "Open navigation"}
                            color="white"
                            size="sm"
                        />
                        <div><Text className="mobile-app-title" truncate>{currentPage.title}</Text><Text className="mobile-app-section" truncate>{currentPage.section}</Text></div>
                    </Group>
                    <Indicator disabled={!hasUnread} size={8} color="yellow" offset={3}>
                        <Tooltip label="Notifications"><ActionIcon variant="subtle" color="gray.0" aria-label="Open notifications" onClick={() => go("/notifications")}><IconBell size={21} /></ActionIcon></Tooltip>
                    </Indicator>
                </Group>
            </Box>
            <Drawer opened={mobileOpened} onClose={() => setMobileOpened(false)} size="min(88vw, 340px)" withCloseButton={false} classNames={{ content: "mobile-nav-drawer", body: "mobile-nav-body" }}>{nav}</Drawer>
            <Modal opened={changePasswordOpen} onClose={() => setChangePasswordOpen(false)} title="Change password">
                <Stack gap="md">
                    <Text size="sm">
                        You’ll be signed out and taken to password reset. A 6-digit code will be
                        sent to {user?.email}.
                    </Text>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setChangePasswordOpen(false)}>Cancel</Button>
                        <Button color="brand" onClick={() => void handleChangePassword()}>Log out and continue</Button>
                    </Group>
                </Stack>
            </Modal>
        </>
    );
}
