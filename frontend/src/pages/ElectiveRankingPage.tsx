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
import {
    IconArrowDown,
    IconArrowUp,
    IconGripVertical,
    IconInfoCircle,
    IconPlus,
    IconX,
} from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import {
    changeElectiveChoices,
    getElectiveSelection,
    submitElectiveChoices,
    withdrawElectiveChoices,
    type ElectiveChoiceStatus,
    type ElectiveOverview,
    type ElectiveSelection,
    type EligibleElective,
} from "../api/electiveSelection.ts";
import { attributeLabel } from "../components/electives/electiveLabels.ts";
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

/** At or below this many seats left, the count is shown in orange. */
const FEW_SEATS = 3;

/** "Elective I", "Elective II", then "Alternative 1", ... */
function slotLabel(index: number, electiveCount: number): string {
    if (index < electiveCount) return `Elective ${"I".repeat(index + 1).replace("IIII", "IV")}`;
    return `Alternative ${index - electiveCount + 1}`;
}

function ElectiveRow({
    elective,
    action,
    held = false,
}: {
    elective: EligibleElective;
    action: React.ReactNode;
    /** The student already holds a seat in it (Req 137). */
    held?: boolean;
}) {
    const a = elective.profile;
    // The details stay one tap away, so the list itself is easy to scan.
    const details = (
        <Stack gap={6} maw={280}>
            {a?.description && <Text fz="xs">{a.description}</Text>}
            {a && (
                // Light grey: the tooltip itself is dark.
                <Text fz="xs" c="gray.4">
                    {attributeLabel(a.teachingStyle)} · {attributeLabel(a.assessmentStyle)}
                </Text>
            )}
        </Stack>
    );
    return (
        <Group justify="space-between" wrap="nowrap" gap={12} py={12}
            style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}>
            <Box style={{ minWidth: 0 }}>
                <Group gap={6} wrap="wrap" style={{ rowGap: 4 }}>
                    <Text fz="md" fw={600}>
                        {elective.courseCode}
                    </Text>
                    <Text fz="sm">{elective.courseName}</Text>
                    <Tooltip
                        label={details}
                        multiline
                        withArrow
                        events={{ hover: true, focus: true, touch: true }}
                    >
                        <ActionIcon
                            variant="subtle"
                            color="gray"
                            size="sm"
                            aria-label={`About ${elective.courseCode}`}
                        >
                            <IconInfoCircle size={16} />
                        </ActionIcon>
                    </Tooltip>
                </Group>
                <Group gap={6} mt={4} wrap="wrap" style={{ rowGap: 4 }}>
                    <Text fz="xs" c="dimmed">
                        {elective.creditHours} h
                    </Text>
                    {a?.topicAreas[0] && <Badge color="brand">{a.topicAreas[0]}</Badge>}
                    {a && <Badge color="gray">{attributeLabel(a.workload)}</Badge>}
                </Group>
            </Box>
            <Group gap={12} wrap="nowrap">
                {/* Scarce seats stand out; plenty of seats stay quiet. */}
                {held ? (
                    <Badge color="green">Your seat</Badge>
                ) : elective.full ? (
                    <Badge color="red">Full</Badge>
                ) : (
                    <Text
                        fz="xs"
                        fw={elective.seatsLeft <= FEW_SEATS ? 600 : undefined}
                        c={elective.seatsLeft <= FEW_SEATS ? "orange.8" : "dimmed"}
                        style={{ whiteSpace: "nowrap" }}
                    >
                        {elective.seatsLeft} seat{elective.seatsLeft === 1 ? "" : "s"} left
                    </Text>
                )}
                {action}
            </Group>
        </Group>
    );
}

/** The submitted choices and what happened to each (Req 136, statuses of Req 137). */
function SelectionResult({
    selection,
    actions,
}: {
    selection: ElectiveSelection;
    /** Change and Withdraw, while the window is open (Req 137). */
    actions?: React.ReactNode;
}) {
    const advising = selection.studentType === "Advising";
    const confirmed = selection.choices.filter((c) => c.status === "confirmed").length;
    const credit = selection.creditCheck;
    // "Changed" once anything happened after the first submission.
    const changed = new Date(selection.updatedAt).getTime() - new Date(selection.submittedAt).getTime() > 1000;
    return (
        <Paper p={24}>
            <Stack gap={16}>
                <Group justify="space-between" wrap="wrap" gap={12}>
                    <Box>
                        <Text fz="lg" fw={600}>
                            Your elective choices
                        </Text>
                        <Text fz="xs" c="dimmed">
                            {changed
                                ? `Last changed ${formatDateTime(selection.updatedAt)}`
                                : `Submitted ${formatDateTime(selection.submittedAt)}`}
                        </Text>
                    </Box>
                    <Group gap={10}>
                        <StatusBadge
                            status={selection.status}
                            label={advising && selection.status === "Submitted" ? "Sent to your advisor" : undefined}
                            size="lg"
                        />
                        {actions}
                    </Group>
                </Group>

                {selection.responseNote && (
                    <Alert color="brand" title="Your advisor's note">
                        {selection.responseNote}
                    </Alert>
                )}
                {advising && selection.status === "Submitted" && (
                    <Text fz="xs" c="dimmed">
                        A seat is taken once your advisor approves a choice.
                    </Text>
                )}
                {!advising && confirmed < selection.electiveCount && (
                    <Alert color="orange" icon={<IconInfoCircle size={18} />}>
                        {confirmed} of {selection.electiveCount} confirmed; the rest had no seat left.
                    </Alert>
                )}
                {credit?.needsExtraHours && (
                    <Alert color="orange" icon={<IconInfoCircle size={18} />}>
                        {credit.draftHours + credit.electiveHours} h is above your {credit.allowance} h allowance:
                        extra-hours approval needed.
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
                                            {choice.creditHours} h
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
/** Req 136-137: rank, submit, change or withdraw elective choices. Opened from Electives. */
export function ElectiveRankingPage() {
    const [data, setData] = useState<ElectiveOverview | null>(null);
    const [error, setError] = useState<{ status: number; message: string } | null>(null);
    const [ranking, setRanking] = useState<string[]>([]);
    const [confirming, setConfirming] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    // Drag to reorder the ranking (the arrows do the same with the keyboard).
    const [dragFrom, setDragFrom] = useState<number | null>(null);
    const [dragOver, setDragOver] = useState<number | null>(null);
    // Req 137: changing submitted choices reuses the ranking editor.
    const [editing, setEditing] = useState(false);
    const [withdrawing, setWithdrawing] = useState(false);

    // State is set only once the request answers, never synchronously in the effect.
    const fetchElectives = useCallback(
        () =>
            getElectiveSelection().then(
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
            title="My elective choices"
            subtitle={data ? `Rank your electives for ${data.term.name}` : "Rank your electives"}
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

    const selection = data.selection;
    const active = selection && selection.status !== "Withdrawn" ? selection : null;
    const windowOpen = data.window.state === "open";
    // Seats this student holds, and choices the Advisor approved (which cannot change).
    const heldIds = new Set(
        active?.choices.filter((c) => c.status === "confirmed" || c.status === "approved").map((c) => c.offeringId) ?? [],
    );
    const lockedIds = new Set(active?.choices.filter((c) => c.status === "approved").map((c) => c.offeringId) ?? []);
    // An elective full only because of this student's own seat is not full for them.
    const electives = data.electives.map((e) => (heldIds.has(e.offeringId) ? { ...e, full: false } : e));
    const byId = new Map(electives.map((elective) => [elective.offeringId, elective]));
    const ranked = ranking.map((id) => byId.get(id)).filter((e): e is EligibleElective => !!e);
    const maxChoices = data.electiveCount + data.maxAlternatives;
    const canAddMore = ranked.length < maxChoices;
    const ready = ranked.length >= data.electiveCount;
    const advising = data.studentType === "Advising";
    const releasing = active?.choices.filter((c) => c.status === "confirmed" || c.status === "approved") ?? [];

    function startChange() {
        if (!active) return;
        setRanking(
            [...active.choices]
                .filter((c) => c.status !== "full" && c.status !== "withdrawn")
                .sort((a, b) => a.rank - b.rank)
                .map((c) => c.offeringId),
        );
        setEditing(true);
    }

    async function withdraw() {
        setSubmitting(true);
        setSubmitError(null);
        try {
            const withdrawn = await withdrawElectiveChoices();
            setWithdrawing(false);
            setRanking([]);
            setData((current) => (current ? { ...current, selection: withdrawn, status: withdrawn.status } : current));
            showSuccess("Choices withdrawn", releasing.length ? "Your seats were given back." : undefined);
            void load();
        } catch (err) {
            setSubmitError(errorMessage(err, "Your choices could not be withdrawn."));
        } finally {
            setSubmitting(false);
        }
    }

    function moveTo(from: number, to: number) {
        if (from === to) return;
        setRanking((current) => {
            const next = [...current];
            const [item] = next.splice(from, 1);
            next.splice(to, 0, item!);
            return next;
        });
    }
    const move = (index: number, delta: number) => moveTo(index, index + delta);

    // Required slots always show; once they are filled, one optional backup slot.
    const slotCount = Math.min(
        maxChoices,
        Math.max(data.electiveCount, ranked.length + (ranked.length >= data.electiveCount ? 1 : 0)),
    );

    async function submit() {
        setSubmitting(true);
        setSubmitError(null);
        try {
            const saved = editing ? await changeElectiveChoices(ranking) : await submitElectiveChoices(ranking);
            setConfirming(false);
            setEditing(false);
            setData((current) => (current ? { ...current, selection: saved, status: saved.status } : current));
            showSuccess(
                editing ? "Choices updated" : advising ? "Choices sent to your advisor" : "Electives confirmed",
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
    if (active && !editing) {
        body = (
            <SelectionResult
                selection={active}
                actions={
                    windowOpen ? (
                        <>
                            <Button variant="light" onClick={startChange}>
                                Change choices
                            </Button>
                            <Button variant="subtle" color="red"
                                onClick={() => { setSubmitError(null); setWithdrawing(true); }}>
                                Withdraw
                            </Button>
                        </>
                    ) : undefined
                }
            />
        );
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
                    <Text fz="lg" fw={600} mb={8}>
                        Electives you can take
                    </Text>
                    {electives.map((elective) => {
                        const chosen = ranking.includes(elective.offeringId);
                        return (
                            <ElectiveRow
                                key={elective.offeringId}
                                elective={elective}
                                held={heldIds.has(elective.offeringId)}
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
                        <Stack gap={8}>
                            {Array.from({ length: slotCount }, (_, index) => {
                                const elective = ranked[index];
                                const required = index < data.electiveCount;
                                const label = required ? slotLabel(index, data.electiveCount) : "Backup";
                                if (!elective) {
                                    // An empty slot says what goes there.
                                    return (
                                        <Group key={`empty-${index}`} gap={12} wrap="nowrap" px={12} py={10}
                                            style={{
                                                border: "1px dashed var(--mantine-color-gray-4)",
                                                borderRadius: "var(--mantine-radius-md)",
                                            }}>
                                            <Text fz="xs" fw={600} c={required ? "brand.7" : "dimmed"} w={76}
                                                style={{ flexShrink: 0 }}>
                                                {label}
                                            </Text>
                                            <Text fz="sm" c="dimmed">
                                                {required ? "Empty" : "Optional"}
                                            </Text>
                                        </Group>
                                    );
                                }
                                return (
                                    <Group key={elective.offeringId} justify="space-between" wrap="nowrap" gap={8}
                                        px={8} py={6}
                                        draggable
                                        onDragStart={(event) => {
                                            event.dataTransfer.effectAllowed = "move";
                                            setDragFrom(index);
                                        }}
                                        onDragOver={(event) => {
                                            if (dragFrom === null) return;
                                            event.preventDefault();
                                            setDragOver(index);
                                        }}
                                        onDrop={(event) => {
                                            event.preventDefault();
                                            if (dragFrom !== null) moveTo(dragFrom, index);
                                            setDragFrom(null);
                                            setDragOver(null);
                                        }}
                                        onDragEnd={() => {
                                            setDragFrom(null);
                                            setDragOver(null);
                                        }}
                                        style={{
                                            border: "1px solid var(--mantine-color-gray-3)",
                                            borderRadius: "var(--mantine-radius-md)",
                                            background: "var(--mantine-color-body)",
                                            cursor: "grab",
                                            opacity: dragFrom === index ? 0.4 : 1,
                                            boxShadow:
                                                dragOver === index && dragFrom !== index
                                                    ? "0 0 0 2px var(--mantine-color-brand-4)"
                                                    : undefined,
                                        }}>
                                        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
                                            <IconGripVertical size={16} color="var(--mantine-color-gray-5)"
                                                style={{ flexShrink: 0 }} aria-hidden />
                                            <Text fz="xs" c={required ? "brand.7" : "dimmed"} fw={600}
                                                w={76} style={{ flexShrink: 0 }}>
                                                {required ? label : slotLabel(index, data.electiveCount)}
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
                                            <Tooltip label={lockedIds.has(elective.offeringId) ? "Approved by your advisor" : "Remove"}>
                                                <ActionIcon variant="subtle" color="red"
                                                    disabled={lockedIds.has(elective.offeringId)}
                                                    onClick={() => setRanking((current) => current.filter((id) => id !== elective.offeringId))}
                                                    aria-label={`Remove ${elective.courseCode}`}>
                                                    <IconX size={16} />
                                                </ActionIcon>
                                            </Tooltip>
                                        </Group>
                                    </Group>
                                );
                            })}
                        </Stack>

                        <Group justify="flex-end" gap={10} pt={4}>
                            {editing && (
                                <Button variant="default" onClick={() => setEditing(false)}>
                                    Cancel
                                </Button>
                            )}
                            <Button disabled={!ready} onClick={() => { setSubmitError(null); setConfirming(true); }}>
                                {editing ? "Save changes" : "Submit choices"}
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
            {selection?.status === "Withdrawn" && windowOpen && (
                <Text fz="sm" c="dimmed">
                    You withdrew your choices on {formatDateTime(selection.updatedAt)}. You can choose again.
                </Text>
            )}
            {body}
            <Modal opened={confirming} onClose={() => setConfirming(false)}
                title={editing ? "Save your changes?" : "Submit your elective choices?"} size="md">
                <Stack gap={16}>
                    <Text fz="sm">
                        {advising
                            ? "Your advisor reviews your choices. A seat is taken once a choice is approved."
                            : editing
                              ? "Electives you keep keep their seat; electives you remove give theirs back."
                              : `Your first ${data.electiveCount} choices with seats left are confirmed straight away.`}
                    </Text>
                    {submitError && <Alert color="red">{submitError}</Alert>}
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => setConfirming(false)}>
                            Keep editing
                        </Button>
                        <Button loading={submitting} onClick={() => void submit()}>
                            {editing ? "Save changes" : "Submit choices"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            {/* Req 137: withdrawing gives back every seat held. */}
            <Modal opened={withdrawing} onClose={() => setWithdrawing(false)} title="Withdraw your choices?" size="md">
                <Stack gap={16}>
                    <Text fz="sm">
                        {releasing.length
                            ? `Your seat${releasing.length === 1 ? "" : "s"} in ${releasing.map((c) => c.courseCode).join(" and ")} will be given back. You can choose again until ${data.window.closesAt ? formatDate(data.window.closesAt) : "selection closes"}.`
                            : `You can choose again until ${data.window.closesAt ? formatDate(data.window.closesAt) : "selection closes"}.`}
                    </Text>
                    {submitError && <Alert color="red">{submitError}</Alert>}
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => setWithdrawing(false)}>
                            Keep my choices
                        </Button>
                        <Button color="red" loading={submitting} onClick={() => void withdraw()}>
                            Withdraw
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
