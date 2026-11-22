import { useState } from "react";
import { Alert, Badge, Button, Group, Modal, Select, Stack, Text } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import {
    assignAdvisor,
    type AdvisorSummary,
    type AssignmentRow,
} from "../api/advisorManagement.ts";

interface Props {
    student: AssignmentRow | null;
    advisors: AdvisorSummary[];
    onClose: () => void;
    onDone: (message: string) => void;
}

export function AssignAdvisorModal({ student, advisors, onClose, onDone }: Props) {
    const [advisorId, setAdvisorId] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const currentId = student?.assignedAdvisor?.id ?? null;

    const options = [...advisors]
        .sort((a, b) => {
            if (a.caseload === undefined) return b.caseload === undefined ? 0 : 1;
            if (b.caseload === undefined) return -1;
            return a.caseload - b.caseload;
        })
        .map((advisor) => ({
            value: advisor.id,
            label: `${advisor.fullName} · ${
                advisor.caseload === undefined
                    ? "caseload unavailable"
                    : `${advisor.caseload} students`
            }`,
            disabled: advisor.id === currentId,
        }));

    async function submit() {
        if (!student || !advisorId) {
            return;
        }

        setSubmitting(true);
        setError(null);

        try {
            const result = await assignAdvisor(student.studentId, advisorId);
            const kept = result.reassigned
                ? " The student's schedule, requests, plans and advisor history were kept."
                : "";

            onDone(
                `${result.assignedAdvisor.fullName} is now the advisor of ${result.fullName}.${kept}`,
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : "Something went wrong.");
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <Modal
            opened={student !== null}
            onClose={onClose}
            title={student?.assignedAdvisor ? "Reassign advisor" : "Assign advisor"}
            centered
            radius="lg"
        >
            <Stack gap="md">
                <div>
                    <Text fw={600} fz={16}>
                        {student?.fullName}
                    </Text>

                    <Text fz={13} c="dimmed">
                        {student?.studentId} · {student?.email}
                    </Text>

                    <Text fz={13} c="dimmed" mt={4}>
                        Current advisor: {student?.assignedAdvisor?.fullName ?? "Unassigned"}
                    </Text>
                </div>

                <Select
                    label="New advisor"
                    placeholder="Choose an advisor"
                    data={options}
                    value={advisorId}
                    onChange={setAdvisorId}
                    searchable
                    nothingFoundMessage="No advisors in the advising system"
                    description="Sorted from the lowest current caseload. Counts are not capacity limits."
                    renderOption={({ option }) => {
                        const advisor = advisors.find((item) => item.id === option.value);
                        return (
                            <Group justify="space-between" wrap="nowrap" w="100%">
                                <Text fz={13}>{advisor?.fullName ?? option.label}</Text>
                                {advisor?.caseload === undefined ? (
                                    <Text fz={11} c="dimmed">
                                        Caseload unavailable
                                    </Text>
                                ) : (
                                    <Badge size="sm" variant="light" color="brand">
                                        {advisor.caseload} students
                                    </Badge>
                                )}
                            </Group>
                        );
                    }}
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
