import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Divider, Group, Modal, Stack, Text } from "@mantine/core";
import { getExtraHoursHistory, type ExtraHoursHistoryRequest } from "../api/extraHours.ts";
import { formatDate } from "../utils/format.ts";
import { DataTable } from "./ui/DataTable.tsx";
import "./RequestTimeline.css";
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
 * Req 95: the decision and payment history as a compact timeline: a neutral rail
 * with one coloured dot per event, the same rail and marker the staff pages use
 * (RequestTimeline) at the size this popup allows. Each event reads top down:
 * what happened, then when and who, then the note under it.
 */
function CompactHistory({ request }: { request: ExtraHoursHistoryRequest }) {
    if (request.history.length === 0) {
        return (
            <Text fz="sm" c="dimmed">
                No decision yet.
            </Text>
        );
    }
    return (
        <ol className="compact-timeline" aria-label="Decision and payment history">
            {request.history.map((entry, index) => {
                const color = EVENT_COLORS[entry.event] ?? "gray";
                // `note` carries two different things: the words whoever decided the
                // request wrote (the same text as the request's responseNote), and on
                // every other event a description of what happened. Only the first is
                // somebody's note, so only that one is attributed.
                const written =
                    hasWords(request.responseNote) && entry.note === request.responseNote;
                return (
                    <li className="compact-timeline-event" key={`${entry.at}-${index}`}>
                        <span
                            className="compact-timeline-dot"
                            style={{ background: `var(--mantine-color-${color}-6)` }}
                            aria-hidden="true"
                        />
                        <div style={{ minWidth: 0 }}>
                            <Text fz="sm" fw={600} lh={1.4}>
                                {entry.event}
                            </Text>
                            <Text fz="xs" c="dimmed" lh={1.4} style={NUMBERS}>
                                {formatDate(entry.at)}
                                {entry.by ? ` · ${entry.by.fullName}` : ""}
                            </Text>
                            {hasWords(entry.note) && (
                                <Text fz="xs" lh={1.45} mt={5} className="compact-timeline-note">
                                    {written && (
                                        <Text span inherit c="dimmed" fw={600}>
                                            {entry.by ? `${entry.by.role}'s note: ` : "Note: "}
                                        </Text>
                                    )}
                                    {entry.note}
                                </Text>
                            )}
                        </div>
                    </li>
                );
            })}
        </ol>
    );
}

/** Amounts line up on their right edge, digit under digit. */
const NUMBERS = { fontVariantNumeric: "tabular-nums" } as const;

const money = (amount: number) =>
    `EGP ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A titled part of the request's card: a small heading, then its content, no box. */
function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <Stack gap={10}>
            <Text fz="md" fw={700}>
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

    // Only approved requests: those are what the student pays for. Requests waiting
    // for a payment choice first, then the rest in server order (newest first).
    const approved = requests?.filter((request) => request.status === "Approved") ?? null;
    const ordered = approved && [
        ...approved.filter((request) => priorityIds?.includes(request.id)),
        ...approved.filter((request) => !priorityIds?.includes(request.id)),
    ];
    const subtotals = (ordered ?? []).map((request) => request.totalCost);
    const total = subtotals.reduce((sum, value) => sum + value, 0);
    const opened = requests?.find((request) => request.id === openId) ?? null;
    const extra = opened ? renderExtra(opened.id) : null;
    const action = opened ? renderAction(opened.id) : null;

    return (
        <>
            <Text fz="md" fw={600} mb={10}>
                Approved extra-hours requests
            </Text>
            <DataTable<ExtraHoursHistoryRequest>
                rows={ordered}
                rowKey={(request) => request.id}
                error={error}
                noun="request"
                pageSize={8}
                minWidth={680}
                onRowClick={(request) => setOpenId(request.id)}
                // The last row: the subtotals added up, after a firm line.
                totals={
                    subtotals.length > 0
                        ? {
                              course: (
                                  <Text fz="md" fw={700} c="brand.9">
                                      Total
                                  </Text>
                              ),
                              subtotal: (
                                  <Stack gap={0} align="flex-end">
                                      {subtotals.length > 1 && (
                                          <Text fz="xs" c="dimmed" ta="right" style={NUMBERS}>
                                              {subtotals
                                                  .map((value) =>
                                                      value.toLocaleString(undefined, {
                                                          minimumFractionDigits: 2,
                                                          maximumFractionDigits: 2,
                                                      }),
                                                  )
                                                  .join(" + ")}{" "}
                                              =
                                          </Text>
                                      )}
                                      <Text fz="lg" fw={800} c="brand.9" ta="right" style={NUMBERS}>
                                          {money(total)}
                                      </Text>
                                  </Stack>
                              ),
                          }
                        : undefined
                }
                rowLabel={(request) =>
                    `Open the ${request.totalHours} extra hours request, ${money(request.totalCost)}`
                }
                empty={{
                    title: "No approved extra-hours requests",
                    text: "Once extra hours are approved for you, they appear here with their cost and status.",
                }}
                columns={[
                    {
                        key: "course",
                        header: "Course",
                        width: "26%",
                        render: (request) => (
                            <Stack gap={0}>
                                {request.courses.map((course) => (
                                    <Text key={course.courseCode} fz="sm" lh={1.35}>
                                        <Text span inherit fw={600}>
                                            {course.courseName || course.courseCode}
                                        </Text>
                                        <Text span inherit c="dimmed">
                                            {" "}
                                            · {course.courseCode}
                                        </Text>
                                    </Text>
                                ))}
                            </Stack>
                        ),
                    },
                    {
                        key: "submitted",
                        header: "Submitted",
                        width: "13%",
                        nowrap: true,
                        render: (request) => formatDate(request.submittedAt),
                    },
                    {
                        key: "status",
                        header: "Status",
                        width: "19%",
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
                    // The last three read as one sum: hours × price per hour = subtotal.
                    {
                        key: "hours",
                        header: "Credit hours",
                        width: "12%",
                        nowrap: true,
                        render: (request) => <Text fz="sm">{request.totalHours}</Text>,
                    },
                    {
                        key: "price",
                        header: "× Price per hour",
                        width: "15%",
                        nowrap: true,
                        render: (request) => {
                            const prices = new Set(
                                request.courses.map((course) => course.pricePerHour ?? null),
                            );
                            const single = prices.size === 1 ? [...prices][0] : null;
                            const price =
                                single ??
                                (request.totalHours ? request.totalCost / request.totalHours : 0);
                            return (
                                <Text fz="sm">
                                    <Text span inherit c="dimmed" mr={4}>
                                        ×
                                    </Text>
                                    {money(price)}
                                </Text>
                            );
                        },
                    },
                    {
                        key: "subtotal",
                        header: "= Subtotal",
                        width: "15%",
                        nowrap: true,
                        render: (request) => (
                            <Text fz="sm" fw={700} ta="right" style={NUMBERS}>
                                <Text span inherit c="dimmed" fw={400} mr={4}>
                                    =
                                </Text>
                                {money(request.totalCost)}
                            </Text>
                        ),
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
                // The courses the request is for; the hours and the cost are the
                // sum written out under "Cost", so the title does not repeat them.
                title={
                    opened && (
                        <Stack gap={8} align="flex-start">
                            <Text fw={700} style={{ minWidth: 0 }}>
                                {opened.courses.map((course, index) => (
                                    <Fragment key={course.courseCode}>
                                        {index > 0 && ", "}
                                        {course.courseName || course.courseCode}
                                        {course.courseName && (
                                            <Text span inherit fw={400} c="dimmed">
                                                {" "}
                                                · {course.courseCode}
                                            </Text>
                                        )}
                                    </Fragment>
                                ))}
                            </Text>
                            <StatusBadges request={opened} />
                        </Stack>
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
