import { useEffect, useState, type ReactNode } from "react";
import { Box, Divider, Group, Modal, Stack, Text } from "@mantine/core";
import { getExtraHoursHistory, type ExtraHoursHistoryRequest } from "../api/extraHours.ts";
import { formatDate } from "../utils/format.ts";
import { DataTable } from "./ui/DataTable.tsx";
import { StatusBadges } from "./ExtraHoursHistory.tsx";

// The dot colour of each history event: green done, red refused, orange waiting.
const EVENT_COLORS: Record<string, string> = {
    Approved: "green",
    Paid: "green",
    Rejected: "red",
    Failed: "red",
    "Awaiting Payment Choice": "orange",
    Pending: "orange",
    "Deferred to Next Installment": "brand",
};

/** A note worth showing: one with a letter or number in it, not just "." or "-". */
const hasWords = (note: string | null | undefined): note is string =>
    Boolean(note && /[\p{L}\p{N}]/u.test(note));

/**
 * Req 95: the decision and payment history as a compact timeline: small coloured dots
 * joined by a short line (none after the last), one line per event (what, when, who) and any note
 * under it. The staff pages keep the roomier timeline; this one has to fit in
 * the popup under the cost.
 */
function CompactHistory({ request }: { request: ExtraHoursHistoryRequest }) {
    if (request.history.length === 0) {
        return (
            <Text fz="sm" c="dimmed">
                No decision yet.
            </Text>
        );
    }
    const last = request.history.length - 1;
    return (
        <Stack gap={0}>
            {request.history.map((entry, index) => {
                const color = `var(--mantine-color-${EVENT_COLORS[entry.event] ?? "gray"}-6)`;
                return (
                    <Group key={`${entry.at}-${index}`} gap={10} align="stretch" wrap="nowrap">
                        {/* The dot, and a short line down to the next event; the last
                            event has no line after it. */}
                        <Stack gap={0} align="center" w={10} style={{ flexShrink: 0 }}>
                            <Box
                                mt={5}
                                w={10}
                                h={10}
                                style={{ borderRadius: "50%", background: color, flexShrink: 0 }}
                            />
                            {index < last && (
                                <Box w={2} my={2} style={{ flex: 1, background: color }} />
                            )}
                        </Stack>
                        <Box pb={index < last ? 10 : 0} style={{ minWidth: 0 }}>
                            <Text fz="sm" lh={1.4}>
                                <Text span inherit fw={600}>
                                    {entry.event}
                                </Text>
                                <Text span inherit c="dimmed">
                                    {" "}
                                    · {formatDate(entry.at)}
                                    {entry.by ? ` · ${entry.by.fullName}` : ""}
                                </Text>
                            </Text>
                            {hasWords(entry.note) && (
                                <Text fz="xs" c="dimmed" style={{ whiteSpace: "pre-wrap" }}>
                                    {entry.note}
                                </Text>
                            )}
                        </Box>
                    </Group>
                );
            })}
        </Stack>
    );
}

const money = (amount: number) =>
    `EGP ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A titled part of the request's card: a small heading, then its content, no box. */
function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <Stack gap={8}>
            <Text fz="sm" fw={700}>
                {title}
            </Text>
            {children}
        </Stack>
    );
}

/**
 * The student's extra-hours requests on the Wallet & payments page: a short
 * table (courses, hours, total, status, the payment action) whose rows open a
 * card with the full request. The card holds what Req 88 (the cost, course by
 * course) and Req 95 (the decision and payment history) ask for.
 *
 * Advisors and Coordinators keep the expandable list (ExtraHoursHistory).
 */
export function StudentExtraHoursRequests({
    refreshKey,
    priorityIds,
    renderAction,
    renderExtra,
}: {
    /** Change this value to load the requests again after an action. */
    refreshKey?: number | string;
    /** Requests that need a payment choice; they come first. */
    priorityIds?: string[];
    /** The payment button for a request, or null when there is nothing to do. */
    renderAction: (requestId: string) => ReactNode;
    /** The cost breakdown (and any activation issue) of an approved request. */
    renderExtra: (requestId: string) => ReactNode;
}) {
    const [requests, setRequests] = useState<ExtraHoursHistoryRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [openId, setOpenId] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        getExtraHoursHistory()
            .then((result) => {
                if (cancelled) return;
                setRequests(result.requests);
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Could not load the requests");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [refreshKey]);

    // Requests waiting for a payment choice first, then the rest in server order (newest first).
    const ordered = requests && [
        ...requests.filter((request) => priorityIds?.includes(request.id)),
        ...requests.filter((request) => !priorityIds?.includes(request.id)),
    ];
    const opened = requests?.find((request) => request.id === openId) ?? null;
    const extra = opened ? renderExtra(opened.id) : null;
    const action = opened ? renderAction(opened.id) : null;

    return (
        <>
            <DataTable<ExtraHoursHistoryRequest>
                rows={ordered}
                rowKey={(request) => request.id}
                error={error}
                noun="request"
                pageSize={8}
                minWidth={680}
                onRowClick={(request) => setOpenId(request.id)}
                rowLabel={(request) =>
                    `Open the ${request.totalHours} extra hours request, ${money(request.totalCost)}`
                }
                empty={{
                    title: "No extra-hours requests yet",
                    text: "When your advisor requests extra hours for you, they appear here with their cost and status.",
                }}
                columns={[
                    {
                        key: "submitted",
                        header: "Submitted",
                        width: "16%",
                        nowrap: true,
                        render: (request) => formatDate(request.submittedAt),
                    },
                    {
                        key: "courses",
                        header: "Courses",
                        width: "22%",
                        render: (request) =>
                            request.courses.map((course) => course.courseCode).join(", "),
                    },
                    {
                        key: "total",
                        header: "Total",
                        width: "18%",
                        nowrap: true,
                        render: (request) => (
                            <Text fz="sm" fw={600}>
                                {money(request.totalCost)}
                            </Text>
                        ),
                    },
                    {
                        key: "requestedBy",
                        header: "Requested by",
                        width: "22%",
                        render: (request) => request.requestedBy ?? "—",
                    },
                    {
                        key: "status",
                        header: "Status",
                        width: "22%",
                        // Req 90-93: a request that needs paying shows its payment button
                        // here instead of its badge; every other request shows its status.
                        render: (request) => {
                            const button = renderAction(request.id);
                            // The button pays; it must not also open the card.
                            return button ? (
                                <Group
                                    justify="center"
                                    onClick={(event) => event.stopPropagation()}
                                >
                                    {button}
                                </Group>
                            ) : (
                                <StatusBadges request={request} />
                            );
                        },
                    },
                ]}
            />

            <Modal
                opened={opened !== null}
                onClose={() => setOpenId(null)}
                centered
                radius="lg"
                // One narrow column: the card is only as tall as what the request holds.
                size={540}
                title={
                    opened && (
                        <Group gap={10}>
                            <Text fw={700}>
                                {opened.totalHours} extra hours · {money(opened.totalCost)}
                            </Text>
                            <StatusBadges request={opened} />
                        </Group>
                    )
                }
            >
                {opened && (
                    <Stack gap={18}>
                        {/* The date and advisor are in the table and Req 88 does not ask
                            for the term, so the card starts with the cost. */}
                        {/* Req 88: the cost course by course once approved; before that, the courses. */}
                        <Section title={extra ? "Cost" : "Courses"}>
                            {extra ?? (
                                <Stack gap={6}>
                                    {opened.courses.map((course) => (
                                        <Group
                                            key={course.courseCode}
                                            justify="space-between"
                                            align="flex-start"
                                            gap={12}
                                            wrap="nowrap"
                                        >
                                            <Text fz="sm" style={{ minWidth: 0 }}>
                                                <Text span inherit fw={600}>
                                                    {course.courseCode}
                                                </Text>{" "}
                                                {course.courseName}
                                            </Text>
                                            <Text
                                                fz="sm"
                                                c="dimmed"
                                                style={{ whiteSpace: "nowrap" }}
                                            >
                                                {course.hours}{" "}
                                                {course.hours === 1 ? "hour" : "hours"}
                                            </Text>
                                        </Group>
                                    ))}
                                </Stack>
                            )}
                        </Section>

                        {/* Only when the history below does not already show this note. */}
                        {hasWords(opened.responseNote) &&
                            !opened.history.some((entry) => entry.note === opened.responseNote) && (
                                <Section title="Coordinator's note">
                                    <Text fz="sm" style={{ whiteSpace: "pre-wrap" }}>
                                        {opened.responseNote}
                                    </Text>
                                </Section>
                            )}

                        <Divider />

                        {/* Req 95: the decision and payment history. */}
                        <Section title="History">
                            <CompactHistory request={opened} />
                        </Section>

                        {/* Paying opens its own dialog, so this card closes first. */}
                        {action && (
                            <Group justify="flex-end" onClickCapture={() => setOpenId(null)}>
                                {action}
                            </Group>
                        )}
                    </Stack>
                )}
            </Modal>
        </>
    );
}
