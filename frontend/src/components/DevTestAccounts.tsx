import { Button, Modal, Stack, Text } from "@mantine/core";

// Only loaded when running locally (see LoginPage), so none of this reaches a
// deployed build.
const PASSWORD = "Password123!";

const ACCOUNTS = [
    { email: "admin@guc.edu.eg", role: "Administrator" },
    { email: "coordinator@guc.edu.eg", role: "Coordinator" },
    { email: "advisor1@guc.edu.eg", role: "Advisor" },
    { email: "advising1@student.guc.edu.eg", role: "Advising Student" },
    { email: "normal1@student.guc.edu.eg", role: "Normal Student" },
    { email: "inactive1@student.guc.edu.eg", role: "Normal Student (inactive)" },
];

export default function DevTestAccounts({
    opened,
    onClose,
    onPick,
}: {
    opened: boolean;
    onClose: () => void;
    onPick: (account: { email: string; password: string }) => void;
}) {
    return (
        <Modal opened={opened} onClose={onClose} title="Test accounts">
            <Stack gap={8}>
                {ACCOUNTS.map(({ email, role }) => (
                    <Button
                        key={email}
                        variant="default"
                        fullWidth
                        h="auto"
                        py={10}
                        justify="flex-start"
                        onClick={() => onPick({ email, password: PASSWORD })}
                    >
                        <Stack gap={2} align="flex-start">
                            <Text fz="sm" fw={500}>
                                {email}
                            </Text>
                            <Text fz="xs" c="dimmed">
                                {role}
                            </Text>
                        </Stack>
                    </Button>
                ))}
            </Stack>
        </Modal>
    );
}
