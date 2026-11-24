import { useState } from "react";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { IconArrowBackUp } from "@tabler/icons-react";
import { withdrawExtraHoursRequest } from "../api/extraHours.ts";
import { showSuccess } from "../utils/feedback.ts";
export function WithdrawExtraHoursButton({
    requestId,
    onWithdrawn,
}: {
    requestId: string;
    onWithdrawn: () => void | Promise<void>;
}) {
    const [opened, setOpened] = useState(false),
        [saving, setSaving] = useState(false),
        [error, setError] = useState<string | null>(null);
    async function withdraw() {
        setSaving(true);
        setError(null);
        try {
            await withdrawExtraHoursRequest(requestId);
            await onWithdrawn();
            setOpened(false);
            showSuccess("Request withdrawn");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to withdraw request");
        } finally {
            setSaving(false);
        }
    }
    return (
        <>
            <Button
                variant="outline"
                color="red"
                size="sm"
                radius="md"
                leftSection={<IconArrowBackUp size={16} />}
                w="fit-content"
                onClick={() => {
                    setError(null);
                    setOpened(true);
                }}
            >
                Withdraw request
            </Button>
            <Modal
                opened={opened}
                onClose={() => {
                    if (!saving) setOpened(false);
                }}
                title="Withdraw pending extra-hours request?"
                centered
                radius="lg"
                closeOnClickOutside={!saving}
                closeOnEscape={!saving}
            >
                <Stack gap="md">
                    <Text size="sm">
                        Withdraw this request before the Coordinator decides it. Your existing draft
                        courses and wallet stay unchanged. The withdrawn request remains in history,
                        and you can submit a new request.
                    </Text>
                    {error && <Alert color="red">{error}</Alert>}
                    <Group justify="flex-end">
                        <Button
                            variant="default"
                            radius="md"
                            disabled={saving}
                            onClick={() => setOpened(false)}
                        >
                            Keep request
                        </Button>
                        <Button
                            color="red"
                            variant="filled"
                            radius="md"
                            loading={saving}
                            onClick={() => void withdraw()}
                        >
                            Withdraw request
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </>
    );
}
