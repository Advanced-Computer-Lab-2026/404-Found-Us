import { useState } from "react";
import { Alert, Badge, Box, Button, Group, Modal, Stack, Text, TextInput } from "@mantine/core";
import { IconAlertCircle, IconCheck } from "@tabler/icons-react";
import { addAdvisor } from "../api/advisorManagement.ts";
import { useAdvisorLookup } from "../hooks/useAdvisorLookup.ts";
import { LoadingState } from "./ui/PageStates.tsx";

interface Props {
    opened: boolean;
    onClose: () => void;
    onDone: () => void;
}

export function AddAdvisorModal({ opened, onClose, onDone }: Props) {
    const [email, setEmail] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const lookup = useAdvisorLookup(email, opened);
    const advisor = lookup.advisor;

    const canSubmit = advisor !== null && !submitting && !advisor.inAdvisingSystem;

    const hint =
        advisor && advisor.inAdvisingSystem && !success
            ? "This advisor is already in the advising system."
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
            await addAdvisor(advisor.email);
            setSuccess(
                `${advisor.fullName} was added to the advising system. The advisor will be notified by email.`,
            );

            lookup.markStatus(true);
            onDone();
        } catch (err) {
            setActionError(err instanceof Error ? err.message : "Something went wrong.");
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <Modal opened={opened} onClose={handleClose} title="Add advisor">
            <Stack gap="md">
                <Text fz="sm" c="dimmed">
                    Enter the advisor&apos;s GUC email to add them to the advising system.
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
                    <LoadingState variant="list" rows={3} label="Looking up advisor" />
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
                        <Text fz="xs" c="dimmed">
                            Full name
                        </Text>
                        <Text fw={600} fz="md">
                            {advisor.fullName}
                        </Text>
                        <Text fz="xs" c="dimmed">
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
                    <Text fz="xs" c="orange">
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
                        loading={submitting}
                        disabled={!canSubmit}
                        onClick={() => void submit()}
                    >
                        Add advisor
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
