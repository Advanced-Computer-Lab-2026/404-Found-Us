import { useNavigate } from "react-router";
import { Anchor, Button, CopyButton, Group, Paper, Stack, Text } from "@mantine/core";
import { IconCheck, IconCopy } from "@tabler/icons-react";
import type { Form } from "../../api/forms.ts";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { formLink } from "../../utils/formLinks.ts";

export function FormShareCard({ form, onClose }: { form: Form; onClose: () => void }) {
    const link = formLink(form.publicId);
    const navigate = useNavigate();
    return (
        <Paper p={20}>
            <Stack gap={10}>
                <Group justify="space-between">
                    <Group gap={8}>
                        <Text fw={600}>Share link</Text>
                        <StatusBadge status={form.status} />
                    </Group>
                    <Group gap={8}>
                        <Button
                            size="compact-sm"
                            variant="light"
                            onClick={() => navigate(`/forms/${form.id}/results`)}
                        >
                            View results
                        </Button>
                        {form.status === "Published" && (
                            <Button size="compact-sm" variant="light" color="red" onClick={onClose}>
                                Close form
                            </Button>
                        )}
                    </Group>
                </Group>
                <Group wrap="nowrap">
                    <Anchor
                        href={link}
                        target="_blank"
                        rel="noreferrer"
                        size="sm"
                        style={{ flex: 1, wordBreak: "break-all" }}
                    >
                        {link}
                    </Anchor>
                    <CopyButton value={link}>
                        {({ copied, copy }) => (
                            <Button
                                size="xs"
                                variant="default"
                                leftSection={
                                    copied ? <IconCheck size={14} /> : <IconCopy size={14} />
                                }
                                onClick={copy}
                            >
                                {copied ? "Copied" : "Copy link"}
                            </Button>
                        )}
                    </CopyButton>
                </Group>
                <Text size="xs" c="dimmed">
                    {form.status === "Closed"
                        ? "This form is closed and cannot be edited."
                        : (form.responseCount ?? 0) > 0
                          ? `${form.responseCount} ${form.responseCount === 1 ? "response received" : "responses received"}. Questions, audience and response rules are locked. You can still edit the title, description and closing date.`
                          : "No responses yet. You can edit all fields. Saved changes go live immediately."}
                </Text>
            </Stack>
        </Paper>
    );
}
