import { useState } from "react";
import { Alert, Badge, Box, Button, Group, Stack, Text, Textarea } from "@mantine/core";
import { IconCheck, IconInfoCircle, IconX } from "@tabler/icons-react";
import {
    getStudentElectiveChoices,
    reviewElectiveChoices,
    type ElectiveChoiceStatus,
    type ElectiveDecision,
    type ReviewedChoice,
} from "../../api/electiveSelection.ts";
import { useLoad } from "../../hooks/useLoad.ts";
import { errorMessage } from "../../utils/errors.ts";
import { showSuccess } from "../../utils/feedback.ts";
import { formatDateTime } from "../../utils/format.ts";
import { ErrorState, LoadingState } from "../ui/PageStates.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { ElectiveSection } from "./ElectiveSection.tsx";

/** How each choice reads to the Advisor. */
const CHOICE_STATUS: Record<ElectiveChoiceStatus, { label: string; color: string }> = {
    submitted: { label: "To review", color: "orange" },
    alternative: { label: "Alternative", color: "gray" },
    approved: { label: "Approved", color: "green" },
    rejected: { label: "Rejected", color: "red" },
    confirmed: { label: "Confirmed", color: "green" },
    full: { label: "No seat left", color: "red" },
    withdrawn: { label: "Withdrawn", color: "gray" },
};

function slotLabel(index: number, electiveCount: number): string {
    if (index < electiveCount) return `Elective ${"I".repeat(index + 1)}`;
    return `Alternative ${index - electiveCount + 1}`;
}

/** Why approving this choice would fail, if it would. */
function cannotApprove(choice: ReviewedChoice): string | null {
    if (!choice.eligible) return "No longer eligible";
    if (choice.seatsLeft === 0) return "No seat left";
    return null;
}

/**
 * Req 138-139: a student's ranked elective choices, approved or rejected with
 * an optional note: an Advising Student's by their Advisor or a Coordinator, a
 * Normal Student's by a Coordinator.
 * Decisions are marked per choice and sent together, so the server checks them
 * (eligibility, seats, credit hours) in one go.
 */
export function ElectiveChoicesReview({ studentId }: { studentId: string }) {
    const result = useLoad(() => getStudentElectiveChoices(studentId), studentId);
    const [decisions, setDecisions] = useState<Record<string, ElectiveDecision["decision"]>>({});
    const [note, setNote] = useState("");
    const [sending, setSending] = useState(false);
    const [sendError, setSendError] = useState<string | null>(null);

    const title = "Ranked choices";
    if (result.error) {
        return (
            <ElectiveSection title={title}>
                <ErrorState message={result.error} onRetry={result.reload} />
            </ElectiveSection>
        );
    }
    if (!result.data) {
        return (
            <ElectiveSection title={title}>
                <LoadingState />
            </ElectiveSection>
        );
    }
    const { selection, electiveCount, mayReview, studentType } = result.data;
    if (!selection || selection.status === "Withdrawn") {
        return (
            <ElectiveSection
                title={title}
                description={
                    selection ? `Withdrawn ${formatDateTime(selection.updatedAt)}` : undefined
                }
            >
                <Text fz="sm" c="dimmed">
                    {selection
                        ? "The student withdrew their choices."
                        : "The student has not submitted elective choices yet."}
                </Text>
            </ElectiveSection>
        );
    }

    const decided = Object.entries(decisions);
    const toggle = (offeringId: string, decision: ElectiveDecision["decision"]) =>
        setDecisions((current) => {
            const next = { ...current };
            if (next[offeringId] === decision) delete next[offeringId];
            else next[offeringId] = decision;
            return next;
        });

    async function send() {
        setSending(true);
        setSendError(null);
        try {
            const saved = await reviewElectiveChoices(
                studentId,
                decided.map(([offeringId, decision]) => ({ offeringId, decision })),
                note.trim() || undefined,
            );
            setDecisions({});
            setNote("");
            showSuccess(
                saved.status === "Approved"
                    ? "Electives approved"
                    : saved.status === "Rejected"
                      ? "Choices rejected"
                      : "Decision saved",
                "The student has been notified.",
            );
            result.reload();
        } catch (err) {
            setSendError(errorMessage(err, "The decision could not be saved."));
        } finally {
            setSending(false);
        }
    }

    const credit = selection.creditCheck;
    const approved = selection.choices.filter((c) => c.status === "approved");
    return (
        <ElectiveSection
            title={title}
            description={`Last updated ${formatDateTime(selection.updatedAt)}`}
            actions={<StatusBadge status={selection.status} />}
        >
            <Stack gap={14}>
                {credit?.needsExtraHours && (
                    <Alert color="orange" icon={<IconInfoCircle size={18} />}>
                        {credit.draftHours + credit.electiveHours} h with the draft is above the{" "}
                        {credit.allowance} h allowance: an extra-hours request is needed.
                    </Alert>
                )}
                {selection.responseNote && (
                    <Text fz="sm">
                        <Text span c="dimmed">
                            Note to the student:{" "}
                        </Text>
                        {selection.responseNote}
                    </Text>
                )}

                <Stack gap={0}>
                    {selection.choices.map((choice, index) => {
                        const look = CHOICE_STATUS[choice.status];
                        const blocked = cannotApprove(choice);
                        const decision = decisions[choice.offeringId];
                        const canApprove =
                            choice.status !== "approved" &&
                            choice.status !== "withdrawn" &&
                            !blocked;
                        const canReject =
                            choice.status !== "rejected" && choice.status !== "withdrawn";
                        return (
                            <Group
                                key={choice.offeringId}
                                justify="space-between"
                                wrap="wrap"
                                gap={10}
                                py={10}
                                style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}
                            >
                                <Group gap={12} wrap="nowrap" style={{ minWidth: 0 }}>
                                    <Text fz="xs" c="dimmed" w={84} style={{ flexShrink: 0 }}>
                                        {slotLabel(index, electiveCount)}
                                    </Text>
                                    <Box style={{ minWidth: 0 }}>
                                        <Text fz="sm" fw={600}>
                                            {choice.courseCode} · {choice.courseName}
                                        </Text>
                                        <Text
                                            fz="xs"
                                            c={
                                                blocked && choice.status !== "approved"
                                                    ? "red.7"
                                                    : "dimmed"
                                            }
                                        >
                                            {choice.creditHours} h
                                            {choice.status !== "approved" &&
                                                (blocked
                                                    ? ` · ${blocked}`
                                                    : choice.seatsLeft !== null
                                                      ? ` · ${choice.seatsLeft} seats left`
                                                      : "")}
                                        </Text>
                                    </Box>
                                </Group>
                                <Group gap={8} wrap="nowrap">
                                    <Badge color={look.color} variant="light">
                                        {look.label}
                                    </Badge>
                                    {mayReview && (
                                        <>
                                            <Button
                                                size="compact-sm"
                                                color="green"
                                                variant={
                                                    decision === "approve" ? "filled" : "default"
                                                }
                                                leftSection={<IconCheck size={14} />}
                                                disabled={!canApprove}
                                                onClick={() => toggle(choice.offeringId, "approve")}
                                                aria-pressed={decision === "approve"}
                                                aria-label={`Approve ${choice.courseCode}`}
                                            >
                                                Approve
                                            </Button>
                                            <Button
                                                size="compact-sm"
                                                color="red"
                                                variant={
                                                    decision === "reject" ? "filled" : "default"
                                                }
                                                leftSection={<IconX size={14} />}
                                                disabled={!canReject}
                                                onClick={() => toggle(choice.offeringId, "reject")}
                                                aria-pressed={decision === "reject"}
                                                aria-label={`Reject ${choice.courseCode}`}
                                            >
                                                Reject
                                            </Button>
                                        </>
                                    )}
                                </Group>
                            </Group>
                        );
                    })}
                </Stack>

                {mayReview ? (
                    <Stack gap={10}>
                        <Textarea
                            label="Note to the student"
                            placeholder="Optional"
                            autosize
                            minRows={2}
                            maxLength={1000}
                            value={note}
                            onChange={(event) => setNote(event.currentTarget.value)}
                        />
                        {sendError && <Alert color="red">{sendError}</Alert>}
                        <Group justify="space-between" gap={10}>
                            <Text fz="xs" c="dimmed">
                                {approved.length} of {electiveCount} approved.
                                {studentType === "Advising"
                                    ? " Approved electives can then be added to the draft schedule as additional courses."
                                    : " Approving takes the seat."}
                            </Text>
                            <Button
                                loading={sending}
                                disabled={decided.length === 0}
                                onClick={() => void send()}
                            >
                                Send decision
                            </Button>
                        </Group>
                    </Stack>
                ) : (
                    <Text fz="xs" c="dimmed">
                        {studentType === "Advising"
                            ? "Only the student's advisor or a coordinator can approve or reject these choices."
                            : "Only a coordinator can approve or reject these choices."}
                    </Text>
                )}
            </Stack>
        </ElectiveSection>
    );
}
