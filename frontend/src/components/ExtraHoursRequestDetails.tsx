import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Modal,
    Paper,
    Stack,
    Table,
    Text,
    Textarea,
    Checkbox,
} from "@mantine/core";
import {
    EXTRA_HOURS_STATUS_BADGES,
    decideExtraHoursRequest,
    reverseExtraHoursRequest,
    getExtraHoursRequestById,
    type CoordinatorExtraHoursRequest,
    type ExtraHoursPerson,
} from "../api/extraHours.ts";
import "../pages/extraHoursRequests.css";
import { useAuth } from "../context/AuthContext.tsx";
import { ExtraHoursHistory } from "./ExtraHoursHistory.tsx";

const money = (amount: number) =>
    `EGP ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (value?: string) =>
    value
        ? new Date(value).toLocaleDateString(undefined, {
              day: "numeric",
              month: "short",
              year: "numeric",
          })
        : "Not decided";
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

export function ExtraHoursRequestDetails({
    requestId,
    onClose,
    onDecisionSaved,
}: {
    requestId: string | null;
    onClose: () => void;
    onDecisionSaved: () => void;
}) {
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
            onDecisionSaved();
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
            onDecisionSaved();
        } catch (err) {
            setDecisionError(err instanceof Error ? err.message : "Unable to save the decision.");
        } finally {
            setSaving(null);
        }
    }

    const badge = request ? EXTRA_HOURS_STATUS_BADGES[request.status] : null;
    const term = request && typeof request.term !== "string" ? request.term : null;
    return (
        <Modal
            opened={Boolean(requestId)}
            onClose={onClose}
            title="Extra-hours request"
            size={1040}
            radius={24}
            centered
            classNames={{
                content: "extra-hours-details",
                header: "extra-hours-details-header",
                body: "extra-hours-details-body",
            }}
        >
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
            ) : request && badge ? (
                <Stack gap={22}>
                    {success && (
                        <Alert color="green" role="status">
                            {success}
                        </Alert>
                    )}
                    <Paper radius="lg" p={22} bg="brand.0">
                        <Group justify="space-between" gap="md" mb={20}>
                            <Box>
                                <Text size="xs" c="dimmed" fw={600} tt="uppercase" mb={5}>
                                    Student
                                </Text>
                                <Text fw={600} fz={22}>
                                    {name(request.student)}
                                </Text>
                            </Box>
                            <Badge color={badge.color} variant="white" tt="none" size="lg">
                                {badge.label}
                            </Badge>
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
                                    [term?.season, term?.academicYear].filter(Boolean).join(" ") ||
                                    "Unavailable"
                                }
                            />
                            <Field label="Submitted" value={date(request.createdAt)} />
                        </div>
                    </Paper>

                    <div className="extra-hours-details-layout">
                        <Stack gap={20} style={{ minWidth: 0 }}>
                            <div className="extra-hours-details-metrics">
                                <Paper withBorder radius="md" p={16}>
                                    <Text size="xs" c="dimmed" mb={7}>
                                        Extra hours requested
                                    </Text>
                                    <Text fw={700} fz={26} c="brand.7">
                                        +{request.totalHours}
                                        <Text component="span" size="sm" fw={400}>
                                            {" "}
                                            h
                                        </Text>
                                    </Text>
                                </Paper>
                                <Paper withBorder radius="md" p={16}>
                                    <Text size="xs" c="dimmed" mb={7}>
                                        Standard allowance
                                    </Text>
                                    <Text fw={600} fz={26}>
                                        {request.eligibilityChecks.allowance}
                                        <Text component="span" size="sm" c="dimmed" fw={400}>
                                            {" "}
                                            h
                                        </Text>
                                    </Text>
                                </Paper>
                                <Paper withBorder radius="md" p={16}>
                                    <Text size="xs" c="dimmed" mb={7}>
                                        Proposed total
                                    </Text>
                                    <Text fw={600} fz={26}>
                                        {request.eligibilityChecks.totalAfterRequest}
                                        <Text component="span" size="sm" c="dimmed" fw={400}>
                                            {" "}
                                            h
                                        </Text>
                                    </Text>
                                </Paper>
                            </div>
                            <Paper withBorder radius="lg" p={20}>
                                <Text fw={600} mb={5}>
                                    Courses & cost breakdown
                                </Text>
                                <Text size="xs" c="dimmed" mb={18}>
                                    Only hours above the standard allowance are charged.
                                </Text>
                                <Table.ScrollContainer minWidth={520}>
                                    <Table verticalSpacing={14} horizontalSpacing={10}>
                                        <Table.Thead>
                                            <Table.Tr>
                                                <Table.Th>Course</Table.Th>
                                                <Table.Th ta="right">Course h</Table.Th>
                                                <Table.Th ta="right">Extra h</Table.Th>
                                                <Table.Th ta="right">Cost</Table.Th>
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
                                                        <Table.Td ta="right">
                                                            {course?.creditHours ?? "—"}
                                                        </Table.Td>
                                                        <Table.Td ta="right">
                                                            <Text fw={600} size="sm">
                                                                {line.hours}
                                                            </Text>
                                                        </Table.Td>
                                                        <Table.Td ta="right">
                                                            <Text
                                                                fw={600}
                                                                size="sm"
                                                                style={{ whiteSpace: "nowrap" }}
                                                            >
                                                                {money(line.subtotal)}
                                                            </Text>
                                                            <Text size="xs" c="dimmed" mt={3}>
                                                                {money(line.pricePerHour)}/h
                                                            </Text>
                                                        </Table.Td>
                                                    </Table.Tr>
                                                );
                                            })}
                                        </Table.Tbody>
                                    </Table>
                                </Table.ScrollContainer>
                                <Group
                                    justify="space-between"
                                    mt={18}
                                    pt={16}
                                    style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}
                                >
                                    <Text fw={500} size="sm">
                                        Total requested cost
                                    </Text>
                                    <Text fw={700} fz={22} c="brand.7">
                                        {money(request.totalCost)}
                                    </Text>
                                </Group>
                            </Paper>
                            <Paper withBorder radius="lg" p={20}>
                                <Group justify="space-between" mb={16}>
                                    <Text fw={600}>Eligibility</Text>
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
                        <Stack gap={18}>
                            <Paper withBorder radius="lg" p={20}>
                                <Text fw={600} mb={8}>
                                    Coordinator decision
                                </Text>
                                {request.status === "Pending" && user?.role === "Coordinator" ? (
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
                                ) : (
                                    <Stack gap={16}>
                                        <Field
                                            label="Decision date"
                                            value={date(request.decidedAt)}
                                        />
                                        <Box>
                                            <Text size="xs" c="dimmed" mb={5}>
                                                Response note
                                            </Text>
                                            <Text
                                                size="sm"
                                                style={{
                                                    whiteSpace: "pre-wrap",
                                                    overflowWrap: "anywhere",
                                                }}
                                            >
                                                {request.responseNote ||
                                                    "No response note recorded."}
                                            </Text>
                                        </Box>
                                    </Stack>
                                )}
                            </Paper>
                            <Paper radius="lg" p={20} bg="gray.0">
                                <Text fw={600} size="sm" mb={16}>
                                    Settlement
                                </Text>
                                <Stack gap={14}>
                                    <Field
                                        label="Option"
                                        value={request.settlementOption?.trim() || "Not selected"}
                                    />
                                    <Field
                                        label="Status"
                                        value={request.settlementStatus?.trim() || "Not started"}
                                    />
                                    {request.reversal?.reversedAt ? (
                                        <Alert color="blue" title={request.reversal.kind}>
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
                                                    Cancel this request and revoke its extra hours
                                                    and unprocessed course additions. Processed
                                                    schedules are ineligible.
                                                </Text>
                                                <Textarea
                                                    label="Cancellation reason"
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
                                                    onClick={() => void reverse()}
                                                >
                                                    {request.settlementStatus === "Paid"
                                                        ? "Cancel request & refund to wallet"
                                                        : "Cancel request & deferred charge"}
                                                </Button>
                                            </Stack>
                                        )
                                    )}
                                </Stack>
                            </Paper>
                            <Paper radius="lg" p={20} bg="gray.0">
                                <Text fw={600} size="sm" mb={16}>
                                    Status and decision history
                                </Text>
                                <ExtraHoursHistory
                                    requestId={request._id}
                                    refreshKey={request.updatedAt}
                                />
                            </Paper>
                        </Stack>
                    </div>
                    <Group justify="flex-end">
                        <Button variant="default" radius="md" onClick={onClose}>
                            Close details
                        </Button>
                    </Group>
                </Stack>
            ) : null}
        </Modal>
    );
}
