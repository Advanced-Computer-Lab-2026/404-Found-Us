import { useCallback, useEffect, useMemo, useState } from "react";
import { ActionIcon, Alert, Badge, Box, Button, Group, Modal, Paper, Stack, Text, Tooltip } from "@mantine/core";
import {
    IconArrowDown,
    IconArrowUp,
    IconCheck,
    IconGripVertical,
    IconInfoCircle,
    IconPlus,
    IconX,
} from "@tabler/icons-react";
import { ApiError } from "../../api/client.ts";
import {
    changeElectiveChoices,
    getElectiveSelection,
    submitElectiveChoices,
    withdrawElectiveChoices,
    type ElectiveChoiceStatus,
    type ElectiveOverview,
    type ElectiveSelection,
    type EligibleElective,
} from "../../api/electiveSelection.ts";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { errorMessage } from "../../utils/errors.ts";
import { showSuccess } from "../../utils/feedback.ts";
import { formatDate, formatDateTime } from "../../utils/format.ts";

/** How each ranked choice reads to the student. */
const CHOICE_STATUS: Record<ElectiveChoiceStatus, { label: string; color: string }> = {
    confirmed: { label: "Confirmed", color: "green" },
    submitted: { label: "Waiting for approval", color: "orange" },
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
    // Req 139: an Advising Student's Advisor, or a Coordinator for a Normal Student.
    const reviewer = advising ? "your advisor" : "the coordinator";
    const confirmed = selection.choices.filter((c) => c.status === "confirmed").length;
    const credit = selection.creditCheck;
    // "Changed" once anything happened after the first submission.
    const changed = new Date(selection.updatedAt).getTime() - new Date(selection.submittedAt).getTime() > 1000;
    return (
        <Paper p={20}>
            <Stack gap={14}>
                <Group justify="space-between" wrap="wrap" gap={8}>
                    <Box>
                        <Text fz="lg" fw={600}>
                            My choices
                        </Text>
                        <Text fz="xs" c="dimmed">
                            {changed
                                ? `Last changed ${formatDateTime(selection.updatedAt)}`
                                : `Submitted ${formatDateTime(selection.submittedAt)}`}
                        </Text>
                    </Box>
                    <Group gap={8} justify="flex-end">
                        <StatusBadge
                            status={selection.status}
                            label={selection.status === "Submitted" ? `Sent to ${reviewer}` : undefined}
                        />
                        {actions}
                    </Group>
                </Group>

                {selection.responseNote && (
                    <Alert color="brand" title={advising ? "Your advisor's note" : "The coordinator's note"}>
                        {selection.responseNote}
                    </Alert>
                )}
                {selection.status === "Submitted" && (
                    <Text fz="xs" c="dimmed">
                        A seat is taken once {reviewer} approves a choice.
                    </Text>
                )}
                {/* Req 143: auto-assign may find fewer electives with seats than required. */}
                {selection.status === "Auto-assigned" && confirmed < selection.electiveCount && (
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

                <Stack gap={0} className="elective-submitted-choices">
                    {selection.choices.map((choice, index) => {
                        const look = CHOICE_STATUS[choice.status];
                        return (
                            <Group key={choice.offeringId} className="elective-submitted-choice" justify="space-between" wrap="nowrap" gap={8} py={10}
                                style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}>
                                <Box style={{ minWidth: 0 }}>
                                    <Text fz="xs" c="dimmed">
                                        {slotLabel(index, selection.electiveCount)}
                                    </Text>
                                    <Text fz="sm" fw={600} truncate>
                                        {choice.courseCode} · {choice.courseName}
                                    </Text>
                                </Box>
                                <Badge color={look.color} style={{ flexShrink: 0 }}>
                                    {look.label}
                                </Badge>
                            </Group>
                        );
                    })}
                </Stack>
            </Stack>
        </Paper>
    );
}

/**
 * Req 136-137 on the Electives page: the student adds electives from the
 * recommendation list (actionFor gives each card its Add button) and ranks
 * them in the panel above it, Elective I and II then up to three alternatives.
 * Submitted choices go for approval (Req 139): an Advising Student's to their
 * Advisor, a Normal Student's to a Coordinator; a seat is taken on approval.
 * Choices not yet approved can be changed, and all withdrawn, while the window
 * is open.
 */
export function useElectiveChoices() {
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
    const fetchChoices = useCallback(
        () =>
            getElectiveSelection().then(
                (overview) => {
                    setError(null);
                    setData(overview);
                },
                (err: unknown) =>
                    setError({
                        status: err instanceof ApiError ? err.status : 0,
                        message: errorMessage(err, "Could not load your elective choices."),
                    }),
            ),
        [],
    );
    const load = useCallback(() => void fetchChoices(), [fetchChoices]);
    useEffect(() => {
        void fetchChoices();
    }, [fetchChoices]);

    const selection = data?.selection ?? null;
    const active = selection && selection.status !== "Withdrawn" ? selection : null;
    const windowOpen = data?.window.state === "open";
    // Seats this student holds, and choices the Advisor approved (which cannot change).
    const heldIds = useMemo(
        () =>
            new Set(
                active?.choices
                    .filter((c) => c.status === "confirmed" || c.status === "approved")
                    .map((c) => c.offeringId) ?? [],
            ),
        [active],
    );
    const lockedIds = new Set(active?.choices.filter((c) => c.status === "approved").map((c) => c.offeringId) ?? []);
    // Both required electives approved: nothing left to change, so Change choices is hidden.
    const allApproved = lockedIds.size >= (data?.electiveCount ?? 2);
    // An elective full only because of this student's own seat is not full for them.
    const electives = useMemo(
        () => (data?.electives ?? []).map((e) => (heldIds.has(e.offeringId) ? { ...e, full: false } : e)),
        [data, heldIds],
    );
    const byId = new Map(electives.map((e) => [e.offeringId, e]));
    const byCode = new Map(electives.map((e) => [e.courseCode, e]));
    const ranked = ranking.map((id) => byId.get(id)).filter((e): e is EligibleElective => !!e);
    const electiveCount = data?.electiveCount ?? 2;
    const maxChoices = electiveCount + (data?.maxAlternatives ?? 0);
    const canAddMore = ranked.length < maxChoices;
    const ready = ranked.length >= electiveCount;
    const advising = data?.studentType === "Advising";
    const releasing = active?.choices.filter((c) => c.status === "confirmed" || c.status === "approved") ?? [];
    /** The ranking can be edited: the window is open, it is the student's term, nothing pending. */
    const rankingOpen = !!data && windowOpen && data.seasonMatches && electives.length > 0 && (!active || editing);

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

    async function submit() {
        setSubmitting(true);
        setSubmitError(null);
        try {
            const saved = editing ? await changeElectiveChoices(ranking) : await submitElectiveChoices(ranking);
            setConfirming(false);
            setEditing(false);
            setData((current) => (current ? { ...current, selection: saved, status: saved.status } : current));
            showSuccess(
                editing ? "Choices updated" : advising ? "Choices sent to your advisor" : "Choices sent to the coordinator",
                advising ? "Your advisor will review them." : "The coordinator will review them.",
            );
            // Seats changed; load the current numbers in the background.
            void load();
        } catch (err) {
            setSubmitError(errorMessage(err, "Your choices could not be submitted."));
        } finally {
            setSubmitting(false);
        }
    }

    /** The Add button (and seat hint) for one elective card in the list. */
    function actionFor(courseCode: string): React.ReactNode {
        const elective = byCode.get(courseCode);
        if (!elective) return null;
        if (heldIds.has(elective.offeringId) && !editing) {
            return <Badge color="green" variant="light">Your seat</Badge>;
        }
        if (!rankingOpen) return null;
        const chosen = ranking.includes(elective.offeringId);
        const few = !elective.full && elective.seatsLeft <= FEW_SEATS;
        return (
            <Stack gap={4} align="flex-end">
                <Button
                    size="compact-sm"
                    variant={chosen ? "light" : "filled"}
                    leftSection={chosen ? <IconCheck size={14} /> : <IconPlus size={14} />}
                    disabled={elective.full || chosen || !canAddMore}
                    onClick={() => setRanking((current) => [...current, elective.offeringId])}
                    aria-label={chosen ? `${courseCode} is in your choices` : `Add ${courseCode} to your choices`}
                >
                    {chosen ? "Added" : "Add"}
                </Button>
                {few && (
                    <Text fz="xs" fw={600} c="orange.8" style={{ whiteSpace: "nowrap" }}>
                        {elective.seatsLeft} seat{elective.seatsLeft === 1 ? "" : "s"} left
                    </Text>
                )}
            </Stack>
        );
    }

    // Required slots always show; once they are filled, one optional backup slot.
    const slotCount = Math.min(
        maxChoices,
        Math.max(electiveCount, ranked.length + (ranked.length >= electiveCount ? 1 : 0)),
    );

    let panel: React.ReactNode = null;
    if (error && error.status !== 403) {
        panel = <Alert color="red">{error.message}</Alert>;
    } else if (active && !editing) {
        panel = (
            <SelectionResult
                selection={active}
                actions={
                    windowOpen ? (
                        <>
                            <Button variant="subtle" color="red"
                                onClick={() => { setSubmitError(null); setWithdrawing(true); }}>
                                Withdraw
                            </Button>
                            {!allApproved && (
                            <Button variant="light" onClick={startChange}>
                                Change choices
                            </Button>
                            )}
                        </>
                    ) : undefined
                }
            />
        );
    } else if (data && !data.seasonMatches) {
        panel = (
            <Alert color="gray" icon={<IconInfoCircle size={18} />}>
                You choose your electives in your own semester's term: the 9th in Winter, the 10th in Spring.
            </Alert>
        );
    } else if (rankingOpen) {
        panel = (
            <Paper p={20}>
                <Stack gap={12}>
                    <Box>
                        <Text fz="lg" fw={600}>
                            My choices
                        </Text>
                        <Text fz="xs" c="dimmed">
                            Add electives from the list, then drag to order them.
                        </Text>
                    </Box>
                    {selection?.status === "Withdrawn" && (
                        <Text fz="xs" c="dimmed">
                            You withdrew your choices on {formatDateTime(selection.updatedAt)}.
                        </Text>
                    )}
                    <Stack gap={8}>
                        {Array.from({ length: slotCount }, (_, index) => {
                            const elective = ranked[index];
                            const required = index < electiveCount;
                            const label = required ? slotLabel(index, electiveCount) : "Backup";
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
                                <Group key={elective.offeringId} justify="space-between" wrap="nowrap" gap={4}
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
                                        <Box style={{ minWidth: 0 }}>
                                            <Text fz="xs" c={required ? "brand.7" : "dimmed"} fw={600}>
                                                {required ? label : slotLabel(index, electiveCount)}
                                            </Text>
                                            <Text fz="sm" truncate>
                                                {elective.courseCode} · {elective.courseName}
                                            </Text>
                                        </Box>
                                    </Group>
                                    <Group gap={0} wrap="nowrap">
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
                                        <Tooltip label={lockedIds.has(elective.offeringId) ? `Approved by ${advising ? "your advisor" : "the coordinator"}` : "Remove"}>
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

                    <Group justify="flex-end" gap={8} pt={4}>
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
        );
    }

    const closesOn = data?.window.closesAt ? formatDate(data.window.closesAt) : "selection closes";
    const modals = data ? (
        <>
            <Modal opened={confirming} onClose={() => setConfirming(false)}
                title={editing ? "Save your changes?" : "Submit your elective choices?"} size="md">
                <Stack gap={16}>
                    <Text fz="sm">
                        {advising ? "Your advisor" : "The coordinator"} reviews your choices. A seat is
                        taken once a choice is approved.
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
                            ? `Your seat${releasing.length === 1 ? "" : "s"} in ${releasing.map((c) => c.courseCode).join(" and ")} will be given back. You can choose again until ${closesOn}.`
                            : `You can choose again until ${closesOn}.`}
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
        </>
    ) : null;

    return { panel, modals, actionFor, reload: load };
}
