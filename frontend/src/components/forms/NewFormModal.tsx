import { useNavigate } from "react-router";
import { ActionIcon, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";
import { deleteTemplate, listTemplates, type FormTemplate } from "../../api/forms.ts";
import { useLoad } from "../../hooks/useLoad.ts";
import { errorMessage } from "../../utils/errors.ts";
import { showError } from "../../utils/feedback.ts";
import { ErrorState, LoadingState } from "../ui/PageStates.tsx";

/** Offered to every creator, next to the templates they saved themselves. */
function teamProjectTemplate(): Omit<FormTemplate, "id"> {
    const question = (
        type: "short_text" | "long_text" | "team",
        label: string,
        required: boolean,
    ) => ({ id: crypto.randomUUID(), type, label, required, options: [] });
    return {
        title: "Team project registration",
        description:
            "One member registers the team. Everyone invited must accept before the team is complete.",
        questions: [
            question("short_text", "Team name", true),
            { ...question("team", "Teammates (student IDs)", true), teamSize: { min: 2, max: 4 } },
            question("long_text", "Project idea", false),
        ],
        allowEdit: true,
        allowMultiple: false,
    };
}

export function NewFormModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
    const navigate = useNavigate();
    const { data, error, loading, reload } = useLoad(listTemplates, "", {
        enabled: opened,
        fallback: "Failed to load your templates.",
    });

    const start = (template?: Omit<FormTemplate, "id">) =>
        navigate("/forms/new", { state: template ? { template } : undefined });

    async function remove(id: string) {
        try {
            await deleteTemplate(id);
            reload();
        } catch (err) {
            showError("Could not delete the template", errorMessage(err));
        }
    }

    return (
        <Modal opened={opened} onClose={onClose} title="New form" centered>
            <Stack gap={8}>
                <Button variant="default" onClick={() => start()}>
                    Blank form
                </Button>
                <Button variant="default" onClick={() => start(teamProjectTemplate())}>
                    Team project registration
                </Button>
                <Text fw={600} size="sm" mt={8}>
                    My templates
                </Text>
                {error && <ErrorState message={error} onRetry={reload} />}
                {loading && !data && <LoadingState variant="list" rows={2} />}
                {data?.templates.length === 0 && (
                    <Text size="sm" c="dimmed">
                        Use "Save as template" in a form to add one.
                    </Text>
                )}
                {data?.templates.map((template) => (
                    <Group key={template.id} wrap="nowrap">
                        <Button
                            variant="default"
                            style={{ flex: 1 }}
                            onClick={() => start(template)}
                        >
                            {template.title}
                        </Button>
                        <ActionIcon
                            variant="subtle"
                            color="red"
                            aria-label={`Delete template ${template.title}`}
                            onClick={() => void remove(template.id)}
                        >
                            <IconTrash size={16} />
                        </ActionIcon>
                    </Group>
                ))}
            </Stack>
        </Modal>
    );
}
