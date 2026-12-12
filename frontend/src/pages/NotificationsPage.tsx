import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Alert, Badge, Box, Button, Chip, Flex, Group, Loader, Modal, Pagination, Stack, Table, Text } from "@mantine/core";
import {
    IconCalendar,
    IconArrowsLeftRight,
    IconWallet,
    IconBell,
    IconCheck,
    IconArrowRight,
} from "@tabler/icons-react";
import { getAnalyticsShare, type SharedAnalyticsAnswer } from "../api/analytics.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import {
    listNotifications,
    markNotificationRead,
    type Notification,
    type NotificationType,
} from "../api/notifications.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDateTime, formatRelative } from "../utils/format.ts";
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

/** The name of the page a notification opens, for its "Go to" button. */
function destinationName(path: string): string {
    const pages: [string, string][] = [
        ["/advising-students/", "student's details"],
        ["/slot-change-requests", "my slot-change requests"],
        ["/slot-change-review", "slot-change review"],
        ["/schedule", "schedule"],
        ["/my-swap-requests", "my swap requests"],
        ["/swap-requests", "swap requests"],
        ["/wallet", "wallet & payments"],
        ["/extra-hours-requests", "extra-hours requests"],
        ["/financial-records", "financial records"],
        ["/my-graduation-plan", "graduation plan"],
        ["/graduation-plans", "graduation plans"],
        ["/my-exit-exam-requests", "exit-exam requests"],
        ["/exit-exam-requests", "exit-exam request"],
        ["/removal-requests", "removal requests"],
    ];
    return pages.find(([prefix]) => path.startsWith(prefix))?.[1] ?? "page";
}

function groupLabel(iso: string): "Today" | "Earlier" {
    return new Date(iso).toDateString() === new Date().toDateString() ? "Today" : "Earlier";
}

function SharedAnswerPreview({ shareId }: { shareId: string }) {
    const [answer, setAnswer] = useState<SharedAnalyticsAnswer | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let ignore = false;
        void getAnalyticsShare(shareId).then(
            (result) => {
                if (!ignore) setAnswer(result);
            },
            (reason: unknown) => {
                if (!ignore) setError(errorMessage(reason));
            },
        );
        return () => { ignore = true; };
    }, [shareId, attempt]);

    if (error) {
        return (
            <Alert color="red" title="Could not open the shared answer">
                <Stack gap="xs" align="flex-start">
                    <Text size="sm">{error}</Text>
                    <Button size="xs" variant="light" onClick={() => {
                        setError(null);
                        setAttempt((current) => current + 1);
                    }}>
                        Try again
                    </Button>
                </Stack>
            </Alert>
        );
    }

    if (!answer) {
        return (
            <Group gap="xs" role="status">
                <Loader size="sm" />
                <Text size="sm">Loading shared answer…</Text>
            </Group>
        );
    }

    return (
        <Stack gap="sm">
            <Text size="sm" c="dimmed">{answer.question}</Text>
            <Group gap="xs">
                <Text component="h2" fw={700}>{answer.title}</Text>
                {answer.term && <Badge>{answer.term}</Badge>}
            </Group>
            <Text size="sm">{answer.summary}</Text>
            <Table.ScrollContainer minWidth={280}>
                <Table withTableBorder aria-label={answer.title}>
                    <Table.Thead>
                        <Table.Tr>
                            {answer.columns.map((column, index) => (
                                <Table.Th key={index} scope="col">{column}</Table.Th>
                            ))}
                        </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                        {answer.rows.map((row, index) => (
                            <Table.Tr key={index}>
                                {row.map((cell, position) => <Table.Td key={position}>{cell}</Table.Td>)}
                            </Table.Tr>
                        ))}
                    </Table.Tbody>
                </Table>
            </Table.ScrollContainer>
        </Stack>
    );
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
    // The notification whose card is open.
    const [opened, setOpened] = useState<Notification | null>(null);
    const sharedAnswerId = opened?.link?.kind === "analytics-share" ? opened.link.id : undefined;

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
            window.dispatchEvent(new Event("notifications-changed"));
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

    // Req 5: opening a notification shows its whole message and marks it read.
    function handleOpen(n: Notification) {
        setOpened(n);
        if (!n.isRead) void handleMarkRead(n.id);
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
        window.dispatchEvent(new Event("notifications-changed"));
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
                                        const isSharedAnswer = n.link?.kind === "analytics-share";
                                        return (
                                            // Only the title; the whole message opens in a card.
                                            <Flex
                                                role="button"
                                                tabIndex={0}
                                                aria-label={isSharedAnswer ? `View answer. ${n.body}` : `Open ${n.title}`}
                                                onKeyDown={(event) => {
                                                    if (event.key === "Enter" || event.key === " ") {
                                                        event.preventDefault();
                                                        handleOpen(n);
                                                    }
                                                }}
                                                key={n.id}
                                                gap={12}
                                                align="center"
                                                py={10}
                                                px={16}
                                                bg={n.isRead ? "white" : "gray.0"}
                                                className="notification-row"
                                                style={{ borderRadius: 12, cursor: "pointer" }}
                                                onClick={() => handleOpen(n)}
                                            >
                                                <Flex
                                                    align="center"
                                                    justify="center"
                                                    bg="var(--mantine-color-brand-light)"
                                                    w={32}
                                                    h={32}
                                                    style={{ borderRadius: 999, flexShrink: 0 }}
                                                >
                                                    <Icon size={16} />
                                                </Flex>
                                                <Text
                                                    fz="sm"
                                                    fw={n.isRead ? 400 : 600}
                                                    lh={1.3}
                                                    style={{ flex: 1, minWidth: 0 }}
                                                    truncate
                                                    title={`${n.title}: ${n.body}`}
                                                >
                                                    {n.title}
                                                    {/* The start of the message tells notifications
                                                        with the same title apart; the card shows it all. */}
                                                    <Text span inherit fw={400} c="dimmed">
                                                        {" · "}
                                                        {n.body}
                                                    </Text>
                                                </Text>
                                                <Text fz="xs" c="dimmed" style={{ flexShrink: 0 }}>
                                                    {formatRelative(n.createdAt)}
                                                </Text>
                                                <Box
                                                    bg={
                                                        n.isRead
                                                            ? "transparent"
                                                            : "var(--mantine-primary-color-filled)"
                                                    }
                                                    w={8}
                                                    h={8}
                                                    aria-label={n.isRead ? undefined : "Unread"}
                                                    style={{ borderRadius: 999, flexShrink: 0 }}
                                                />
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

            {/* Opening a share loads its answer alongside the notification message. */}
            <Modal
                opened={opened !== null}
                onClose={() => setOpened(null)}
                title={opened?.title}
                centered
                size={sharedAnswerId ? 680 : 520}
            >
                {opened &&
                    (() => {
                        const path = notificationPath(opened.link, user?.role);
                        const Icon = TYPE_ICON[opened.type];
                        return (
                            <Stack gap={16}>
                                <Group gap={8}>
                                    <Icon size={16} color="var(--mantine-color-dimmed)" />
                                    <Text fz="xs" c="dimmed">
                                        {formatDateTime(opened.createdAt)}
                                    </Text>
                                </Group>
                                <Text fz="sm" lh={1.6} style={{ whiteSpace: "pre-wrap" }}>
                                    {opened.body}
                                </Text>
                                {sharedAnswerId && <SharedAnswerPreview key={sharedAnswerId} shareId={sharedAnswerId} />}
                                <Group justify="flex-end" gap={8}>
                                    <Button variant="default" onClick={() => setOpened(null)}>
                                        Close
                                    </Button>
                                    {sharedAnswerId && (
                                        <Button component={Link} to="/analytics" rightSection={<IconArrowRight size={16} />}>
                                            Ask Your Analytics
                                        </Button>
                                    )}
                                    {path && (
                                        <Button
                                            rightSection={<IconArrowRight size={16} />}
                                            onClick={() => {
                                                setOpened(null);
                                                if (path.startsWith("http")) {
                                                    window.location.assign(path);
                                                } else {
                                                    navigate(path);
                                                }
                                            }}
                                        >
                                            Go to {destinationName(path)}
                                        </Button>
                                    )}
                                </Group>
                            </Stack>
                        );
                    })()}
            </Modal>
        </Stack>
    );
}
