import { useState } from "react";
import { Alert, Button, Group, Modal, Select, Stack, Text } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import {
    assignAdvisor,
    type AdvisorSummary,
    type AssignmentRow,
} from "../api/advisorManagement.ts";

interface Props {
    /** The students to assign. One shows their details; several are assigned together. Empty closes it. */
    students: AssignmentRow[];
    advisors: AdvisorSummary[];
    onClose: () => void;
    /** `message` is empty when no one was assigned; `failures` names who could not be. */
    onDone: (message: string, failures?: string[]) => void;
}

export function AssignAdvisorModal({ students, advisors, onClose, onDone }: Props) {
    const [advisorId, setAdvisorId] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // A single student keeps the original single-student modal.
    const student = students.length === 1 ? (students[0] ?? null) : null;
    const currentId = student?.assignedAdvisor?.id ?? null;

    // Req 14: the advisors by name; the student's current one cannot be chosen again.
    const options = [...advisors]
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
        .map((advisor) => ({
            value: advisor.id,
            label: advisor.fullName,
            disabled: advisor.id === currentId,
        }));

    async function submitOne(one: AssignmentRow, chosenId: string) {
        try {
            const result = await assignAdvisor(one.studentId, chosenId);
            const kept = result.reassigned
                ? " The student's schedule, requests, plans and advisor history were kept."
                : "";

            onDone(
                `${result.assignedAdvisor.fullName} is now the advisor of ${result.fullName}.${kept}`,
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : "Something went wrong.");
        }
    }

    // One at a time, so each student gets the same checks, history entry and advisor
    // notification as a single assignment, and one failure does not stop the rest.
    async function submitMany(chosenId: string) {
        const advisorName =
            advisors.find((advisor) => advisor.id === chosenId)?.fullName ?? "The advisor";
        let assigned = 0;
        let skipped = 0;
        const failures: string[] = [];

        for (const item of students) {
            // Already with this advisor: nothing to change, so not a failure.
            if (item.assignedAdvisor?.id === chosenId) {
                skipped += 1;
                continue;
            }
            try {
                await assignAdvisor(item.studentId, chosenId);
                assigned += 1;
            } catch (err) {
                failures.push(
                    `${item.fullName}: ${err instanceof Error ? err.message : "Something went wrong."}`,
                );
            }
        }

        const parts: string[] = [];
        if (assigned > 0) {
            parts.push(
                `${advisorName} is now the advisor of ${assigned} student${assigned === 1 ? "" : "s"}.`,
            );
        }
        if (skipped > 0) {
            parts.push(
                `${skipped} student${skipped === 1 ? " already had" : "s already had"} this advisor.`,
            );
        }
        onDone(parts.join(" "), failures);
    }

    async function submit() {
        if (students.length === 0 || !advisorId) {
            return;
        }

        setSubmitting(true);
        setError(null);

        try {
            if (student) await submitOne(student, advisorId);
            else await submitMany(advisorId);
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <Modal
            opened={students.length > 0}
            onClose={onClose}
            title={student?.assignedAdvisor ? "Reassign advisor" : "Assign advisor"}
        >
            <Stack gap="md">
                {student ? (
                    <div>
                        <Text fw={600} fz="md">
                            {student.fullName}
                        </Text>

                        <Text fz="xs" c="dimmed">
                            {student.studentId} · {student.email}
                        </Text>

                        <Text fz="xs" c="dimmed" mt={4}>
                            Current advisor: {student.assignedAdvisor?.fullName ?? "Unassigned"}
                        </Text>
                    </div>
                ) : (
                    <div>
                        <Text fw={600} fz="md">
                            {students.length} students selected
                        </Text>
                        <Text fz="xs" c="dimmed" lineClamp={3}>
                            {students.map((item) => item.fullName).join(", ")}
                        </Text>
                    </div>
                )}

                <Select
                    label="New advisor"
                    placeholder="Choose an advisor"
                    data={options}
                    value={advisorId}
                    onChange={setAdvisorId}
                    searchable
                    nothingFoundMessage="No advisors in the advising system"
                />

                {error && (
                    <Alert color="red" icon={<IconAlertCircle size={18} />}>
                        {error}
                    </Alert>
                )}

                <Group justify="flex-end">
                    <Button variant="default" onClick={onClose}>
                        Cancel
                    </Button>

                    <Button
                        loading={submitting}
                        disabled={advisorId === null}
                        onClick={() => void submit()}
                    >
                        Confirm
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
