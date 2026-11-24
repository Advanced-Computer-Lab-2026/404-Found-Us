import { useState } from "react";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import { removeAdvisor, type AdvisorSummary } from "../api/advisorManagement.ts";
import { errorMessage } from "../utils/errors.ts";
import { showSuccess } from "../utils/feedback.ts";

/** Req 12: asks before removing the advisor of a row. Keyed by advisor, so it starts fresh. */
export function RemoveAdvisorModal({
    advisor,
    onClose,
    onDone,
}: {
    advisor: AdvisorSummary | null;
    onClose: () => void;
    onDone: () => void;
}) {
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function submit() {
        if (!advisor) return;
        setSubmitting(true);
        setError(null);
        try {
            const { unassignedStudents: count } = await removeAdvisor(advisor.email);
            const students =
                count === 1
                    ? " 1 student now needs a new advisor."
                    : count > 1
                      ? ` ${count} students now need a new advisor.`
                      : "";
            showSuccess(
                "Advisor removed",
                `${advisor.fullName} was removed from the advising system.${students}`,
            );
            onDone();
        } catch (err) {
            setError(errorMessage(err, "The advisor could not be removed."));
            setSubmitting(false);
        }
    }

    const assigned = advisor?.caseload ?? 0;

    return (
        <Modal
            opened={advisor !== null}
            onClose={() => {
                if (!submitting) onClose();
            }}
            title="Remove advisor"
        >
            <Stack gap="md">
                <div>
                    <Text fw={600}>{advisor?.fullName}</Text>
                    <Text fz="sm" c="dimmed" style={{ overflowWrap: "anywhere" }}>
                        {advisor?.email}
                    </Text>
                </div>
                <Text fz="sm">
                    They will be removed from the advising system and notified by email. Their
                    previous actions are kept.
                    {assigned > 0 &&
                        ` ${assigned} assigned student${assigned === 1 ? "" : "s"} will need a new advisor.`}
                </Text>
                {error && (
                    <Alert color="red" icon={<IconAlertCircle size={18} />}>
                        {error}
                    </Alert>
                )}
                <Group justify="flex-end">
                    <Button variant="default" disabled={submitting} onClick={onClose}>
                        Cancel
                    </Button>
                    <Button color="red" loading={submitting} onClick={() => void submit()}>
                        Remove advisor
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
