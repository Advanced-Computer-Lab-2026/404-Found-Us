import { useEffect, useState, type CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router";
import {
    ActionIcon,
    Avatar,
    Box,
    Flex,
    Indicator,
    Menu,
    Button,
    Text,
    Tooltip,
} from "@mantine/core";
import {
    IconBell,
    IconChevronDown,
    IconLogout,
    IconPalette,
    IconSettings,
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
    subtitle,
    pageName = title,
}: {
    title: string;
    subtitle: string;
    /** What Back calls this page on the next one, when the title is not enough. */
    pageName?: string;
}) {
    const { key, pathname, search } = useLocation();
    useEffect(() => {
        recordVisit(pageName, pathname + search);
    }, [pageName, key, pathname, search]);

    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const [hasUnread, setHasUnread] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [themeMenuOpen, setThemeMenuOpen] = useState(false);
    const { palette, setPalette, reset } = useThemePreferences();

    useEffect(() => {
        listNotifications()
            .then((res) => setHasUnread(res.notifications.some((n) => !n.isRead)))
            .catch(() => undefined);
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
                    fz="xxl"
                    fw={700}
                    lh={1.25}
                    style={{
                        letterSpacing: "-0.015em",
                    }}
                >
                    {title}
                </Text>
                {subtitle && (
                    <Text fz="xs" c="dimmed" lh={1.45} truncate>
                        {subtitle}
                    </Text>
                )}
            </Box>

            <Menu
                shadow="md"
                width={themeMenuOpen ? 272 : 180}
                position="bottom"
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
                            size={36}
                            radius="md"
                            aria-label="Settings"
                        >
                            <IconSettings size={19} />
                        </ActionIcon>
                    </Tooltip>
                </Menu.Target>
                <Menu.Dropdown p="md">
                    {!themeMenuOpen ? (
                        <Menu.Item
                            leftSection={<IconPalette size={16} />}
                            onClick={() => setThemeMenuOpen(true)}
                            styles={{ itemLabel: { width: "100%", textAlign: "center" } }}
                        >
                            Change theme
                        </Menu.Item>
                    ) : (
                        <>
                            <Text size="sm" fw={700} mb="sm">
                                Change theme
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
                                            { "--swatch": `var(--palette-${id})` } as CSSProperties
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
                <Menu shadow="md" width={180} position="bottom-end">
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
                    <Menu.Dropdown>
                        <Menu.Item
                            leftSection={<IconUser size={15} />}
                            onClick={() => navigate("/profile")}
                        >
                            Profile
                        </Menu.Item>
                        <Menu.Item
                            leftSection={<IconBell size={15} />}
                            onClick={() => navigate("/notifications")}
                        >
                            Notifications
                        </Menu.Item>
                        <Menu.Divider />
                        <Menu.Item
                            color="red"
                            leftSection={<IconLogout size={15} />}
                            onClick={() => void logout().then(() => navigate("/login"))}
                        >
                            Log out
                        </Menu.Item>
                    </Menu.Dropdown>
                </Menu>
            )}
        </Flex>
    );
}
