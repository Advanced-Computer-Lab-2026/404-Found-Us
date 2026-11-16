import { useEffect, useState } from "react";
import { Box, Button, Chip, Flex, Group, Pagination, Stack, Text } from "@mantine/core";
import {
    IconCalendar,
    IconArrowsLeftRight,
    IconWallet,
    IconBell,
    IconCheck,
} from "@tabler/icons-react";
import {
    listNotifications,
    markNotificationRead,
    type Notification,
    type NotificationType,
} from "../api/notifications.ts";
import { ApiError } from "../api/client.ts";
import {
    EmptyState,
    ErrorState,
    FilterPanel,
    LoadingState,
    PageStack,
    Panel,
    RecordRow,
    SectionLabel,
} from "../components/ui/index.tsx";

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
        return (
            <PageStack>
                <ErrorState message={error} />
            </PageStack>
        );
    }
    if (!notifications) {
        return (
            <PageStack>
                <LoadingState label="Loading notifications…" />
            </PageStack>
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
        <PageStack>
            <FilterPanel>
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
                </Flex>
            </FilterPanel>

            <Panel
                title="Notifications"
                description={`${filtered.length} ${filtered.length === 1 ? "notification" : "notifications"} · ${unreadCount} unread`}
                actions={
                    unreadCount > 0 ? (
                        <Button
                            variant="default"
                            leftSection={<IconCheck size={16} />}
                            onClick={() => void handleMarkAllRead()}
                        >
                            Mark all as read
                        </Button>
                    ) : undefined
                }
            >
                <Stack gap={16}>
                    {(["Today", "Earlier"] as const).map((section) =>
                        groups[section].length > 0 ? (
                            <Box key={section}>
                                <SectionLabel>{section}</SectionLabel>
                                <Stack gap={8} mt={8}>
                                    {groups[section].map((n) => {
                                        const Icon = TYPE_ICON[n.type];
                                        return (
                                            <RecordRow
                                                key={n.id}
                                                onClick={
                                                    n.isRead
                                                        ? undefined
                                                        : () => void handleMarkRead(n.id)
                                                }
                                            >
                                                <Flex gap={12} align="flex-start">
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
                                                    <Box style={{ flex: 1, minWidth: 0 }}>
                                                        <Text fz={14} fw={500} lh={1.3}>
                                                            {n.title}
                                                        </Text>
                                                        <Text
                                                            fz={13}
                                                            lh={1.45}
                                                            c="var(--app-text-muted)"
                                                        >
                                                            {n.body}
                                                        </Text>
                                                        <Text fz={12} c="dimmed" lh={1.35}>
                                                            {formatTimestamp(n.createdAt)}
                                                        </Text>
                                                    </Box>
                                                    {!n.isRead && (
                                                        <Group
                                                            gap={6}
                                                            wrap="nowrap"
                                                            style={{ flexShrink: 0 }}
                                                        >
                                                            <Box
                                                                bg="var(--mantine-primary-color-filled)"
                                                                w={8}
                                                                h={8}
                                                                style={{ borderRadius: 999 }}
                                                            />
                                                            <Text fz={12} fw={600} c="brand">
                                                                Unread
                                                            </Text>
                                                        </Group>
                                                    )}
                                                </Flex>
                                            </RecordRow>
                                        );
                                    })}
                                </Stack>
                            </Box>
                        ) : null,
                    )}

                    {filtered.length === 0 && (
                        <EmptyState
                            title="No notifications here"
                            description="Notifications that match this filter will appear here."
                        />
                    )}

                    {filtered.length > 0 && (
                        <Group justify="space-between" pt={8}>
                            <Text fz={12} c="dimmed">
                                {`Showing ${pageStart + 1}–${pageStart + visible.length} of ${filtered.length} notifications`}
                            </Text>
                            <Pagination
                                size="sm"
                                total={totalPages}
                                value={page}
                                onChange={setPage}
                                disabled={totalPages <= 1}
                            />
                        </Group>
                    )}
                </Stack>
            </Panel>
        </PageStack>
    );
}
