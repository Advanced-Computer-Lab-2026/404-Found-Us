import { useCallback, useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Checkbox,
    Group,
    Modal,
    NumberInput,
    Paper,
    ScrollArea,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import {
    assignStudentToTemplate,
    getTemplateStudents,
    termNameOf,
    type ScheduleTemplate,
    type TemplateStudent,
} from "../../api/scheduleTemplates.ts";
import { errorMessage } from "../../utils/errors.ts";
import { showSuccess } from "../../utils/feedback.ts";
import { ErrorState, LoadingState } from "../ui/PageStates.tsx";
import { groupLabel, plural, templateName } from "./templateDetails.ts";
import "./templateEditor.css";

/** How many students the random selection starts with. */
const DEFAULT_PICK = 20;

/** `count` items of `items`, picked at random (Fisher-Yates on a copy). */
function pickRandom<T>(items: T[], count: number): T[] {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
        const other = Math.floor(Math.random() * (index + 1));
        [copy[index], copy[other]] = [copy[other], copy[index]];
    }
    return copy.slice(0, count);
}

function currentGroupText(group: NonNullable<TemplateStudent["currentGroup"]>): string {
    return [groupLabel(group.studyGroup), group.termName].filter(Boolean).join(", ");
}

function groupText(student: TemplateStudent): string {
    return student.currentGroup ? currentGroupText(student.currentGroup) : "Not assigned";
}

/** Req 30: the students of a template, and assigning or reassigning more to it. */
export function TemplateStudentsModal({
    template,
    seatsLeft,
    onClose,
    onChanged,
    inline = false,
    moveFrom,
    onMoved,
}: {
    template: ScheduleTemplate;
    /**
     * Another template whose students arrive already ticked, to move them here (from the
     * list's "Move the students first" message).
     */
    moveFrom?: string | null;
    /** Called once the students of `moveFrom` were all moved here. */
    onMoved?: () => void;
    /** On its own page (in a card) rather than in a dialog. */
    inline?: boolean;
    seatsLeft: number | null;
    onClose: () => void;
    /** Students were assigned, so counts and seats elsewhere are out of date. */
    onChanged: () => Promise<void>;
}) {
    const [students, setStudents] = useState<TemplateStudent[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [search, setSearch] = useState("");
    const [saving, setSaving] = useState(false);
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
    const [assignError, setAssignError] = useState<string | null>(null);
    // Empty means the suggestion: 20, or fewer when fewer can be picked.
    const [pickCount, setPickCount] = useState<number | string>("");

    const load = useCallback(
        () =>
            getTemplateStudents(template._id)
                .then((result) => {
                    setStudents(result);
                    setLoadError(null);
                    if (moveFrom) {
                        setSelectedIds(
                            result
                                .filter((student) => student.currentGroup?.templateId === moveFrom)
                                .map((student) => student.studentId),
                        );
                    }
                })
                .catch((err: unknown) =>
                    setLoadError(errorMessage(err, "Unable to load matching students")),
                ),
        [template._id, moveFrom],
    );

    useEffect(() => {
        void load();
    }, [load]);

    const isMember = (student: TemplateStudent) =>
        student.currentGroup?.templateId === template._id;
    const members = (students ?? []).filter(isMember);
    const candidates = (students ?? []).filter((student) => !isMember(student));
    const selected = candidates.filter((student) => selectedIds.includes(student.studentId));
    const moving = selected.filter((student) => student.currentGroup);
    const overfull = seatsLeft !== null && selected.length > seatsLeft;

    const text = search.trim().toLowerCase();
    const matching = candidates.filter((student) =>
        [student.fullName, student.studentId, groupText(student)]
            .join(" ")
            .toLowerCase()
            .includes(text),
    );
    /**
     * The students a random pick chooses from: only those without a group (moving someone
     * is always chosen by hand), not already selected, and no more than the seats left.
     */
    const pickable = matching.filter(
        (student) => !student.currentGroup && !selectedIds.includes(student.studentId),
    );
    const pickLimit =
        seatsLeft === null
            ? pickable.length
            : Math.min(pickable.length, Math.max(0, seatsLeft - selected.length));
    const suggested = Math.min(DEFAULT_PICK, pickLimit);
    const wanted =
        pickCount === "" ? suggested : Math.min(Math.max(1, Number(pickCount) || 1), pickLimit);

    function selectRandom() {
        const chosen = pickRandom(pickable, wanted).map(({ studentId }) => studentId);
        setSelectedIds((current) => [...current, ...chosen]);
    }

    function close() {
        if (!saving) onClose();
    }

    /** Students are assigned one by one, so one failure does not undo the others. */
    async function assign() {
        setSaving(true);
        setAssignError(null);
        const messages: string[] = [];
        const failures: { studentId: string; text: string }[] = [];
        for (const [index, student] of selected.entries()) {
            setProgress({ done: index + 1, total: selected.length });
            try {
                const result = await assignStudentToTemplate({
                    studentId: student.studentId,
                    scheduleId: template._id,
                });
                messages.push(result.message);
            } catch (err) {
                failures.push({
                    studentId: student.studentId,
                    text: `${student.fullName}: ${errorMessage(err, "Assignment failed")}`,
                });
            }
        }

        // A bachelor template may file a request instead of assigning, so show what happened.
        if (messages.length === 1) showSuccess("Done", messages[0]);
        else if (messages.length > 1) {
            showSuccess(
                `Done for ${messages.length} students`,
                [...new Set(messages)].slice(0, 3).join(" · "),
            );
        }
        if (failures.length > 0) {
            setAssignError(failures.map((failure) => failure.text).join("\n"));
        }
        setSelectedIds(failures.map((failure) => failure.studentId));
        // Moved here to unpublish their old group: go back to that question.
        if (moveFrom && onMoved && failures.length === 0) {
            onMoved();
            return;
        }
        await Promise.all([load(), onChanged()]);
        setProgress(null);
        setSaving(false);
    }

    const body = (
        <Stack gap={20}>
            <Group justify="space-between" gap={8}>
                <Text fz="md" fw={500}>
                    Semester {template.semester} · {termNameOf(template.term)}
                </Text>
                {seatsLeft !== null && (
                    <Badge variant="light" color={seatsLeft > 5 ? "green" : "orange"}>
                        {plural(seatsLeft, "seat")} left
                    </Badge>
                )}
            </Group>

            {loadError && <ErrorState message={loadError} onRetry={() => void load()} />}
            {!students && !loadError && <LoadingState variant="list" rows={3} />}

            {students && (
                <>
                    {/* How many students the group has; who they are is not needed here */}
                    {members.length > 0 && (
                        <Text fz="sm">
                            <Text span inherit fw={600}>
                                {plural(members.length, "student")}
                            </Text>{" "}
                            {members.length === 1 ? "is" : "are"} in this group.
                        </Text>
                    )}

                    <Stack gap={8}>
                        <Group justify="space-between" gap={8}>
                            <Box>
                                <Text fw={600} fz="sm">
                                    Assign or reassign students
                                    {selected.length > 0 && ` (${selected.length} selected)`}
                                </Text>
                            </Box>
                            <Group gap={8}>
                                {selected.length > 0 && (
                                    <Button
                                        size="xs"
                                        variant="subtle"
                                        disabled={saving}
                                        onClick={() => setSelectedIds([])}
                                    >
                                        Clear
                                    </Button>
                                )}
                                {/* A chosen number of unassigned students, at random */}
                                {pickLimit > 0 && (
                                    <Group gap={6} wrap="nowrap">
                                        {/* Typing is free; leaving the box brings the number into
                                            range, and the most there can be is shown beside it. */}
                                        <NumberInput
                                            aria-label={`How many students to select, at most ${pickLimit}`}
                                            size="xs"
                                            w={64}
                                            min={1}
                                            max={pickLimit}
                                            clampBehavior="blur"
                                            allowDecimal={false}
                                            allowNegative={false}
                                            hideControls
                                            placeholder={String(suggested)}
                                            value={pickCount}
                                            onChange={setPickCount}
                                            disabled={saving}
                                        />
                                        <Text fz="xs" c="dimmed">
                                            of {pickLimit}
                                        </Text>
                                        <Button
                                            size="xs"
                                            variant="light"
                                            disabled={saving}
                                            onClick={selectRandom}
                                        >
                                            Select {wanted} at random
                                        </Button>
                                    </Group>
                                )}
                            </Group>
                        </Group>
                        {candidates.length === 0 ? (
                            <Text fz="sm" c="dimmed">
                                No other students can be assigned to this template.
                            </Text>
                        ) : (
                            <>
                                <TextInput
                                    aria-label="Search students"
                                    placeholder="Search by name, ID or group"
                                    leftSection={<IconSearch size={16} />}
                                    value={search}
                                    onChange={(event) => setSearch(event.currentTarget.value)}
                                    data-autofocus
                                />
                                <Paper withBorder radius="md">
                                    <ScrollArea.Autosize mah={260} type="auto">
                                        <Stack gap={2} p={6}>
                                            {matching.map((student) => (
                                                // The whole row selects the student, not only the box.
                                                <Checkbox.Card
                                                    key={student.studentId}
                                                    radius="md"
                                                    px={12}
                                                    py={8}
                                                    withBorder={false}
                                                    className="template-student-row"
                                                    disabled={saving}
                                                    checked={selectedIds.includes(
                                                        student.studentId,
                                                    )}
                                                    onChange={(checked) => {
                                                        setSelectedIds((current) =>
                                                            checked
                                                                ? [...current, student.studentId]
                                                                : current.filter(
                                                                      (id) =>
                                                                          id !== student.studentId,
                                                                  ),
                                                        );
                                                    }}
                                                >
                                                    <Group gap={12} wrap="nowrap">
                                                        <Checkbox.Indicator />
                                                        <div>
                                                            <Text fz="sm" fw={500}>
                                                                {student.fullName}
                                                            </Text>
                                                            <Text fz="xs" c="dimmed">
                                                                {student.studentId} ·{" "}
                                                                {groupText(student)}
                                                            </Text>
                                                        </div>
                                                    </Group>
                                                </Checkbox.Card>
                                            ))}
                                            {matching.length === 0 && (
                                                <Text fz="sm" c="dimmed">
                                                    No matching students
                                                </Text>
                                            )}
                                        </Stack>
                                    </ScrollArea.Autosize>
                                </Paper>
                            </>
                        )}
                    </Stack>

                    {moving.length > 0 && (
                        <Alert
                            color="orange"
                            title={`${plural(moving.length, "student")} will change group`}
                        >
                            {moving.map((student) => (
                                <Text key={student.studentId} fz="sm">
                                    {student.fullName} leaves{" "}
                                    {currentGroupText(student.currentGroup!)}
                                </Text>
                            ))}
                        </Alert>
                    )}
                    {overfull && (
                        <Alert color="orange">
                            You selected {plural(selected.length, "student")} but only{" "}
                            {plural(seatsLeft, "seat")} {seatsLeft === 1 ? "is" : "are"} left. Some
                            may not be assigned.
                        </Alert>
                    )}
                    {assignError && (
                        <Alert color="red" title="Not assigned" style={{ whiteSpace: "pre-line" }}>
                            {assignError}
                        </Alert>
                    )}
                </>
            )}

            <Group justify="flex-end">
                {/* On a page the Back link at the top leaves it; a dialog needs Close */}
                {!inline && (
                    <Button variant="subtle" disabled={saving} onClick={close}>
                        Close
                    </Button>
                )}
                <Button disabled={saving || selected.length === 0} onClick={() => void assign()}>
                    {progress
                        ? `Assigning ${progress.done} of ${progress.total}…`
                        : selected.length > 1
                          ? `Assign ${selected.length} students`
                          : "Assign student"}
                </Button>
            </Group>
        </Stack>
    );

    return (
        <>
            {inline ? (
                <Paper withBorder radius="lg" p={20}>
                    {body}
                </Paper>
            ) : (
                <Modal
                    opened
                    onClose={close}
                    size="lg"
                    title={`Students · ${templateName(template)}`}
                >
                    {body}
                </Modal>
            )}
        </>
    );
}
