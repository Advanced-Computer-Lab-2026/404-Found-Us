import { useCallback, useEffect, useState } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Modal,
    Paper,
    SimpleGrid,
    Stack,
    Text,
    Tooltip,
} from "@mantine/core";
import { IconArrowDown, IconArrowUp, IconInfoCircle, IconPlus, IconX } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import {
    getElectives,
    submitElectiveChoices,
    type ElectiveChoiceStatus,
    type ElectiveOverview,
    type ElectiveSelection,
    type EligibleElective,
} from "../api/electives.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { EmptyState, ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { errorMessage } from "../utils/errors.ts";
import { showSuccess } from "../utils/feedback.ts";
import { formatDate, formatDateTime } from "../utils/format.ts";

/** How each ranked choice reads to the student. */
const CHOICE_STATUS: Record<ElectiveChoiceStatus, { label: string; color: string }> = {
    confirmed: { label: "Confirmed", color: "green" },
    submitted: { label: "Waiting for your advisor", color: "orange" },
    approved: { label: "Approved", color: "green" },
    rejected: { label: "Rejected", color: "red" },
    full: { label: "No seat left", color: "red" },
    alternative: { label: "Alternative", color: "gray" },
    withdrawn: { label: "Withdrawn", color: "gray" },
};

/** "Elective I", "Elective II", then "Alternative 1", ... */
function slotLabel(index: number, electiveCount: number): string {
    if (index < electiveCount) return `Elective ${"I".repeat(index + 1).replace("IIII", "IV")}`;
    return `Alternative ${index - electiveCount + 1}`;
}

function ElectiveRow({
    elective,
    action,
}: {
    elective: EligibleElective;
    action: React.ReactNode;
}) {
    const a = elective.attributes;
    return (
        <Group justify="space-between" wrap="wrap" gap={12} py={12}
            style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}>
            <Box style={{ minWidth: 0, flex: "1 1 260px" }}>
                <Group gap={8} wrap="wrap" style={{ rowGap: 4 }}>
                    <Text fz="md" fw={600}>
                        {elective.courseCode}
                    </Text>
                    <Text fz="sm">{elective.courseName}</Text>
                    <Text fz="xs" c="dimmed">
                        {elective.creditHours} credit hours
                    </Text>
                </Group>
                {elective.description && (
                    <Text fz="xs" c="dimmed" mt={2}>
                        {elective.description}
                    </Text>
                )}
                {a && (
                    <Group gap={6} mt={6} wrap="wrap" style={{ rowGap: 4 }}>
                        <Badge color="brand">{a.topicArea}</Badge>
                        <Badge color="gray">{a.teachingStyle}</Badge>
                        <Badge color="gray">
                            {a.assessmentStyle === "mixed" ? "Mixed assessment" : `Assessed by ${a.assessmentStyle}`}
                        </Badge>
                        <Badge color="gray">{a.workload} workload</Badge>
                    </Group>
                )}
            </Box>
            <Group gap={12} wrap="nowrap">
                <Text fz="xs" c={elective.full ? "red.8" : "dimmed"} style={{ whiteSpace: "nowrap" }}>
                    {elective.full ? "Full" : `${elective.seatsLeft} seat${elective.seatsLeft === 1 ? "" : "s"} left`}
                </Text>
                {action}
            </Group>
        </Group>
    );
}

/** The submitted choices and what happened to each (Req 136, statuses of Req 137). */
function SelectionResult({ selection }: { selection: ElectiveSelection }) {
    const advising = selection.studentType === "Advising";
    const confirmed = selection.choices.filter((c) => c.status === "confirmed").length;
    const credit = selection.creditCheck;
    return (
        <Paper p={24}>
            <Stack gap={16}>
                <Group justify="space-between" wrap="wrap" gap={12}>
                    <Box>
                        <Text fz="lg" fw={600}>
                            Your elective choices
                        </Text>
                        <Text fz="xs" c="dimmed">
                            Submitted {formatDateTime(selection.submittedAt)}
                        </Text>
                    </Box>
                    <StatusBadge
                        status={selection.status}
                        label={advising && selection.status === "Submitted" ? "Sent to your advisor" : undefined}
                        size="lg"
                    />
                </Group>

                {advising && selection.status === "Submitted" && (
                    <Alert color="brand" icon={<IconInfoCircle size={18} />}>
                        Your advisor reviews your choices. A seat is taken only once a choice is approved.
                    </Alert>
                )}
                {!advising && confirmed < selection.electiveCount && (
                    <Alert color="orange" icon={<IconInfoCircle size={18} />}>
                        {confirmed} of your {selection.electiveCount} electives are confirmed; the others had no
                        seat left. You can change your choices while selection is open.
                    </Alert>
                )}
                {credit?.needsExtraHours && (
                    <Alert color="orange" icon={<IconInfoCircle size={18} />}>
                        These electives bring you to {credit.draftHours + credit.electiveHours} credit hours, above
                        your {credit.allowance}-hour allowance, so they also need an extra-hours approval.
                    </Alert>
                )}

                <Stack gap={0}>
                    {selection.choices.map((choice, index) => {
                        const look = CHOICE_STATUS[choice.status];
                        return (
                            <Group key={choice.offeringId} justify="space-between" wrap="wrap" gap={12} py={10}
                                style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}>
                                <Group gap={12} wrap="nowrap" style={{ minWidth: 0 }}>
                                    <Text fz="xs" c="dimmed" w={88} style={{ flexShrink: 0 }}>
                                        {slotLabel(index, selection.electiveCount)}
                                    </Text>
                                    <Box style={{ minWidth: 0 }}>
                                        <Text fz="sm" fw={600}>
                                            {choice.courseCode} · {choice.courseName}
                                        </Text>
                                        <Text fz="xs" c="dimmed">
                                            {choice.creditHours} credit hours
                                        </Text>
                                    </Box>
                                </Group>
                                <Badge color={look.color}>{look.label}</Badge>
                            </Group>
                        );
                    })}
                </Stack>
            </Stack>
        </Paper>
    );
}

/**
 * Sprint 3, Req 136: a 9th- or 10th-semester student ranks their electives
 * (Elective I and II, then up to three alternatives) and submits them before
 * the window closes. Normal Students get their seats straight away, in rank
 * order; Advising Students' choices go to their Advisor.
 */
export function ElectivesPage() {
    const [data, setData] = useState<ElectiveOverview | null>(null);
    const [error, setError] = useState<{ status: number; message: string } | null>(null);
    const [ranking, setRanking] = useState<string[]>([]);
    const [confirming, setConfirming] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);

    // State is set only once the request answers, never synchronously in the effect.
    const fetchElectives = useCallback(
        () =>
            getElectives().then(
                (overview) => {
                    setError(null);
                    setData(overview);
                },
                (err: unknown) =>
                    setError({
                        status: err instanceof ApiError ? err.status : 0,
                        message: errorMessage(err, "Could not load your electives."),
                    }),
            ),
        [],
    );
    const load = useCallback(() => void fetchElectives(), [fetchElectives]);
    useEffect(() => {
        void fetchElectives();
    }, [fetchElectives]);

    const header = (
        <AppHeader
            title="Electives"
            subtitle={data ? `Choose your electives for ${data.term.name}` : "Choose your electives"}
        />
    );

    if (error?.status === 403) {
        return (
            <Stack gap={20}>
                {header}
                <NoAccess text={error.message} />
            </Stack>
        );
    }
    if (error) {
        return (
            <Stack gap={20}>
                {header}
                <ErrorState message={error.message} onRetry={() => void load()} />
            </Stack>
        );
    }
    if (!data) {
        return (
            <Stack gap={20}>
                {header}
                <LoadingState variant="list" rows={4} />
            </Stack>
        );
    }

    const byId = new Map(data.electives.map((elective) => [elective.offeringId, elective]));
    const ranked = ranking.map((id) => byId.get(id)).filter((e): e is EligibleElective => !!e);
    const maxChoices = data.electiveCount + data.maxAlternatives;
    const canAddMore = ranked.length < maxChoices;
    const ready = ranked.length >= data.electiveCount;
    const advising = data.studentType === "Advising";

    function move(index: number, delta: number) {
        setRanking((current) => {
            const next = [...current];
            const [item] = next.splice(index, 1);
            next.splice(index + delta, 0, item!);
            return next;
        });
    }

    async function submit() {
        setSubmitting(true);
        setSubmitError(null);
        try {
            const selection = await submitElectiveChoices(ranking);
            setConfirming(false);
            setData((current) => (current ? { ...current, selection } : current));
            showSuccess(
                advising ? "Choices sent to your advisor" : "Electives confirmed",
                advising ? "Your advisor will review them." : undefined,
            );
            // Seats changed; load the current numbers in the background.
            void load();
        } catch (err) {
            setSubmitError(errorMessage(err, "Your choices could not be submitted."));
        } finally {
            setSubmitting(false);
        }
    }

    let body: React.ReactNode;
    if (data.selection) {
        body = <SelectionResult selection={data.selection} />;
    } else if (!data.seasonMatches) {
        body = (
            <EmptyState
                title="Not this term"
                text={`Students choose the electives of their semester in its own term: the 9th semester in Winter, the 10th in Spring. ${data.term.name} is not your elective term.`}
            />
        );
    } else if (data.window.state !== "open") {
        body = (
            <EmptyState
                title={
                    data.window.state === "not-open"
                        ? "Elective selection has not opened yet"
                        : data.window.state === "closed"
                          ? "Elective selection has closed"
                          : "Elective selection is not set up for this term"
                }
                text={
                    data.window.state === "not-open" && data.window.opensAt
                        ? `It opens on ${formatDate(data.window.opensAt)}.`
                        : data.window.state === "closed" && data.window.closesAt
                          ? `It closed on ${formatDate(data.window.closesAt)}.`
                          : undefined
                }
            />
        );
    } else if (data.electives.length === 0) {
        body = (
            <EmptyState
                title="No electives you can take"
                text="There are no published electives for your major this term whose prerequisites you have completed."
            />
        );
    } else {
        body = (
            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing={16}>
                <Paper p={24}>
                    <Text fz="lg" fw={600}>
                        Electives you can take
                    </Text>
                    <Text fz="xs" c="dimmed" mb={8}>
                        Add them in order of preference. Full electives cannot be chosen.
                    </Text>
                    {data.electives.map((elective) => {
                        const chosen = ranking.includes(elective.offeringId);
                        return (
                            <ElectiveRow
                                key={elective.offeringId}
                                elective={elective}
                                action={
                                    <Button
                                        size="compact-md"
                                        variant="light"
                                        leftSection={<IconPlus size={16} />}
                                        disabled={elective.full || chosen || !canAddMore}
                                        onClick={() => setRanking((current) => [...current, elective.offeringId])}
                                        aria-label={`Add ${elective.courseCode} to your ranking`}
                                    >
                                        {chosen ? "Added" : "Add"}
                                    </Button>
                                }
                            />
                        );
                    })}
                </Paper>

                <Paper p={24}>
                    <Stack gap={12}>
                        <Box>
                            <Text fz="lg" fw={600}>
                                Your ranking
                            </Text>
                            <Text fz="xs" c="dimmed">
                                Choose {data.electiveCount} electives, then up to {data.maxAlternatives} alternatives
                                in case one fills up. Selection closes{" "}
                                {data.window.closesAt ? formatDate(data.window.closesAt) : "soon"}.
                            </Text>
                        </Box>

                        {ranked.length === 0 ? (
                            <Text fz="sm" c="dimmed" py={12}>
                                Nothing added yet.
                            </Text>
                        ) : (
                            <Stack gap={0}>
                                {ranked.map((elective, index) => (
                                    <Group key={elective.offeringId} justify="space-between" wrap="nowrap" gap={8} py={8}
                                        style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}>
                                        <Group gap={12} wrap="nowrap" style={{ minWidth: 0 }}>
                                            <Text fz="xs" c={index < data.electiveCount ? "brand.7" : "dimmed"} fw={600}
                                                w={88} style={{ flexShrink: 0 }}>
                                                {slotLabel(index, data.electiveCount)}
                                            </Text>
                                            <Text fz="sm" truncate>
                                                {elective.courseCode} · {elective.courseName}
                                            </Text>
                                        </Group>
                                        <Group gap={2} wrap="nowrap">
                                            <Tooltip label="Move up">
                                                <ActionIcon variant="subtle" color="gray" disabled={index === 0}
                                                    onClick={() => move(index, -1)} aria-label={`Move ${elective.courseCode} up`}>
                                                    <IconArrowUp size={16} />
                                                </ActionIcon>
                                            </Tooltip>
                                            <Tooltip label="Move down">
                                                <ActionIcon variant="subtle" color="gray" disabled={index === ranked.length - 1}
                                                    onClick={() => move(index, 1)} aria-label={`Move ${elective.courseCode} down`}>
                                                    <IconArrowDown size={16} />
                                                </ActionIcon>
                                            </Tooltip>
                                            <Tooltip label="Remove">
                                                <ActionIcon variant="subtle" color="red"
                                                    onClick={() => setRanking((current) => current.filter((id) => id !== elective.offeringId))}
                                                    aria-label={`Remove ${elective.courseCode}`}>
                                                    <IconX size={16} />
                                                </ActionIcon>
                                            </Tooltip>
                                        </Group>
                                    </Group>
                                ))}
                            </Stack>
                        )}

                        <Group justify="space-between" wrap="wrap" gap={12} pt={8}>
                            <Text fz="xs" c="dimmed">
                                {ready
                                    ? advising
                                        ? "Your advisor will review your choices."
                                        : "Seats are taken in this order while they last."
                                    : `Add ${data.electiveCount - ranked.length} more to submit.`}
                            </Text>
                            <Button disabled={!ready} onClick={() => { setSubmitError(null); setConfirming(true); }}>
                                Submit choices
                            </Button>
                        </Group>
                    </Stack>
                </Paper>
            </SimpleGrid>
        );
    }

    return (
        <Stack gap={20}>
            {header}
            {body}
            <Modal opened={confirming} onClose={() => setConfirming(false)} title="Submit your elective choices?" size="md">
                <Stack gap={16}>
                    <Text fz="sm">
                        {advising
                            ? "Your ranked choices go to your advisor for approval. A seat is taken only once a choice is approved."
                            : `Your first ${data.electiveCount} choices with seats left are confirmed straight away, in this order.`}
                    </Text>
                    {submitError && <Alert color="red">{submitError}</Alert>}
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => setConfirming(false)}>
                            Keep editing
                        </Button>
                        <Button loading={submitting} onClick={() => void submit()}>
                            Submit choices
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
