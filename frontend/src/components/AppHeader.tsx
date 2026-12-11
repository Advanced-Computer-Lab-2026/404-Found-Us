import { useEffect, useState, type CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router";
import {
    ActionIcon,
    Avatar,
    Box,
    Button,
    Flex,
    Group,
    Indicator,
    Menu,
    Modal,
    Stack,
    Text,
} from "@mantine/core";
import {
    IconArrowLeft,
    IconBell,
    IconChevronDown,
    IconLock,
    IconLogout,
    IconPalette,
    IconUser,
} from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";
import { listNotifications } from "../api/notifications.ts";
import {
    PALETTES,
    useThemePreferences,
    type PaletteId,
} from "../context/ThemePreferencesContext.tsx";
import { initials } from "../utils/format.ts";
import { recordVisit } from "../utils/pageHistory.ts";

export function AppHeader({
    title,
    pageName = title,
    titleSize = "xxl",
}: {
    title: string;
    /** No longer shown: the page title alone names each page. Kept so existing pages still compile. */
    subtitle?: string;
    /** What Back calls this page on the next one, when the title is not enough. */
    pageName?: string;
    /** The title's font size; every page but the elective pages keeps the default. */
    titleSize?: string | number;
}) {
    const { key, pathname, search } = useLocation();
    useEffect(() => {
        recordVisit(pageName, pathname + search);
    }, [pageName, key, pathname, search]);

    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const [hasUnread, setHasUnread] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    // The menu shows the themes instead of its items.
    const [themeOpen, setThemeOpen] = useState(false);
    const [passwordOpen, setPasswordOpen] = useState(false);
    const { palette, setPalette, reset } = useThemePreferences();

    useEffect(() => {
        function loadUnread() {
            listNotifications()
                .then((res) => setHasUnread(res.notifications.some((n) => !n.isRead)))
                .catch(() => undefined);
        }
        loadUnread();
        // The Notifications page sends this after marking notifications read, so the dot updates
        window.addEventListener("notifications-changed", loadUnread);
        return () => window.removeEventListener("notifications-changed", loadUnread);
    }, []);

    useEffect(() => {
        const updateScrollState = () => setScrolled(window.scrollY > 2);
        window.addEventListener("scroll", updateScrollState, { passive: true });
        return () => window.removeEventListener("scroll", updateScrollState);
    }, []);

    return (
        <Flex
            align="center"
            gap={16}
            w="100%"
            className={`app-header ${scrolled ? "is-scrolled" : ""}`}
        >
            <Box style={{ flex: 1, minWidth: 0 }}>
                <Text
                    component="h1"
                    fz={titleSize}
                    fw={700}
                    lh={1.25}
                    style={{
                        letterSpacing: "-0.015em",
                    }}
                >
                    {title}
                </Text>
            </Box>

            <Indicator disabled={!hasUnread} size={8} offset={4} color="brand">
                <ActionIcon
                    variant="subtle"
                    color="gray"
                    size={36}
                    radius="md"
                    aria-label="Open notifications"
                    onClick={() => navigate("/notifications")}
                >
                    <IconBell size={20} />
                </ActionIcon>
            </Indicator>

            {user && (
                <Menu
                    shadow="md"
                    width={themeOpen ? 272 : 190}
                    position="bottom-end"
                    onClose={() => setThemeOpen(false)}
                >
                    <Menu.Target>
                        <Flex
                            align="center"
                            gap={8}
                            pl={8}
                            style={{ cursor: "pointer" }}
                            tabIndex={0}
                            role="button"
                            aria-label="Open user menu"
                        >
                            <Avatar radius="xl" color="brand" size={36}>
                                {initials(user.fullName)}
                            </Avatar>
                            <Box>
                                <Text fz="xs" fw={500} lh={1.3}>
                                    {user.fullName}
                                </Text>
                                <Text fz="xs" c="dimmed" lh={1.35}>
                                    {user.role}
                                </Text>
                            </Box>
                            <IconChevronDown size={15} />
                        </Flex>
                    </Menu.Target>
                    <Menu.Dropdown p={themeOpen ? "md" : undefined}>
                        {themeOpen ? (
                            <>
                                <Group gap={6} mb="sm">
                                    <ActionIcon
                                        variant="subtle"
                                        color="gray"
                                        aria-label="Back to the menu"
                                        onClick={() => setThemeOpen(false)}
                                    >
                                        <IconArrowLeft size={16} />
                                    </ActionIcon>
                                    <Text size="sm" fw={700}>
                                        Change theme
                                    </Text>
                                </Group>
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
                        ) : (
                            <>
                                <Menu.Item
                                    leftSection={<IconUser size={15} />}
                                    onClick={() => navigate("/profile")}
                                >
                                    Profile
                                </Menu.Item>
                                <Menu.Item
                                    leftSection={<IconPalette size={15} />}
                                    closeMenuOnClick={false}
                                    onClick={() => setThemeOpen(true)}
                                >
                                    Change theme
                                </Menu.Item>
                                <Menu.Item
                                    leftSection={<IconLock size={15} />}
                                    onClick={() => setPasswordOpen(true)}
                                >
                                    Change password
                                </Menu.Item>
                                <Menu.Item
                                    color="red"
                                    leftSection={<IconLogout size={15} />}
                                    onClick={() => void logout().then(() => navigate("/login"))}
                                >
                                    Log out
                                </Menu.Item>
                            </>
                        )}
                    </Menu.Dropdown>
                </Menu>
            )}

            {user && (
                <Modal
                    opened={passwordOpen}
                    onClose={() => setPasswordOpen(false)}
                    title="Change password"
                >
                    <Stack gap="md">
                        <Text size="sm">
                            You’ll be signed out and taken to password reset. A 6-digit code will be
                            sent to {user.email}.
                        </Text>
                        <Group justify="flex-end">
                            <Button variant="default" onClick={() => setPasswordOpen(false)}>
                                Cancel
                            </Button>
                            {/* The reset page signs the user out once it is open. Signing out
                                first would send them to the login page while the reset page is
                                still downloading. */}
                            <Button
                                onClick={() =>
                                    navigate("/forgot-password", {
                                        state: { email: user.email, signOut: true },
                                    })
                                }
                            >
                                Log out and continue
                            </Button>
                        </Group>
                    </Stack>
                </Modal>
            )}
        </Flex>
    );
}
