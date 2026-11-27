import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Paper,
    Stack,
    Table,
    Text,
    Textarea,
    Checkbox,
} from "@mantine/core";
import {
    decideExtraHoursRequest,
    reverseExtraHoursRequest,
    getExtraHoursRequestById,
    type CoordinatorExtraHoursRequest,
    type ExtraHoursPerson,
} from "../api/extraHours.ts";
import "../pages/extraHoursRequests.css";
import { useAuth } from "../context/AuthContext.tsx";
import { ExtraHoursHistory } from "./ExtraHoursHistory.tsx";
import { StatusBadge } from "./ui/StatusBadge.tsx";
import { formatDate, termLabel } from "../utils/format.ts";

const money = (amount: number) =>
    `EGP ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = formatDate;
const name = (person: ExtraHoursPerson | string) =>
    typeof person === "string" ? "Unavailable" : person.fullName;

function Field({ label, value }: { label: string; value: string }) {
    return (
        <Box>
            <Text size="xs" c="dimmed" mb={4}>
                {label}
            </Text>
            <Text size="sm" fw={500} style={{ overflowWrap: "anywhere" }}>
                {value}
            </Text>
        </Box>
    );
}

export function ExtraHoursRequestDetails({ requestId }: { requestId: string }) {
    const { user } = useAuth();
    const [request, setRequest] = useState<CoordinatorExtraHoursRequest | null>(null);
    const [loading, setLoading] = useState(Boolean(requestId));
    const [error, setError] = useState<string | null>(null);
    const [decisionError, setDecisionError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [responseNote, setResponseNote] = useState("");
    const [saving, setSaving] = useState<"Approved" | "Rejected" | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [reason, setReason] = useState("");
    const [confirmed, setConfirmed] = useState(false);
    const [reversing, setReversing] = useState(false);
    async function reverse() {
        if (!request) return;
        setReversing(true);
        setDecisionError(null);
        try {
            const result = await reverseExtraHoursRequest(request._id, reason);
            setSuccess(result.message);
            setConfirmed(false);
            setReason("");
            setAttempt((value) => value + 1);
        } catch (err) {
            setDecisionError(err instanceof Error ? err.message : "Reversal failed");
        } finally {
            setReversing(false);
        }
    }

    useEffect(() => {
        if (!requestId) return;
        let cancelled = false;
        async function load() {
            setLoading(true);
            setError(null);
            try {
                const response = await getExtraHoursRequestById(requestId!);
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

    const term = request && typeof request.term !== "string" ? request.term : null;
    return (
        <Box className="extra-hours-details">
            {loading ? (
                <Center py={70}>
                    <Stack align="center">
                        <Loader color="brand" size="sm" />
                        <Text c="dimmed" size="sm">
                            Loading request details…
                        </Text>
                    </Stack>
                </Center>
            ) : error ? (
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
            ) : request ? (
                <Stack gap={18}>
                    {success && (
                        <Alert color="green" role="status">
                            {success}
                        </Alert>
                    )}
                    <Paper withBorder className="request-student-card" p={20}>
                        <Group justify="space-between" gap="md" mb={16}>
                            <Box>
                                <Text fz="xxs" c="dimmed" fw={600} tt="uppercase" mb={5}>
                                    Student
                                </Text>
                                <Text fw={600} fz="lg">
                                    {name(request.student)}
                                </Text>
                            </Box>
                            <StatusBadge status={request.status} />
                        </Group>
                        <div className="extra-hours-details-meta">
                            <Field
                                label="Student ID"
                                value={
                                    typeof request.student === "string"
                                        ? "Unavailable"
                                        : (request.student.student?.studentId ?? "Unavailable")
                                }
                            />
                            <Field label="Requesting advisor" value={name(request.advisor)} />
                            <Field
                                label="Academic term"
                                value={
                                    term?.name ||
                                    (term?.season && term?.academicYear
                                        ? termLabel(term.season, term.academicYear)
                                        : "") ||
                                    "Unavailable"
                                }
                            />
                            <Field label="Submitted" value={date(request.createdAt)} />
                        </div>
                    </Paper>

                    <div className="extra-hours-details-layout">
                        <Stack gap={20} style={{ minWidth: 0 }}>
                            <div className="extra-hours-details-metrics">
                                <Box className="request-hour-metric">
                                    <Text size="xs" c="dimmed" mb={7}>
                                        Extra hours requested
                                    </Text>
                                    <Text fw={700} fz="lg">
                                        +{request.totalHours}
                                        <Text component="span" size="sm" fw={400}>
                                            {" "}
                                            h
                                        </Text>
                                    </Text>
                                </Box>
                                <Box className="request-hour-metric">
                                    <Text size="xs" c="dimmed" mb={7}>
                                        Standard allowance
                                    </Text>
                                    <Text fw={600} fz="lg">
                                        {request.eligibilityChecks.allowance}
                                        <Text component="span" size="sm" c="dimmed" fw={400}>
                                            {" "}
                                            h
                                        </Text>
                                    </Text>
                                </Box>
                                <Box className="request-hour-metric">
                                    <Text size="xs" c="dimmed" mb={7}>
                                        Proposed total
                                    </Text>
                                    <Text fw={600} fz="lg">
                                        {request.eligibilityChecks.totalAfterRequest}
                                        <Text component="span" size="sm" c="dimmed" fw={400}>
                                            {" "}
                                            h
                                        </Text>
                                    </Text>
                                </Box>
                            </div>
                            <Paper withBorder p={20} className="request-cost-card">
                                <Text fw={600} mb={16}>
                                    Courses & cost breakdown
                                </Text>
                                <Table.ScrollContainer minWidth={640}>
                                    <Table verticalSpacing={12} horizontalSpacing={14}>
                                        <Table.Thead>
                                            <Table.Tr>
                                                <Table.Th>Course</Table.Th>
                                                <Table.Th>Credit hours</Table.Th>
                                                <Table.Th>Extra hours</Table.Th>
                                                <Table.Th>Price / hour</Table.Th>
                                                <Table.Th>Subtotal</Table.Th>
                                            </Table.Tr>
                                        </Table.Thead>
                                        <Table.Tbody>
                                            {request.courses.map((line, index) => {
                                                const course =
                                                    typeof line.course === "string"
                                                        ? null
                                                        : line.course;
                                                return (
                                                    <Table.Tr
                                                        key={`${course?._id ?? line.course}-${index}`}
                                                    >
                                                        <Table.Td>
                                                            <Text size="sm" fw={600}>
                                                                {course?.courseCode ??
                                                                    "Unavailable course"}
                                                            </Text>
                                                            <Text size="xs" c="dimmed" mt={3}>
                                                                {course?.courseName}
                                                            </Text>
                                                            <Badge
                                                                color={
                                                                    line.isRepeated
                                                                        ? "orange"
                                                                        : "brand"
                                                                }
                                                                variant="light"
                                                                size="xs"
                                                                tt="none"
                                                                mt={7}
                                                            >
                                                                {line.isRepeated
                                                                    ? "Repeated"
                                                                    : "New"}
                                                            </Badge>
                                                        </Table.Td>
                                                        <Table.Td>
                                                            {course?.creditHours ?? "—"}
                                                        </Table.Td>
                                                        <Table.Td>
                                                            <Text fw={600} size="sm">
                                                                {line.hours}
                                                            </Text>
                                                        </Table.Td>
                                                        <Table.Td style={{ whiteSpace: "nowrap" }}>
                                                            {money(line.pricePerHour)}
                                                        </Table.Td>
                                                        <Table.Td>
                                                            <Text
                                                                fw={600}
                                                                size="sm"
                                                                style={{ whiteSpace: "nowrap" }}
                                                            >
                                                                {money(line.subtotal)}
                                                            </Text>
                                                        </Table.Td>
                                                    </Table.Tr>
                                                );
                                            })}
                                        </Table.Tbody>
                                    </Table>
                                </Table.ScrollContainer>
                                <Group justify="space-between" className="request-cost-total">
                                    <Text fw={500} size="sm">
                                        Total requested cost
                                    </Text>
                                    <Text fw={700} fz="lg">
                                        {money(request.totalCost)}
                                    </Text>
                                </Group>
                            </Paper>
                            <Paper withBorder p={16} className="request-eligibility">
                                <Group justify="space-between" mb={8}>
                                    <Text fw={600} size="sm">
                                        Eligibility review
                                    </Text>
                                    <Badge
                                        color={request.eligibilityChecks.passed ? "green" : "red"}
                                        variant="light"
                                        tt="none"
                                    >
                                        {request.eligibilityChecks.passed
                                            ? "Checks passed"
                                            : "Checks failed"}
                                    </Badge>
                                </Group>
                                <Text size="sm" c="dimmed">
                                    {request.eligibilityChecks.graduatingWithinYear
                                        ? "Projected to graduate within one year: maximum 34 total hours."
                                        : "Graduation within one year is not established: standard allowance + 3 hours, capped at 34."}
                                </Text>
                            </Paper>
                        </Stack>
                        <div className="extra-hours-details-summary">
                            {request.status === "Pending" && user?.role === "Coordinator" && (
                                <Paper withBorder p={20}>
                                    <Text fw={600} mb={8}>
                                        Coordinator decision
                                    </Text>
                                    <Stack gap={16}>
                                        <Text size="sm" c="dimmed">
                                            Review the requested hours and costs, then record your
                                            decision.
                                        </Text>
                                        {decisionError && (
                                            <Alert color="red">{decisionError}</Alert>
                                        )}
                                        <Textarea
                                            label="Response note"
                                            description="Required for either decision."
                                            placeholder="Explain your decision…"
                                            autosize
                                            minRows={4}
                                            maxRows={8}
                                            radius="md"
                                            value={responseNote}
                                            onChange={(event) =>
                                                setResponseNote(event.currentTarget.value)
                                            }
                                            required
                                            disabled={Boolean(saving)}
                                        />
                                        <Button
                                            fullWidth
                                            radius="md"
                                            color="brand"
                                            loading={saving === "Approved"}
                                            disabled={
                                                !responseNote.trim() ||
                                                Boolean(saving) ||
                                                !request.eligibilityChecks.passed
                                            }
                                            onClick={() => void decide("Approved")}
                                        >
                                            Approve request
                                        </Button>
                                        <Button
                                            fullWidth
                                            radius="md"
                                            color="red"
                                            variant="light"
                                            loading={saving === "Rejected"}
                                            disabled={!responseNote.trim() || Boolean(saving)}
                                            onClick={() => void decide("Rejected")}
                                        >
                                            Reject request
                                        </Button>
                                        <Text size="xs" c="dimmed">
                                            Approval grants permission. Payment or confirmed
                                            deferral is required before activation.
                                        </Text>
                                    </Stack>
                                </Paper>
                            )}
                        </div>
                        <Paper withBorder p={16}>
                            <Text fw={600} size="sm" mb={12}>
                                Decision & payment history
                            </Text>
                            <ExtraHoursHistory
                                requestId={request._id}
                                refreshKey={request.updatedAt}
                            />
                        </Paper>
                        {(request.reversal?.reversedAt ||
                            (request.status === "Approved" &&
                                ["Paid", "Deferred to Next Installment"].includes(
                                    request.settlementStatus ?? "",
                                ))) && (
                            <Paper withBorder p={20} className="request-cancellation">
                                <Text
                                    fw={600}
                                    mb={12}
                                    c={request.reversal?.reversedAt ? undefined : "red.8"}
                                >
                                    {request.reversal?.reversedAt
                                        ? "Cancellation details"
                                        : "Cancel approved request"}
                                </Text>
                                {request.reversal?.reversedAt ? (
                                    <Alert color="brand" title={request.reversal.kind}>
                                        {money(request.reversal.amountCents / 100)} ·{" "}
                                        {date(request.reversal.reversedAt)}
                                        <Text size="sm">{request.reversal.reason}</Text>
                                    </Alert>
                                ) : (
                                    request.status === "Approved" &&
                                    ["Paid", "Deferred to Next Installment"].includes(
                                        request.settlementStatus ?? "",
                                    ) && (
                                        <Stack>
                                            <Text size="sm">
                                                Cancel this request and revoke its extra hours and
                                                unprocessed course additions. Processed schedules
                                                are ineligible.
                                            </Text>
                                            <Textarea
                                                label="Cancellation reason"
                                                autosize
                                                minRows={2}
                                                maxRows={5}
                                                value={reason}
                                                onChange={(event) =>
                                                    setReason(event.currentTarget.value)
                                                }
                                                maxLength={1000}
                                                required
                                                disabled={reversing}
                                            />
                                            <Checkbox
                                                label={
                                                    request.settlementStatus === "Paid"
                                                        ? `Confirm cancellation and refund ${money(request.totalCost)} to the student's wallet.`
                                                        : `Confirm cancellation and remove ${money(request.totalCost)} from the unpaid installment. No wallet credit.`
                                                }
                                                checked={confirmed}
                                                onChange={(event) =>
                                                    setConfirmed(event.currentTarget.checked)
                                                }
                                                disabled={reversing}
                                            />
                                            {decisionError && (
                                                <Alert color="red">{decisionError}</Alert>
                                            )}
                                            <Button
                                                color="red"
                                                variant="light"
                                                loading={reversing}
                                                disabled={!reason.trim() || !confirmed}
                                                size="sm"
                                                style={{ alignSelf: "flex-start" }}
                                                onClick={() => void reverse()}
                                            >
                                                {request.settlementStatus === "Paid"
                                                    ? "Cancel request & refund to wallet"
                                                    : "Cancel request & deferred charge"}
                                            </Button>
                                        </Stack>
                                    )
                                )}
                            </Paper>
                        )}
                    </div>
                </Stack>
            ) : null}
        </Box>
    );
}
