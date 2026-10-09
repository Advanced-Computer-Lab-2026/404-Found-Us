import { useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Loader,
    Modal,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import { IconAlertCircle, IconCheck } from "@tabler/icons-react";
import { addAdvisor, removeAdvisor } from "../api/advisorManagement.ts";
import { useAdvisorLookup } from "../hooks/useAdvisorLookup.ts";

interface Props {
    mode: "add" | "remove";
    opened: boolean;
    onClose: () => void;
    onDone: () => void;
}

export function ManageAdvisorModal({ mode, opened, onClose, onDone }: Props) {
    const adding = mode === "add";
    const [email, setEmail] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const lookup = useAdvisorLookup(email, opened);
    const advisor = lookup.advisor;

    // Add needs an advisor who is out of the system; remove needs one who is in
    const canSubmit =
        advisor !== null && !submitting && advisor.inAdvisingSystem !== adding;

    const hint =
        advisor && advisor.inAdvisingSystem === adding && !success
            ? adding
                ? "This advisor is already in the advising system."
                : "This advisor is not in the advising system, so there is nothing to remove."
            : null;

    function handleClose() {
        setEmail("");
        setSuccess(null);
        setActionError(null);
        lookup.reset();
        onClose();
    }

    async function submit() {
        if (!advisor) {
            return;
        }

        setSubmitting(true);
        setActionError(null);
        setSuccess(null);

        try {
            if (adding) {
                await addAdvisor(advisor.email);
                setSuccess(
                    `${advisor.fullName} was added to the advising system. The advisor will be notified by email.`,
                );
            } else {
                const result = await removeAdvisor(advisor.email);
                const students =
                    result.unassignedStudents > 0
                        ? ` ${result.unassignedStudents} student(s) now need a new advisor.`
                        : "";
                setSuccess(
                    `${advisor.fullName} was removed from the advising system.${students}`,
                );
            }

            lookup.markStatus(adding);
            onDone();
        } catch (err) {
            setActionError(err instanceof Error ? err.message : "Something went wrong.");
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <Modal
            opened={opened}
            onClose={handleClose}
            title={adding ? "Add advisor" : "Remove advisor"}
            centered
            radius="lg"
        >
            <Stack gap="md">
                <Text fz={14} c="dimmed">
                    {adding
                        ? "Enter the advisor's GUC email to add them to the advising system."
                        : "Enter the advisor's GUC email to remove them from the advising system. Their previous actions are kept."}
                </Text>

                <TextInput
                    label="Advisor GUC email"
                    placeholder="name@guc.edu.eg"
                    value={email}
                    onChange={(event) => {
                        setEmail(event.currentTarget.value);
                        setSuccess(null);
                        setActionError(null);
                    }}
                    error={
                        lookup.typed !== "" && !lookup.valid
                            ? "Enter a valid @guc.edu.eg email"
                            : undefined
                    }
                    data-autofocus
                />

                {lookup.checking && (
                    <Group gap="xs">
                        <Loader size="xs" />
                        <Text fz={13} c="dimmed">
                            Looking up advisor...
                        </Text>
                    </Group>
                )}

                {lookup.error && (
                    <Alert color="red" icon={<IconAlertCircle size={18} />}>
                        {lookup.error}
                    </Alert>
                )}

                {advisor && (
                    <Box
                        p="md"
                        style={{
                            border: "1px solid var(--mantine-color-gray-3)",
                            borderRadius: 12,
                        }}
                    >
                        <Text fz={12} c="dimmed">
                            Full name
                        </Text>
                        <Text fw={600} fz={16}>
                            {advisor.fullName}
                        </Text>
                        <Text fz={13} c="dimmed">
                            {advisor.email}
                        </Text>
                        <Badge
                            mt="xs"
                            variant="light"
                            color={advisor.inAdvisingSystem ? "green" : "gray"}
                        >
                            {advisor.inAdvisingSystem
                                ? "In the advising system"
                                : "Not in the advising system"}
                        </Badge>
                    </Box>
                )}

                {hint && (
                    <Text fz={13} c="orange">
                        {hint}
                    </Text>
                )}

                {actionError && (
                    <Alert color="red" icon={<IconAlertCircle size={18} />}>
                        {actionError}
                    </Alert>
                )}

                {success && (
                    <Alert color="green" icon={<IconCheck size={18} />}>
                        {success}
                    </Alert>
                )}

                <Group justify="flex-end">
                    <Button variant="default" onClick={handleClose}>
                        Close
                    </Button>
                    <Button
                        color={adding ? "brand" : "red"}
                        loading={submitting}
                        disabled={!canSubmit}
                        onClick={() => void submit()}
                    >
                        {adding ? "Add advisor" : "Remove advisor"}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}