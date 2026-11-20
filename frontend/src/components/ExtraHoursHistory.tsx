import { useEffect, useState, type ReactNode } from "react";
import {
    Alert,
    Badge,
    Box,
    Group,
    Center,
    Loader,
    Pagination,
    Paper,
    Popover,
    Stack,
    Text,
    Timeline,
    Title,
} from "@mantine/core";
import {
    EXTRA_HOURS_STATUS_BADGES,
    getExtraHoursHistory,
    type ExtraHoursHistoryRequest,
} from "../api/extraHours.ts";
import { CenteredLoader, PagedList, WALLET_PAGE_SIZE } from "./PagedList.tsx";
import { EmptyList } from "./ListFrame.tsx";
import "./ListFrame.css";
import { IconChevronDown, IconClockHour4 } from "@tabler/icons-react";

/** Requests shown per page in a list. */
const PAGE_SIZE = WALLET_PAGE_SIZE;

/** The tallest an opened row's details get; longer content scrolls inside them. */
const DETAILS_MAX_HEIGHT = 190;

// Colour of each history step and of the payment badge.
const EVENT_COLORS: Record<string, string> = {
    Approved: "green",
    Rejected: "red",
    "Awaiting Payment Choice": "orange",
    Pending: "blue",
    Paid: "green",
    "Deferred to Next Installment": "brand",
    Failed: "red",
    Cancelled: "gray",
    Refunded: "teal",
    "Refunded to Wallet": "teal",
    "Deferred Charge Cancelled": "gray",
};

const dateTime = (value: string) =>
    new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

const day = (value: string) =>
    new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });

const money = (amount: number) =>
    `EGP ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// A payment state only exists for an approved request, so it says more than
// "Approved" does. These are the wordings that would be unclear on their own
// (an online payment that is pending or failed, next to a request that is
// Pending or Cancelled).
const PAYMENT_STATE_LABELS: Record<string, string> = {
    Pending: "Payment pending",
    Failed: "Payment failed",
    Cancelled: "Payment cancelled",
};

/**
 * One badge for a request: its payment state once it has one (which already
 * means it was approved), otherwise the Coordinator's decision.
 */
function StatusBadges({ request }: { request: ExtraHoursHistoryRequest }) {
    const payment = request.settlementStatus;
    const decision = EXTRA_HOURS_STATUS_BADGES[request.status];
    return (
        <Badge
            variant="light"
            color={payment ? (EVENT_COLORS[payment] ?? "gray") : decision.color}
            tt="none"
        >
            {payment ? (PAYMENT_STATE_LABELS[payment] ?? payment) : decision.label}
        </Badge>
    );
}

/**
 * "Awaiting payment" is the one state that needs something from the viewer, so
 * it does not use the filled badge the other states share: it is an outlined
 * pill with a dot, shown beside the request's title.
 */
function AwaitingPaymentPill() {
    return (
        <Badge
            variant="outline"
            color="orange"
            tt="none"
            leftSection={
                <Box
                    w={6}
                    h={6}
                    style={{ borderRadius: "50%", background: "var(--mantine-color-orange-6)" }}
                />
            }
        >
            Awaiting payment
        </Badge>
    );
}

/** The decision and payment history of one request: the events Req 95 lists. */
function RequestTimeline({ request }: { request: ExtraHoursHistoryRequest }) {
    return (
        <Stack gap={14}>
            {request.history.length === 0 ? (
                <Text fz={13} c="dimmed">
                    No Coordinator decision or payment state yet.
                </Text>
            ) : (
                <Timeline active={request.history.length - 1} bulletSize={14} lineWidth={2}>
                    {request.history.map((entry, index) => (
                        <Timeline.Item
                            key={`${entry.at}-${index}`}
                            color={EVENT_COLORS[entry.event] ?? "gray"}
                            title={
                                <Text fz={14} fw={600}>
                                    {entry.event}
                                </Text>
                            }
                        >
                            <Text fz={12} c="dimmed">
                                {dateTime(entry.at)} ·{" "}
                                {entry.by ? `${entry.by.fullName} (${entry.by.role})` : "System"}
                            </Text>
                            {entry.note && (
                                <Text
                                    fz={13}
                                    mt={2}
                                    style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                                >
                                    {entry.note}
                                </Text>
                            )}
                        </Timeline.Item>
                    ))}
                </Timeline>
            )}
        </Stack>
    );
}

interface ExtraHoursHistoryProps {
    /** University ID of the student, for an Advisor or Coordinator. Students leave it out. */
    studentId?: string;
    /** Show a single request (the Coordinator's request details). */
    requestId?: string;
    /** Change this value to load the history again after an action. */
    refreshKey?: number | string;
    /** Leave out the surrounding card and title, when the caller already provides them. */
    bare?: boolean;
    /** Height of the list area (see PagedList). Without it the list is as tall as its content. */
    height?: number | "fill";
    /** Requests that need the viewer's attention (for example a payment). They come first in the list. */
    priorityIds?: string[];
    /** A button shown at the end of a request's row, such as "Pay now". */
    renderAction?: (requestId: string) => ReactNode;
    /** Extra content at the top of an opened request, such as its cost breakdown. */
    renderExtra?: (requestId: string) => ReactNode;
}

/**
 * Req 95: the status and decision history of extra-hours requests, for the
 * student, their Advisor and the Coordinator. A list shows one collapsible
 * row per request with the newest open; a single request shows its timeline.
 */
export function ExtraHoursHistory({
    studentId,
    requestId,
    refreshKey,
    bare = false,
    height,
    priorityIds,
    renderAction,
    renderExtra,
}: ExtraHoursHistoryProps) {
    const [page, setPage] = useState(1);
    // The request whose details are floating open below its row.
    const [openId, setOpenId] = useState<string | null>(null);
    const [requests, setRequests] = useState<ExtraHoursHistoryRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        getExtraHoursHistory({ studentId, requestId })
            .then((result) => {
                if (cancelled) return;
                setRequests(result.requests);
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Could not load the history");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [studentId, requestId, refreshKey]);

    const single = Boolean(requestId);

    // One list: requests that need attention first, then the rest, newest first
    // within each group. Paged on the client (a student has only a handful).
    const ordered = [
        ...(requests ?? []).filter((request) => priorityIds?.includes(request.id)),
        ...(requests ?? []).filter((request) => !priorityIds?.includes(request.id)),
    ];
    const totalPages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const visible = ordered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    const changePage = (next: number) => {
        setOpenId(null);
        setPage(next);
    };

    /**
     * One row per request. Opening a row floats its details over the rows below
     * it (a popover in its own layer), so nothing moves and nothing scrolls.
     */
    const row = (request: ExtraHoursHistoryRequest) => {
        const open = openId === request.id;
        const awaiting = request.settlementStatus === "Awaiting Payment Choice";
        const toggle = () => setOpenId(open ? null : request.id);
        return (
            <Popover
                key={request.id}
                opened={open}
                onChange={(next) => {
                    if (!next && open) setOpenId(null);
                }}
                width="target"
                position="bottom"
                // No gap: the details attach to the row, so row and details
                // read as one container that has opened.
                offset={0}
                shadow="lg"
                floatingStrategy="fixed"
                withinPortal
                middlewares={{
                    // Details always open below their row, never above it.
                    flip: false,
                    shift: true,
                    // A fixed maximum height that scrolls inside, and never taller
                    // than the space the window leaves below the row.
                    size: {
                        padding: 12,
                        apply({ availableHeight, elements }) {
                            const room = Math.max(availableHeight, 80);
                            elements.floating.style.maxHeight = `${Math.min(room, DETAILS_MAX_HEIGHT)}px`;
                            elements.floating.style.overflowY = "auto";
                        },
                    },
                }}
            >
                <Popover.Target>
                    <Group
                        className="request-row"
                        data-open={open || undefined}
                        role="button"
                        tabIndex={0}
                        aria-expanded={open}
                        onClick={toggle}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                toggle();
                            }
                        }}
                        justify="space-between"
                        gap="md"
                        wrap="nowrap"
                        px="lg"
                        py={8}
                    >
                        <Group gap={14} wrap="nowrap" style={{ minWidth: 0 }}>
                            <IconChevronDown
                                size={16}
                                style={{
                                    flexShrink: 0,
                                    transition: "transform 150ms ease",
                                    transform: open ? "rotate(180deg)" : undefined,
                                }}
                            />
                            <Box style={{ minWidth: 0 }}>
                                <Group gap={10} wrap="nowrap">
                                    <Text fw={600} fz={15}>
                                        {request.totalHours} extra hours ·{" "}
                                        {money(request.totalCost)}
                                    </Text>
                                    {awaiting && <AwaitingPaymentPill />}
                                </Group>
                                <Text fz={12} c="dimmed" truncate>
                                    {[
                                        request.term,
                                        request.courses
                                            .map((course) => course.courseCode)
                                            .join(", "),
                                        `submitted ${day(request.submittedAt)}`,
                                        request.requestedBy ? `by ${request.requestedBy}` : null,
                                    ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                </Text>
                            </Box>
                        </Group>
                        {/* The status is centred vertically in every row. An action button
                            goes below it, so it never moves the status. A request awaiting
                            payment shows its state beside the title instead. */}
                        <Stack
                            gap={4}
                            align="flex-end"
                            style={{ flexShrink: 0, alignSelf: "center" }}
                        >
                            {!awaiting && <StatusBadges request={request} />}
                            {/* An action button must not also toggle the row. */}
                            <div onClick={(event) => event.stopPropagation()}>
                                {renderAction?.(request.id)}
                            </div>
                        </Stack>
                    </Group>
                </Popover.Target>
                <Popover.Dropdown className="request-details" p="lg">
                    <Stack gap={18}>
                        {renderExtra?.(request.id)}
                        <RequestTimeline request={request} />
                    </Stack>
                </Popover.Dropdown>
            </Popover>
        );
    };

    const emptyList = (
        <EmptyList
            icon={<IconClockHour4 size={28} color="var(--mantine-color-gray-5)" />}
            title="No extra-hours requests yet"
            text="Each request appears here with its decision and payment status."
        />
    );

    const list = visible.length === 0 ? emptyList : <Stack gap={4}>{visible.map(row)}</Stack>;

    const content = error ? (
        <Alert color="red">{error}</Alert>
    ) : !requests ? (
        // A list that fills its container centres the spinner in it; otherwise
        // the spinner just gets some room of its own.
        height === "fill" ? (
            <CenteredLoader />
        ) : (
            <Center py={32}>
                <Loader color="brand" />
            </Center>
        )
    ) : single ? (
        requests.length === 0 ? (
            emptyList
        ) : (
            <Stack gap={14}>
                <StatusBadges request={requests[0]!} />
                <RequestTimeline request={requests[0]!} />
            </Stack>
        )
    ) : height ? (
        <PagedList
            height={height}
            page={currentPage}
            totalPages={totalPages}
            total={ordered.length}
            noun="request"
            onPageChange={changePage}
        >
            {list}
        </PagedList>
    ) : (
        <Stack gap={16}>
            {list}
            {totalPages > 1 && (
                <Group justify="flex-end">
                    <Pagination
                        total={totalPages}
                        value={currentPage}
                        onChange={changePage}
                        color="brand"
                        radius="md"
                        size="sm"
                    />
                </Group>
            )}
        </Stack>
    );

    if (single || bare) return content;

    return (
        <Paper radius={24} p="xl" withBorder style={{ borderColor: "var(--mantine-color-gray-1)" }}>
            <Title order={4} mb="lg">
                Extra-hours request history
            </Title>
            {content}
        </Paper>
    );
}
