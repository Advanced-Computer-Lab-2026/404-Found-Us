import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Alert, Box, Button, Chip, Flex, Group, Pagination, Stack, Text } from "@mantine/core";
import {
    IconCalendar,
    IconArrowsLeftRight,
    IconWallet,
    IconBell,
    IconCheck,
} from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import {
    listNotifications,
    markNotificationRead,
    type Notification,
    type NotificationType,
} from "../api/notifications.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatRelative } from "../utils/format.ts";
import { LoadingState } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { notificationPath } from "../utils/notificationPath.ts";

const TYPE_ICON: Record<NotificationType, typeof IconCalendar> = {
    SCHEDULE: IconCalendar,
    REQUEST: IconArrowsLeftRight,
    PAYMENT: IconWallet,
    SYSTEM: IconBell,
};

const TYPE_FILTERS: { value: NotificationType; label: string }[] = [
    { value: "SCHEDULE", label: "Schedule" },
    { value: "REQUEST", label: "Requests" },
    { value: "PAYMENT", label: "Payments" },
];

const PAGE_SIZE = 10;

function groupLabel(iso: string): "Today" | "Earlier" {
    return new Date(iso).toDateString() === new Date().toDateString() ? "Today" : "Earlier";
}

export function NotificationsPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const [notifications, setNotifications] = useState<Notification[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [filter, setFilter] = useState<"ALL" | "UNREAD" | NotificationType>("ALL");
    const [page, setPage] = useState(1);
    const [saving, setSaving] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);

    function changeFilter(next: typeof filter) {
        setFilter(next);
        setPage(1);
    }

    function refresh() {
        setError(null);
        return listNotifications()
            .then((res) => setNotifications(res.notifications))
            .catch((err) =>
                setError(errorMessage(err)),
            );
    }

    useEffect(() => {
        void refresh();
    }, []);

    if (error) {
        return (
            <Stack>
                <AppHeader
                    title="Notifications"
                    subtitle="Updates about your schedule, requests and payments"
                />
                <Alert color="red">
                    {error}
                    <Button variant="subtle" onClick={() => void refresh()}>
                        Try again
                    </Button>
                </Alert>
            </Stack>
        );
    }
    if (!notifications) {
        return (
            <Stack gap={24} style={{ flex: 1 }}>
                <AppHeader
                    title="Notifications"
                    subtitle="Updates about your schedule, requests and payments"
                />
                <Box
                    className="coordinator-surface"
                    bg="white"
                    p={24}
                    style={{ borderRadius: 16, flex: 1, display: "flex", flexDirection: "column" }}
                >
                    <LoadingState variant="list" />
                </Box>
            </Stack>
        );
    }

    const unreadCount = notifications.filter((n) => !n.isRead).length;

    const filtered = notifications.filter((n) => {
        if (filter === "ALL") return true;
        if (filter === "UNREAD") return !n.isRead;
        return n.type === filter;
    });
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const pageStart = (currentPage - 1) * PAGE_SIZE;
    const visible = filtered.slice(pageStart, pageStart + PAGE_SIZE);
    const groups = {
        Today: visible.filter((n) => groupLabel(n.createdAt) === "Today"),
        Earlier: visible.filter((n) => groupLabel(n.createdAt) === "Earlier"),
    };

    async function handleMarkRead(id: string) {
        if (saving) return;
        setSaving(true);
        setActionError(null);
        try {
            await markNotificationRead(id);
            setNotifications(
                (items) =>
                    items?.map((item) => (item.id === id ? { ...item, isRead: true } : item)) ??
                    null,
            );
        } catch (err) {
            setActionError(
                err instanceof Error
                    ? err.message
                    : "Could not mark this notification as read. Try again.",
            );
        } finally {
            setSaving(false);
        }
    }

    // Opens what the notification is about, marking it read on the way.
    async function handleOpen(n: Notification) {
        const path = notificationPath(n.link, user?.role);
        if (!n.isRead) await handleMarkRead(n.id);
        if (path) navigate(path);
    }

    async function handleMarkAllRead() {
        setSaving(true);
        setActionError(null);
        const unread = notifications!.filter((n) => !n.isRead);
        const results = await Promise.allSettled(unread.map((n) => markNotificationRead(n.id)));
        const completed = new Set(
            unread.filter((_, index) => results[index].status === "fulfilled").map((n) => n.id),
        );
        setNotifications(
            (items) =>
                items?.map((item) => (completed.has(item.id) ? { ...item, isRead: true } : item)) ??
                null,
        );
        if (results.some((result) => result.status === "rejected"))
            setActionError("Some notifications could not be marked as read. Please try again.");
        setSaving(false);
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Notifications"
                subtitle="Updates about your schedule, requests and payments"
            />

            <Box
                className="coordinator-surface"
                bg="white"
                p={24}
                style={{ borderRadius: 16, flex: 1, display: "flex", flexDirection: "column" }}
            >
                <Stack gap={12} style={{ flex: 1 }}>
                    {actionError && (
                        <Alert color="red" withCloseButton onClose={() => setActionError(null)}>
                            {actionError}
                        </Alert>
                    )}
                    <Flex align="center" gap={8} wrap="wrap">
                        <Chip
                            checked={filter === "ALL"}
                            onChange={() => changeFilter("ALL")}
                            variant="filled"
                        >
                            All
                        </Chip>
                        <Chip
                            checked={filter === "UNREAD"}
                            onChange={() => changeFilter("UNREAD")}
                            variant="filled"
                        >
                            Unread ({unreadCount})
                        </Chip>
                        {TYPE_FILTERS.map((t) => (
                            <Chip
                                key={t.value}
                                checked={filter === t.value}
                                onChange={() => changeFilter(t.value)}
                                variant="filled"
                            >
                                {t.label}
                            </Chip>
                        ))}
                        <Box style={{ flex: 1 }} />
                        {unreadCount > 0 && (
                            <Button
                                variant="subtle"
                                size="compact-sm"
                                leftSection={<IconCheck size={16} />}
                                onClick={() => void handleMarkAllRead()}
                                loading={saving}
                            >
                                Mark all as read
                            </Button>
                        )}
                    </Flex>

                    {(["Today", "Earlier"] as const).map((section) =>
                        groups[section].length > 0 ? (
                            <Box key={section}>
                                <Text fz="xxs" fw={600} c="dimmed" tt="uppercase" lts={0.5} mb={8}>
                                    {section}
                                </Text>
                                <Stack gap={8}>
                                    {groups[section].map((n) => {
                                        const Icon = TYPE_ICON[n.type];
                                        const hasPath = notificationPath(n.link, user?.role) !== null;
                                        const actionable = !n.isRead || hasPath;
                                        return (
                                            <Flex
                                                role={actionable ? "button" : undefined}
                                                tabIndex={actionable ? 0 : undefined}
                                                aria-label={
                                                    !actionable
                                                        ? undefined
                                                        : hasPath
                                                          ? `Open ${n.title}`
                                                          : `Mark ${n.title} as read`
                                                }
                                                aria-disabled={saving}
                                                onKeyDown={(event) => {
                                                    if (
                                                        actionable &&
                                                        (event.key === "Enter" || event.key === " ")
                                                    ) {
                                                        event.preventDefault();
                                                        void handleOpen(n);
                                                    }
                                                }}
                                                key={n.id}
                                                gap={12}
                                                align="flex-start"
                                                p={12}
                                                px={16}
                                                bg={n.isRead ? "white" : "gray.0"}
                                                style={{
                                                    borderRadius: 12,
                                                    cursor: actionable ? "pointer" : "default",
                                                }}
                                                onClick={() => actionable && void handleOpen(n)}
                                            >
                                                <Flex
                                                    align="center"
                                                    justify="center"
                                                    bg="var(--mantine-color-brand-light)"
                                                    w={36}
                                                    h={36}
                                                    style={{ borderRadius: 999, flexShrink: 0 }}
                                                >
                                                    <Icon size={18} />
                                                </Flex>
                                                <Box style={{ flex: 1 }}>
                                                    <Text fz="sm" fw={500} lh={1.3}>
                                                        {n.title}
                                                    </Text>
                                                    <Text fz="xs" c="gray.7" lh={1.45}>
                                                        {n.body}
                                                    </Text>
                                                    <Text fz="xs" c="dimmed" lh={1.35}>
                                                        {formatRelative(n.createdAt)}
                                                    </Text>
                                                </Box>
                                                {!n.isRead && (
                                                    <Box
                                                        bg="var(--mantine-primary-color-filled)"
                                                        w={8}
                                                        h={8}
                                                        style={{
                                                            borderRadius: 999,
                                                            flexShrink: 0,
                                                            marginTop: 4,
                                                        }}
                                                    />
                                                )}
                                            </Flex>
                                        );
                                    })}
                                </Stack>
                            </Box>
                        ) : null,
                    )}

                    {filtered.length === 0 && (
                        <Text c="dimmed" fz="sm" ta="center" py={24}>
                            No notifications here.
                        </Text>
                    )}

                    <Group justify="space-between" pt={8} mt="auto">
                        <Text fz="xs" c="dimmed">
                            {filtered.length > 0
                                ? `Showing ${pageStart + 1}-${pageStart + visible.length} of ${filtered.length} notifications`
                                : "No notifications here."}
                        </Text>
                        <Pagination
                            size="sm"
                            total={totalPages}
                            value={currentPage}
                            onChange={setPage}
                            disabled={totalPages <= 1}
                        />
                    </Group>
                </Stack>
            </Box>
        </Stack>
    );
}
