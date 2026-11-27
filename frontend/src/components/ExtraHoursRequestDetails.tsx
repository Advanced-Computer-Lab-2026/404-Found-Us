import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Checkbox,
    Group,
    Loader,
    Modal,
    Stack,
    Table,
    Text,
    Textarea,
    Timeline,
} from "@mantine/core";
import { IconCheck, IconHistory, IconX } from "@tabler/icons-react";
import {
    decideExtraHoursRequest,
    reverseExtraHoursRequest,
    getExtraHoursHistory,
    getExtraHoursRequestById,
    type CoordinatorExtraHoursRequest,
    type ExtraHoursHistoryRequest,
    type ExtraHoursPerson,
} from "../api/extraHours.ts";
import "../pages/extraHoursRequests.css";
import { useAuth } from "../context/AuthContext.tsx";
import { StatusBadge } from "./ui/StatusBadge.tsx";
import { formatDate, formatDateTime, termLabel } from "../utils/format.ts";

const money = (amount: number) =>
    `EGP ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const name = (person: ExtraHoursPerson | string) =>
    typeof person === "string" ? "Unavailable" : person.fullName;

/** Req 83: the most hours any student may reach with extra hours. */
const MAX_TOTAL_HOURS = 34;
/** Settlements that mean the student has paid or confirmed the deferral. */
const SETTLED = ["Paid", "Deferred to Next Installment"];

/** One line of the activity timeline. */
interface Activity {
    at: string;
    title: string;
    by: string | null;
    note: string | null;
    color: string;
}

const EVENT_COLOR: Record<string, string> = {
    Approved: "green",
    Rejected: "red",
    "Awaiting Payment Choice": "yellow",
    Paid: "green",
    "Deferred to Next Installment": "blue",
    Failed: "red",
    Cancelled: "gray",
    Refunded: "gray",
};

const EVENT_TITLE: Record<string, string> = {
    Approved: "Coordinator approved",
    Rejected: "Coordinator rejected",
    "Awaiting Payment Choice": "Waiting for the student to choose how to pay",
    Paid: "Student paid",
    "Deferred to Next Installment": "Student chose to defer to the next installment",
    Failed: "Payment failed",
    Cancelled: "Request cancelled",
    Refunded: "Refunded",
};

/**
 * Req 95: the request's history as one timeline: submitted, every decision and
 * payment step the server records (with who did it), and when the hours became active.
 */
function activitiesOf(
    request: CoordinatorExtraHoursRequest,
    history: ExtraHoursHistoryRequest | null,
): Activity[] {
    const list: Activity[] = [
        {
            at: request.createdAt,
            title: "Request submitted",
            by: name(request.advisor),
            note: null,
            color: "brand",
        },
    ];
    for (const entry of history?.history ?? []) {
        list.push({
            at: entry.at,
            title: EVENT_TITLE[entry.event] ?? entry.event,
            by: entry.by?.fullName ?? null,
            note: entry.note && /[\p{L}\p{N}]/u.test(entry.note) ? entry.note : null,
            color: EVENT_COLOR[entry.event] ?? "gray",
        });
    }
    if (request.activatedAt) {
        list.push({
            at: request.activatedAt,
            title: "Extra hours activated",
            by: null,
            note: null,
            color: "green",
        });
    }
    return list.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

export function ExtraHoursRequestDetails({ requestId }: { requestId: string }) {
    const { user } = useAuth();
    const [request, setRequest] = useState<CoordinatorExtraHoursRequest | null>(null);
    const [history, setHistory] = useState<ExtraHoursHistoryRequest | null>(null);
    const [loading, setLoading] = useState(Boolean(requestId));
    const [error, setError] = useState<string | null>(null);
    const [decisionError, setDecisionError] = useState<string | null>(null);
    const [reversalError, setReversalError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [responseNote, setResponseNote] = useState("");
    const [saving, setSaving] = useState<"Approved" | "Rejected" | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [reverseOpen, setReverseOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [reason, setReason] = useState("");
    const [confirmed, setConfirmed] = useState(false);
    const [reversing, setReversing] = useState(false);

    useEffect(() => {
        if (!requestId) return;
        let cancelled = false;
        async function load() {
            setLoading(true);
            setError(null);
            try {
                const response = await getExtraHoursRequestById(requestId);
                if (!cancelled) setRequest(response.request);
            } catch (err) {
                if (!cancelled)
                    setError(
                        err instanceof Error ? err.message : "Unable to load request details.",
                    );
            } finally {
                if (!cancelled) setLoading(false);
            }
        }
        void load();
        return () => {
            cancelled = true;
        };
    }, [requestId, attempt]);

    // Req 95: loaded again whenever the request changes (a decision or a reversal).
    const updatedAt = request?.updatedAt;
    useEffect(() => {
        if (!requestId || !updatedAt) return;
        let cancelled = false;
        getExtraHoursHistory({ requestId })
            .then((result) => {
                if (!cancelled) setHistory(result.requests[0] ?? null);
            })
            .catch(() => {
                if (!cancelled) setHistory(null);
            });
        return () => {
            cancelled = true;
        };
    }, [requestId, updatedAt]);

    // Req 87: approve or reject, with a response note.
    async function decide(decision: "Approved" | "Rejected") {
        if (!request || request.status !== "Pending" || saving) return;
        if (!responseNote.trim()) {
            setDecisionError("Enter a response note before making a decision.");
            return;
        }
        setSaving(decision);
        setDecisionError(null);
        setSuccess(null);
        try {
            const response = await decideExtraHoursRequest(request._id, {
                decision,
                responseNote: responseNote.trim(),
            });
            setRequest(response.request);
            setResponseNote("");
            setSuccess(
                decision === "Approved"
                    ? "Request approved. Settlement is required before these hours can become active."
                    : "Request rejected. The draft allowance is unchanged.",
            );
        } catch (err) {
            setDecisionError(err instanceof Error ? err.message : "Unable to save the decision.");
        } finally {
            setSaving(null);
        }
    }

    // Req 102: cancel the request and refund or cancel its settlement.
    async function reverse() {
        if (!request) return;
        setReversing(true);
        setReversalError(null);
        try {
            const result = await reverseExtraHoursRequest(request._id, reason.trim());
            setSuccess(result.message);
            setReverseOpen(false);
            setConfirmed(false);
            setReason("");
            setAttempt((value) => value + 1);
        } catch (err) {
            setReversalError(err instanceof Error ? err.message : "Reversal failed");
        } finally {
            setReversing(false);
        }
    }

    if (loading && !request) {
        return (
            <Center py={70}>
                <Stack align="center">
                    <Loader color="brand" size="sm" />
                    <Text c="dimmed" size="sm">
                        Loading request details…
                    </Text>
                </Stack>
            </Center>
        );
    }
    if (error) {
        return (
            <Alert color="red" title="Unable to load request">
                <Text size="sm">{error}</Text>
                <Button
                    size="compact-sm"
                    variant="light"
                    color="red"
                    mt="sm"
                    onClick={() => setAttempt((value) => value + 1)}
                >
                    Try again
                </Button>
            </Alert>
        );
    }
    if (!request) return null;

    const student = typeof request.student === "string" ? null : request.student;
    const profile = student?.student;
    const term = typeof request.term !== "string" ? request.term : null;
    const termName =
        term?.name ||
        (term?.season && term?.academicYear ? termLabel(term.season, term.academicYear) : "") ||
        "Unavailable";
    const checks = request.eligibilityChecks;
    // Req 83 and 60: the same limit the server applied when the advisor submitted.
    const bachelor = request.purpose === "Bachelor Accompanying Courses";
    const limit =
        bachelor || checks.graduatingWithinYear
            ? MAX_TOTAL_HOURS
            : Math.min(checks.allowance + 3, MAX_TOTAL_HOURS);
    const withinLimit = checks.totalAfterRequest <= limit;
    const canDecide = request.status === "Pending" && user?.role === "Coordinator";
    const reversed = Boolean(request.reversal?.reversedAt);
    const canReverse =
        !reversed &&
        request.status === "Approved" &&
        SETTLED.includes(request.settlementStatus ?? "");
    const paid = request.settlementStatus === "Paid";
    const decider = [...(history?.history ?? [])]
        .reverse()
        .find((entry) => entry.event === "Approved" || entry.event === "Rejected")?.by;
    const activities = activitiesOf(request, history);

    return (
        <Box className="extra-hours-details">
            <Stack gap={24}>
                {success && (
                    <Alert
                        color="green"
                        role="status"
                        withCloseButton
                        onClose={() => setSuccess(null)}
                    >
                        {success}
                    </Alert>
                )}

                {/* Header: Req 84's student, requesting Advisor, submission date, term and statuses */}
                <header className="ehr-header">
                    <div className="ehr-header-text">
                        <Text fz={22} fw={700} lh={1.3}>
                            {name(request.student)}
                            {profile?.studentId && (
                                <Text span fz="md" c="dimmed" fw={400}>
                                    {" "}
                                    ({profile.studentId})
                                </Text>
                            )}
                            {profile?.major && (
                                <Text span fz="md" c="dimmed" fw={400}>
                                    {" "}
                                    · {profile.major}
                                    {profile.currentSemester != null &&
                                        `, Sem ${profile.currentSemester}`}
                                </Text>
                            )}
                        </Text>
                        <Text fz="sm" c="dimmed">
                            Requested by {name(request.advisor)} on {formatDate(request.createdAt)}{" "}
                            · Term: {termName}
                        </Text>
                        <Group gap={6} mt={8}>
                            <StatusBadge status={request.status} />
                            {request.settlementStatus && (
                                <StatusBadge status={request.settlementStatus} />
                            )}
                            <Badge
                                variant="light"
                                color={checks.passed ? "green" : "red"}
                                tt="none"
                                leftSection={
                                    checks.passed ? <IconCheck size={12} /> : <IconX size={12} />
                                }
                            >
                                {checks.passed ? "Eligibility passed" : "Eligibility failed"}
                            </Badge>
                        </Group>
                    </div>

                    {/* Req 95: the history opens in its own card, so it takes no room here */}
                    <Button
                        variant="default"
                        leftSection={<IconHistory size={16} />}
                        onClick={() => setHistoryOpen(true)}
                    >
                        Activity history ({activities.length})
                    </Button>
                </header>

                {reversed && request.reversal && (
                    <Alert color="gray" title={request.reversal.kind}>
                        {money(request.reversal.amountCents / 100)} ·{" "}
                        {formatDate(request.reversal.reversedAt)}
                        {request.reversal.reason && <Text fz="sm">{request.reversal.reason}</Text>}
                    </Alert>
                )}

                {/* The "what" (70%) beside the "do" (30%) */}
                <div className="ehr-split">
                    <section aria-label="Requested extra hours" className="ehr-main">
                        <Text component="h3" fw={600} fz="md" m={0} mb={8}>
                            Requested extra hours
                        </Text>
                        {/* Req 84: requested courses and hours, with the itemized cost.
                            One fact per column; the total sits under the columns it adds up. */}
                        <Table.ScrollContainer minWidth={560}>
                            <Table
                                className="ehr-table"
                                verticalSpacing={10}
                                horizontalSpacing={10}
                            >
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Course</Table.Th>
                                        <Table.Th>Taken before?</Table.Th>
                                        <Table.Th>Hours</Table.Th>
                                        <Table.Th>Price per hour</Table.Th>
                                        <Table.Th>Subtotal</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {request.courses.map((line, index) => {
                                        const course =
                                            typeof line.course === "string" ? null : line.course;
                                        return (
                                            <Table.Tr
                                                key={`${course?._id ?? line.course}-${index}`}
                                            >
                                                <Table.Td>
                                                    <Text fz="sm" fw={600}>
                                                        {course?.courseName ?? "Unavailable course"}
                                                    </Text>
                                                    <Text fz="xs" c="dimmed" ff="monospace">
                                                        {course?.courseCode}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td>
                                                    {line.isRepeated ? "Yes, repeated" : "No, new"}
                                                </Table.Td>
                                                <Table.Td>{line.hours}</Table.Td>
                                                <Table.Td>{money(line.pricePerHour)}</Table.Td>
                                                <Table.Td>{money(line.subtotal)}</Table.Td>
                                            </Table.Tr>
                                        );
                                    })}
                                </Table.Tbody>
                                <Table.Tfoot>
                                    <Table.Tr>
                                        <Table.Td>Total</Table.Td>
                                        <Table.Td />
                                        <Table.Td>{request.totalHours}</Table.Td>
                                        <Table.Td />
                                        <Table.Td>{money(request.totalCost)}</Table.Td>
                                    </Table.Tr>
                                </Table.Tfoot>
                            </Table>
                        </Table.ScrollContainer>

                        {/* Req 83 and 84: the eligibility checks, each as a plain sentence */}
                        <Text component="h3" fw={600} fz="md" m={0} mt={24} mb={8}>
                            Eligibility checks
                        </Text>
                        <ul className="ehr-checks">
                            <li data-ok={withinLimit || undefined}>
                                {withinLimit ? <IconCheck size={16} /> : <IconX size={16} />}
                                <div>
                                    <Text fz="sm" fw={600}>
                                        {withinLimit
                                            ? "Within the credit-hour limit"
                                            : "Over the credit-hour limit"}
                                    </Text>
                                    <Text fz="sm" c="dimmed">
                                        With this request the student takes{" "}
                                        <b>{checks.totalAfterRequest} credit hours</b>. The most
                                        they may take is <b>{limit}</b>:{" "}
                                        {bachelor
                                            ? "students taking the bachelor project may go up to 34."
                                            : checks.graduatingWithinYear
                                              ? "students graduating within a year may go up to 34."
                                              : `their standard ${checks.allowance} plus up to 3 extra.`}
                                    </Text>
                                </div>
                            </li>
                            <li data-ok={checks.passed || undefined}>
                                {checks.passed ? <IconCheck size={16} /> : <IconX size={16} />}
                                <div>
                                    <Text fz="sm" fw={600}>
                                        {checks.passed
                                            ? "Not on probation"
                                            : "Probation not ruled out"}
                                    </Text>
                                    <Text fz="sm" c="dimmed">
                                        Students on probation cannot receive extra hours.
                                    </Text>
                                </div>
                            </li>
                        </ul>
                    </section>

                    {/* Req 87: the decision while pending; its record afterwards. The title
                        sits above the card, like the table's, so the card starts level with it. */}
                    <div className="ehr-side-col">
                        <Text component="h3" fw={600} fz="md" m={0} mb={8}>
                            {canDecide ? "Decision" : "Decision record"}
                        </Text>
                        <aside className="ehr-side" aria-label="Decision">
                            {canDecide ? (
                                <Stack gap={10}>
                                    {decisionError && <Alert color="red">{decisionError}</Alert>}
                                    <Textarea
                                        label="Response note (required)"
                                        placeholder="Explain your decision…"
                                        autosize
                                        minRows={3}
                                        maxRows={8}
                                        value={responseNote}
                                        onChange={(event) =>
                                            setResponseNote(event.currentTarget.value)
                                        }
                                        required
                                        disabled={Boolean(saving)}
                                    />
                                    <div className="ehr-decision-actions">
                                        <Button
                                            loading={saving === "Approved"}
                                            disabled={
                                                !responseNote.trim() ||
                                                Boolean(saving) ||
                                                !checks.passed
                                            }
                                            onClick={() => void decide("Approved")}
                                        >
                                            Approve
                                        </Button>
                                        <Button
                                            color="red"
                                            variant="light"
                                            loading={saving === "Rejected"}
                                            disabled={!responseNote.trim() || Boolean(saving)}
                                            onClick={() => void decide("Rejected")}
                                        >
                                            Reject
                                        </Button>
                                    </div>
                                    <Text fz="xs" c="dimmed">
                                        {checks.passed
                                            ? "Approval allows the student to settle the cost. The hours become active only after payment or a confirmed deferral."
                                            : "The eligibility checks failed, so this request can only be rejected."}
                                    </Text>
                                </Stack>
                            ) : (
                                <Stack gap={10}>
                                    {request.status === "Pending" ? (
                                        <Text fz="sm" c="dimmed">
                                            Not decided yet. Only the Coordinator can approve or
                                            reject this request.
                                        </Text>
                                    ) : request.status === "Withdrawn" ? (
                                        <Text fz="sm" c="dimmed">
                                            The advisor withdrew the request before a decision.
                                        </Text>
                                    ) : (
                                        <>
                                            <Text fz="sm">
                                                <b>
                                                    {request.status === "Rejected"
                                                        ? "Rejected"
                                                        : "Approved"}
                                                </b>{" "}
                                                by {decider?.fullName ?? "the Coordinator"}
                                                {request.decidedAt &&
                                                    ` on ${formatDate(request.decidedAt)}`}
                                            </Text>
                                            {/* A note with no letters or digits, such as ".", says nothing */}
                                            {request.responseNote &&
                                            /[\p{L}\p{N}]/u.test(request.responseNote) ? (
                                                <blockquote className="ehr-quote">
                                                    {request.responseNote}
                                                </blockquote>
                                            ) : (
                                                <Text fz="sm" c="dimmed">
                                                    No response note.
                                                </Text>
                                            )}
                                        </>
                                    )}
                                </Stack>
                            )}
                        </aside>
                    </div>
                </div>

                {/* Req 102: last on the page, across it, and folded until it is meant */}
                {canReverse && (
                    <section className="ehr-danger" aria-label="Cancel request">
                        <div className="ehr-danger-head">
                            <div>
                                <Text fw={600} fz="sm" c="red.8">
                                    {paid
                                        ? "Cancel request & refund to wallet"
                                        : "Cancel request & remove deferred charge"}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    {paid
                                        ? `Credits ${money(request.totalCost)} to the student's wallet.`
                                        : `Removes ${money(request.totalCost)} from the next installment, with no wallet credit.`}{" "}
                                    Revokes the extra hours and unprocessed course additions.
                                    Processed schedules are not eligible.
                                </Text>
                            </div>
                            {!reverseOpen && (
                                <Button
                                    color="red"
                                    variant="outline"
                                    onClick={() => setReverseOpen(true)}
                                >
                                    {paid ? "Cancel & refund" : "Cancel charge"}
                                </Button>
                            )}
                        </div>
                        {reverseOpen && (
                            <Stack gap={10} mt={14} maw={560}>
                                <Textarea
                                    label="Reason"
                                    autosize
                                    minRows={2}
                                    maxRows={5}
                                    value={reason}
                                    onChange={(event) => setReason(event.currentTarget.value)}
                                    maxLength={1000}
                                    required
                                    disabled={reversing}
                                />
                                <Checkbox
                                    label={
                                        paid
                                            ? `I confirm refunding ${money(request.totalCost)} to the wallet`
                                            : `I confirm removing ${money(request.totalCost)} from the installment`
                                    }
                                    checked={confirmed}
                                    onChange={(event) => setConfirmed(event.currentTarget.checked)}
                                    disabled={reversing}
                                />
                                {reversalError && <Alert color="red">{reversalError}</Alert>}
                                <Group gap={8}>
                                    <Button
                                        color="red"
                                        loading={reversing}
                                        disabled={!reason.trim() || !confirmed}
                                        onClick={() => void reverse()}
                                    >
                                        {paid
                                            ? "Cancel request & refund"
                                            : "Cancel request & charge"}
                                    </Button>
                                    <Button
                                        variant="default"
                                        disabled={reversing}
                                        onClick={() => {
                                            setReverseOpen(false);
                                            setReversalError(null);
                                        }}
                                    >
                                        Keep request
                                    </Button>
                                </Group>
                            </Stack>
                        )}
                    </section>
                )}
            </Stack>

            {/* Req 95: the activity history, oldest first */}
            <Modal
                opened={historyOpen}
                onClose={() => setHistoryOpen(false)}
                title="Activity history"
                size={560}
                centered
            >
                <Timeline bulletSize={14} lineWidth={2} className="ehr-timeline">
                    {activities.map((activity, index) => (
                        <Timeline.Item
                            key={`${activity.at}-${index}`}
                            color={activity.color}
                            title={
                                <Text fz="sm" fw={600}>
                                    {activity.title}
                                    {activity.by && (
                                        <Text span fz="sm" fw={400} c="dimmed">
                                            {" "}
                                            by {activity.by}
                                        </Text>
                                    )}
                                </Text>
                            }
                        >
                            <Text fz="xs" c="dimmed">
                                {formatDateTime(activity.at)}
                            </Text>
                            {activity.note && (
                                <Text fz="sm" mt={4} className="ehr-timeline-note">
                                    {activity.note}
                                </Text>
                            )}
                        </Timeline.Item>
                    ))}
                </Timeline>
            </Modal>
        </Box>
    );
}
