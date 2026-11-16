import { useEffect, useState } from "react";
import {
    Alert,
    Box,
    Button,
    Center,
    Chip,
    Flex,
    Group,
    Loader,
    Pagination,
    Stack,
    Text,
} from "@mantine/core";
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
import { ApiError } from "../api/client.ts";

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

const PAGE_SIZE = 6;

function formatTimestamp(iso: string): string {
    const date = new Date(iso);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday = date.toDateString() === yesterday.toDateString();

    if (isToday) {
        const hours = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60));
        if (hours < 1) return "Just now";
        return `${hours}h ago`;
    }
    if (isYesterday) return "Yesterday";
    return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function groupLabel(iso: string): "Today" | "Earlier" {
    return new Date(iso).toDateString() === new Date().toDateString() ? "Today" : "Earlier";
}

export function NotificationsPage() {
    const [notifications, setNotifications] = useState<Notification[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [filter, setFilter] = useState<"ALL" | "UNREAD" | NotificationType>("ALL");
    const [page, setPage] = useState(1);

    function changeFilter(next: typeof filter) {
        setFilter(next);
        setPage(1);
    }

    function refresh() {
        return listNotifications()
            .then((res) => setNotifications(res.notifications))
            .catch((err) =>
                setError(err instanceof ApiError ? err.message : "Something went wrong"),
            );
    }

    useEffect(() => {
        void refresh();
    }, []);

    if (error) {
        return <Alert color="red">{error}</Alert>;
    }
    if (!notifications) {
        return (
            <Stack gap={24} style={{ flex: 1 }}>
                <AppHeader
                    title="Notifications"
                    subtitle="Updates about your schedule, requests and payments"
                />
                <Box
                    bg="var(--app-surface)"
                    p={24}
                    style={{ borderRadius: 24, flex: 1, display: "flex", flexDirection: "column" }}
                >
                    <Center style={{ flex: 1 }}>
                        <Loader color="brand" />
                    </Center>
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
    const pageStart = (page - 1) * PAGE_SIZE;
    const visible = filtered.slice(pageStart, pageStart + PAGE_SIZE);
    const groups = {
        Today: visible.filter((n) => groupLabel(n.createdAt) === "Today"),
        Earlier: visible.filter((n) => groupLabel(n.createdAt) === "Earlier"),
    };

    async function handleMarkRead(id: string) {
        await markNotificationRead(id);
        await refresh();
    }

    async function handleMarkAllRead() {
        const unread = notifications!.filter((n) => !n.isRead);
        await Promise.all(unread.map((n) => markNotificationRead(n.id)));
        await refresh();
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Notifications"
                subtitle="Updates about your schedule, requests and payments"
            />

            <Box
                bg="var(--app-surface)"
                p={24}
                style={{ borderRadius: 24, flex: 1, display: "flex", flexDirection: "column" }}
            >
                <Stack gap={12} style={{ flex: 1 }}>
                    <Flex align="center" gap={8}>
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
                            >
                                Mark all as read
                            </Button>
                        )}
                    </Flex>

                    {(["Today", "Earlier"] as const).map((section) =>
                        groups[section].length > 0 ? (
                            <Box key={section}>
                                <Text fz={11} fw={600} c="dimmed" tt="uppercase" lts={0.5} mb={8}>
                                    {section}
                                </Text>
                                <Stack gap={8}>
                                    {groups[section].map((n) => {
                                        const Icon = TYPE_ICON[n.type];
                                        return (
                                            <Flex
                                                key={n.id}
                                                gap={12}
                                                align="flex-start"
                                                p={12}
                                                px={16}
                                                bg={n.isRead ? "var(--app-surface)" : "var(--paper-cool)"}
                                                style={{
                                                    borderRadius: 12,
                                                    cursor: n.isRead ? "default" : "pointer",
                                                }}
                                                onClick={() =>
                                                    !n.isRead && void handleMarkRead(n.id)
                                                }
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
                                                    <Text fz={14} fw={500} lh={1.3}>
                                                        {n.title}
                                                    </Text>
                                                    <Text fz={13} c="gray.6" lh={1.45}>
                                                        {n.body}
                                                    </Text>
                                                    <Text fz={12} c="dimmed" lh={1.35}>
                                                        {formatTimestamp(n.createdAt)}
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
                        <Text c="dimmed" fz={14} ta="center" py={24}>
                            No notifications here.
                        </Text>
                    )}

                    <Group justify="space-between" pt={8} mt="auto">
                        <Text fz={12} c="dimmed">
                            {filtered.length > 0
                                ? `Showing ${pageStart + 1}-${pageStart + visible.length} of ${filtered.length} notifications`
                                : "No notifications here."}
                        </Text>
                        <Pagination
                            size="sm"
                            total={totalPages}
                            value={page}
                            onChange={setPage}
                            disabled={totalPages <= 1}
                        />
                    </Group>
                </Stack>
            </Box>
        </Stack>
    );
}
