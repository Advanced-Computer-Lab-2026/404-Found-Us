import { useState, type ReactNode } from "react";
import {
    Alert,
    Button,
    Flex,
    Group,
    Modal,
    Paper,
    Select,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import { IconArrowRight } from "@tabler/icons-react";
import {
    withdrawSlotChangeRequest,
    type SlotChangeRequest,
    type SlotChangeSlot,
} from "../api/slotChanges.ts";
import { errorMessage } from "../utils/errors.ts";
import { showSuccess } from "../utils/feedback.ts";
import { formatDateTime, startOfDay } from "../utils/format.ts";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { DataTable } from "./ui/DataTable.tsx";
import { FilterBar } from "./ui/FilterBar.tsx";
import { StatusBadge } from "./ui/StatusBadge.tsx";
import { SLOT_ORDINALS, groupText, slotIndexOf } from "./schedule/scheduleWeek.ts";

const STATUS_OPTIONS = [
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
    { value: "withdrawn", label: "Withdrawn" },
];

const DEFAULT_FILTERS = { search: "", status: "", from: "", to: "" };

/** Spaces do not matter: "CSEN 301" finds CSEN301. */
const compact = (text: string) => text.toLowerCase().replace(/\s+/g, "");

function matches(request: SlotChangeRequest, filters: typeof DEFAULT_FILTERS): boolean {
    const text = `${request.courseCode} ${request.courseName} ${request.sessionType}`;
    const day = startOfDay(request.createdAt);
    return (
        compact(text).includes(compact(filters.search)) &&
        (!filters.status || request.status === filters.status) &&
        (!filters.from || day >= new Date(`${filters.from}T00:00`)) &&
        (!filters.to || day <= new Date(`${filters.to}T00:00`))
    );
}

/**
 * The slot-change list with its search and filters (kept in the URL), used by
 * both the Slot changes tab in My schedule and the Slot-change requests page.
 */
export function FilteredSlotChangeRequests({
    requests,
    onUpdated,
    emptyText,
    actions,
}: {
    requests: SlotChangeRequest[] | null;
    onUpdated: (request: SlotChangeRequest) => void;
    emptyText?: string;
    /** Beside the search, such as the button that starts a new request. */
    actions?: ReactNode;
}) {
    const { filters, setFilters, clear, active, filterCount } = useFilterParams(DEFAULT_FILTERS);

    // Nothing to search before there is a request (or while loading, so the bar
    // does not flash and disappear). A filter that hides every request keeps the
    // bar, so it can be cleared.
    if (!requests?.length) {
        return (
            <Stack gap={16}>
                {actions && <Group justify="flex-end">{actions}</Group>}
                <SlotChangeRequestList
                    requests={requests}
                    onUpdated={onUpdated}
                    emptyText={emptyText}
                />
            </Stack>
        );
    }

    return (
        <Stack gap={16}>
            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Course code or name"
                filterCount={filterCount}
                active={active}
                onClear={clear}
                actions={actions}
            >
                <Select
                    label="Status"
                    placeholder="All statuses"
                    data={STATUS_OPTIONS}
                    value={filters.status || null}
                    onChange={(status) => setFilters({ status })}
                    clearable
                />
                <TextInput
                    label="Submitted from"
                    type="date"
                    value={filters.from}
                    max={filters.to || undefined}
                    onChange={(event) => setFilters({ from: event.currentTarget.value })}
                />
                <TextInput
                    label="Submitted to"
                    type="date"
                    value={filters.to}
                    min={filters.from || undefined}
                    onChange={(event) => setFilters({ to: event.currentTarget.value })}
                />
            </FilterBar>
            <SlotChangeRequestList
                requests={requests?.filter((request) => matches(request, filters)) ?? null}
                filtered={active}
                resetKey={JSON.stringify(filters)}
                onUpdated={onUpdated}
                emptyText={emptyText}
            />
        </Stack>
    );
}

/** "Sunday 2nd": the day and the numbered slot, as the timetable's columns name them. */
function slotWhen(slot: SlotChangeSlot): string {
    return `${slot.day} ${SLOT_ORDINALS[slotIndexOf(slot.startTime)]}`;
}

/** "Group 3": the tutorial or lab group, or the lecture group for a lecture. */
function slotGroup(slot: SlotChangeSlot): string {
    return groupText(slot.tutorialNumber ?? slot.lectureGroupNumber ?? slot.groupNumber);
}

/** "Sunday 2nd · Group 3", where both are needed on one line. */
function shortSlot(slot: SlotChangeSlot): string {
    return `${slotWhen(slot)} · ${slotGroup(slot)}`;
}

/** One side of the change: a small box with its label and the slot. */
function SlotBox({
    label,
    children,
    highlight = false,
}: {
    label: string;
    children: ReactNode;
    highlight?: boolean;
}) {
    return (
        <Paper
            withBorder
            p={12}
            radius="md"
            style={{
                flex: 1,
                minWidth: 0,
                ...(highlight
                    ? {
                          background: "var(--mantine-color-brand-0)",
                          borderColor: "var(--mantine-color-brand-3)",
                      }
                    : {}),
            }}
        >
            <Text fz="xs" c="dimmed" mb={4}>
                {label}
            </Text>
            {children}
        </Paper>
    );
}

/** A message in a tinted box, with who wrote it above. */
function MessageBox({ label, text }: { label: string; text: string }) {
    return (
        <Paper p={12} radius="md" bg="gray.0">
            <Text fz="xs" fw={700} mb={4}>
                {label}
            </Text>
            <Text fz="sm" style={{ overflowWrap: "anywhere" }}>
                {text}
            </Text>
        </Paper>
    );
}

/**
 * Req 41: one request in full. The change reads left to right (current slot,
 * then the new one), and only the messages that exist are shown.
 */
function SlotChangeCard({ request }: { request: SlotChangeRequest }) {
    const replacement = request.status === "approved" ? request.response?.replacementSlot : null;
    const message = request.response?.message;

    return (
        <Stack gap={16}>
            <Flex align="center" gap={10}>
                <SlotBox label="Current slot">
                    <Text fz="sm" fw={600}>
                        {slotWhen(request.currentSlot)}
                    </Text>
                    <Text fz="sm" c="dimmed">
                        {slotGroup(request.currentSlot)}
                    </Text>
                </SlotBox>
                <IconArrowRight size={18} color="var(--mantine-color-gray-5)" aria-label="to" />
                <SlotBox label="New slot" highlight={Boolean(replacement)}>
                    {replacement ? (
                        <>
                            <Text fz="sm" fw={600}>
                                {slotWhen(replacement)}
                            </Text>
                            <Text fz="sm" c="dimmed">
                                {slotGroup(replacement)}
                            </Text>
                        </>
                    ) : (
                        <Text fz="sm" c="dimmed">
                            {request.status === "pending"
                                ? "Waiting for your advisor"
                                : request.status === "rejected"
                                  ? "Not moved"
                                  : // Withdrawn: the badge above already says so.
                                    "—"}
                        </Text>
                    )}
                </SlotBox>
            </Flex>

            {request.note && <MessageBox label="Your note" text={request.note} />}
            {message && <MessageBox label="Advisor's reply" text={message} />}

            {/* What the "Submitted from / to" filters search by. */}
            <Text fz="xs" c="dimmed">
                Submitted {formatDateTime(request.createdAt)}
            </Text>
        </Stack>
    );
}

const dash = (
    <Text fz="sm" c="dimmed">
        —
    </Text>
);

// Req 41 and 42: the advising student's slot-change requests, one short value per
// cell like the swap requests. The advisor's message is on the status badge.
export function SlotChangeRequestList({
    requests,
    onUpdated,
    emptyText = "You have not requested any slot changes.",
    filtered = false,
    resetKey,
}: {
    requests: SlotChangeRequest[] | null;
    onUpdated: (request: SlotChangeRequest) => void;
    emptyText?: string;
    /** Whether a search or filter narrowed the requests. */
    filtered?: boolean;
    /** The filters, so that changing them returns to page 1. */
    resetKey?: string;
}) {
    const [confirming, setConfirming] = useState<SlotChangeRequest | null>(null);
    // Req 41: a row opens a small card with the note and the advisor's reply in full.
    const [opened, setOpened] = useState<SlotChangeRequest | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [withdrawing, setWithdrawing] = useState(false);

    async function handleWithdraw() {
        if (!confirming) return;
        setWithdrawing(true);
        setError(null);
        try {
            const { request } = await withdrawSlotChangeRequest(confirming.id);
            onUpdated(request);
            showSuccess("Request withdrawn");
            setConfirming(null);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setWithdrawing(false);
        }
    }

    return (
        <>
            <DataTable<SlotChangeRequest>
                // Newest first.
                rows={
                    requests &&
                    [...requests].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                }
                rowKey={(request) => request.id}
                noun="request"
                pageSize={10}
                resetKey={resetKey}
                minWidth={640}
                onRowClick={setOpened}
                rowLabel={(request) =>
                    `Open the note and reply for ${request.courseCode} ${request.sessionType}`
                }
                empty={
                    filtered
                        ? {
                              title: "No slot-change requests match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : { title: "No slot-change requests", text: emptyText }
                }
                columns={[
                    {
                        key: "course",
                        header: "Slot",
                        width: "25%",
                        align: "center",
                        render: (request) => `${request.courseCode} ${request.sessionType}`,
                    },
                    {
                        key: "from",
                        header: "From",
                        width: "25%",
                        nowrap: true,
                        render: (request) => shortSlot(request.currentSlot),
                    },
                    {
                        key: "status",
                        header: "Status",
                        width: "25%",
                        render: (request) => <StatusBadge status={request.status} />,
                    },
                    {
                        key: "actions",
                        header: "Actions",
                        width: "25%",
                        render: (request) =>
                            request.status === "pending" ? (
                                <Button
                                    color="red"
                                    variant="light"
                                    size="xs"
                                    onClick={(event) => {
                                        // Withdraw only; the row's card stays closed.
                                        event.stopPropagation();
                                        setError(null);
                                        setConfirming(request);
                                    }}
                                >
                                    Withdraw
                                </Button>
                            ) : (
                                dash
                            ),
                    },
                ]}
            />
            <Modal
                opened={opened !== null}
                onClose={() => setOpened(null)}
                title={
                    opened && (
                        <Group gap={10}>
                            <Text fw={700}>
                                {opened.courseCode} {opened.sessionType}
                            </Text>
                            <StatusBadge status={opened.status} />
                        </Group>
                    )
                }
                centered
                radius="lg"
                size="md"
            >
                {opened && <SlotChangeCard request={opened} />}
            </Modal>
            <Modal
                opened={confirming !== null}
                onClose={() => {
                    if (!withdrawing) setConfirming(null);
                }}
                title="Withdraw this slot-change request?"
                centered
                radius="lg"
                size="sm"
                closeOnClickOutside={!withdrawing}
                closeOnEscape={!withdrawing}
                withCloseButton={!withdrawing}
            >
                {confirming && (
                    <Stack gap={18}>
                        {error && <Alert color="red">{error}</Alert>}
                        <Text fz="sm">
                            Your {confirming.courseCode} {confirming.sessionType} stays at{" "}
                            {shortSlot(confirming.currentSlot)}. You cannot undo this.
                        </Text>
                        <Group justify="flex-end" gap={10}>
                            <Button
                                variant="default"
                                disabled={withdrawing}
                                onClick={() => setConfirming(null)}
                            >
                                Keep request
                            </Button>
                            <Button
                                color="red"
                                loading={withdrawing}
                                onClick={() => void handleWithdraw()}
                            >
                                Confirm withdrawal
                            </Button>
                        </Group>
                    </Stack>
                )}
            </Modal>
        </>
    );
}
