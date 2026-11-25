import { useCallback, useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Group,
    Modal,
    MultiSelect,
    ScrollArea,
    SimpleGrid,
    Stack,
    Text,
} from "@mantine/core";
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

function currentGroupText(group: NonNullable<TemplateStudent["currentGroup"]>): string {
    return [groupLabel(group.studyGroup), group.termName].filter(Boolean).join(", ");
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
    const [saving, setSaving] = useState(false);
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

    function close() {
        if (!saving) onClose();
    }

    /** Students are assigned one by one, so one failure does not undo the others. */
    async function assign() {
        setSaving(true);
        setAssignError(null);
        const messages: string[] = [];
        const failures: { studentId: string; text: string }[] = [];
        for (const student of selected) {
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

                        <MultiSelect
                            label="Assign or reassign students"
                            description={`Normal Students in ${majorLabel(template.major)}, semester ${template.semester}`}
                            placeholder={
                                selectedIds.length > 0 ? undefined : "Search by name, ID or group"
                            }
                            data={candidates.map((student) => ({
                                value: student.studentId,
                                label: `${student.fullName} · ${student.studentId} · ${
                                    student.currentGroup
                                        ? currentGroupText(student.currentGroup)
                                        : "not assigned"
                                }`,
                            }))}
                            value={selectedIds}
                            onChange={setSelectedIds}
                            searchable
                            clearable
                            hidePickedOptions
                            limit={50}
                            nothingFoundMessage="No matching students"
                            disabled={saving || candidates.length === 0}
                            data-autofocus
                        />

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
                        loading={saving}
                        disabled={selected.length === 0}
                        onClick={() => void assign()}
                    >
                        {selected.length > 1
                            ? `Assign ${selected.length} students`
                            : "Assign student"}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
