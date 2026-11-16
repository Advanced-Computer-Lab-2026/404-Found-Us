import { useState } from "react";
import { Alert, Button, Group, Modal, Select, Stack, Text } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import {
    assignAdvisor,
    type AdvisorSummary,
    type AssignmentRow,
} from "../api/advisorManagement.ts";
import { RecordRow } from "./ui/index.tsx";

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

    const options = advisors.map((advisor) => ({
        value: advisor.id,
        label: `${advisor.fullName} (${advisor.email})`,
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
        >
            <Stack gap="md">
                <RecordRow>
                    <Text fw={600} fz={16}>
                        {student?.fullName}
                    </Text>

                    <Text fz={13} c="dimmed">
                        {student?.studentId} · {student?.email}
                    </Text>

                    <Text fz={13} c="dimmed" mt={4}>
                        Current advisor: {student?.assignedAdvisor?.fullName ?? "Unassigned"}
                    </Text>
                </RecordRow>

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
                        color="brand"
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
