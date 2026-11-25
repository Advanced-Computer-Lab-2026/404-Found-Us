import { useCallback, useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Checkbox,
    Group,
    Modal,
    Paper,
    ScrollArea,
    SimpleGrid,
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
import { majorLabel } from "../../utils/majors.ts";
import { ErrorState, LoadingState } from "../ui/PageStates.tsx";
import { PersonCell } from "../ui/PersonCell.tsx";
import { groupLabel, plural, templateName } from "./templateDetails.ts";

/** How many students the quick selection adds at once. */
const BATCH_SIZE = 20;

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
}: {
    template: ScheduleTemplate;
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

    const load = useCallback(
        () =>
            getTemplateStudents(template._id)
                .then((result) => {
                    setStudents(result);
                    setLoadError(null);
                })
                .catch((err: unknown) =>
                    setLoadError(errorMessage(err, "Unable to load matching students")),
                ),
        [template._id],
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
    /** Only students without a group: moving someone is always chosen by hand. */
    const nextBatch = matching
        .filter((student) => !student.currentGroup && !selectedIds.includes(student.studentId))
        .slice(
            0,
            seatsLeft === null
                ? BATCH_SIZE
                : Math.min(BATCH_SIZE, Math.max(0, seatsLeft - selected.length)),
        );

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
        await Promise.all([load(), onChanged()]);
        setProgress(null);
        setSaving(false);
    }

    return (
        <Modal opened onClose={close} size="lg" title={`Students · ${templateName(template)}`}>
            <Stack gap={20}>
                <Group justify="space-between" gap={8}>
                    <Text fz="sm" c="dimmed">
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
                        <Stack gap={8}>
                            <Text fw={600} fz="sm">
                                In this group ({members.length})
                            </Text>
                            {members.length === 0 ? (
                                <Text fz="sm" c="dimmed">
                                    No students are assigned to this template yet.
                                </Text>
                            ) : (
                                <ScrollArea.Autosize mah={220} type="auto">
                                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={12}>
                                        {members.map((student) => (
                                            <PersonCell
                                                key={student.studentId}
                                                name={student.fullName}
                                                detail={student.studentId}
                                            />
                                        ))}
                                    </SimpleGrid>
                                </ScrollArea.Autosize>
                            )}
                        </Stack>

                        <Stack gap={8}>
                            <Group justify="space-between" gap={8}>
                                <Box>
                                    <Text fw={600} fz="sm">
                                        Assign or reassign students
                                        {selected.length > 0 && ` (${selected.length} selected)`}
                                    </Text>
                                    <Text fz="xs" c="dimmed">
                                        Normal Students in {majorLabel(template.major)}, semester{" "}
                                        {template.semester}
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
                                    {nextBatch.length > 0 && (
                                        <Button
                                            size="xs"
                                            variant="light"
                                            disabled={saving}
                                            onClick={() =>
                                                setSelectedIds((current) => [
                                                    ...current,
                                                    ...nextBatch.map(({ studentId }) => studentId),
                                                ])
                                            }
                                        >
                                            Select {nextBatch.length}
                                            {selected.length > 0 ? " more" : ""} not assigned
                                        </Button>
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
                                            <Stack gap={10} p={12}>
                                                {matching.map((student) => (
                                                    <Checkbox
                                                        key={student.studentId}
                                                        size="sm"
                                                        label={student.fullName}
                                                        description={`${student.studentId} · ${groupText(student)}`}
                                                        disabled={saving}
                                                        checked={selectedIds.includes(
                                                            student.studentId,
                                                        )}
                                                        onChange={(event) => {
                                                            const { checked } = event.currentTarget;
                                                            setSelectedIds((current) =>
                                                                checked
                                                                    ? [
                                                                          ...current,
                                                                          student.studentId,
                                                                      ]
                                                                    : current.filter(
                                                                          (id) =>
                                                                              id !==
                                                                              student.studentId,
                                                                      ),
                                                            );
                                                        }}
                                                    />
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
                                {plural(seatsLeft, "seat")} {seatsLeft === 1 ? "is" : "are"} left.
                                Some may not be assigned.
                            </Alert>
                        )}
                        {assignError && (
                            <Alert
                                color="red"
                                title="Not assigned"
                                style={{ whiteSpace: "pre-line" }}
                            >
                                {assignError}
                            </Alert>
                        )}
                    </>
                )}

                <Group justify="flex-end">
                    <Button variant="subtle" disabled={saving} onClick={close}>
                        Close
                    </Button>
                    <Button
                        disabled={saving || selected.length === 0}
                        onClick={() => void assign()}
                    >
                        {progress
                            ? `Assigning ${progress.done} of ${progress.total}…`
                            : selected.length > 1
                              ? `Assign ${selected.length} students`
                              : "Assign student"}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
