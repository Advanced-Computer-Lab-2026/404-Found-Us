import { useState } from "react";
import { Button, Group, Modal, Stack, Text, Textarea } from "@mantine/core";
import { IconCheck, IconMessage } from "@tabler/icons-react";
import { ErrorState, Panel } from "./ui/index.tsx";
import { ApiError } from "../api/client.ts";
import { acceptMySchedule, requestScheduleChange, type WeeklySchedule } from "../api/schedules.ts";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

/**
 * Accept or request a change while an advising schedule is ready for review.
 * Accept makes it official. A comment sends it back to the advisor as a draft.
 */
export function ScheduleReviewActions({
    onAccepted,
    onChangeRequested,
}: {
    onAccepted: (schedule: WeeklySchedule) => void;
    onChangeRequested: (message: string) => void;
}) {
    const [accepting, setAccepting] = useState(false);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [opened, setOpened] = useState(false);
    const [comment, setComment] = useState("");

    async function handleAccept() {
        setAccepting(true);
        setError(null);
        try {
            onAccepted(await acceptMySchedule());
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setAccepting(false);
        }
    }

    async function handleRequestChange() {
        const trimmed = comment.trim();
        if (!trimmed) {
            setError("Describe the change you need");
            return;
        }

        setSending(true);
        setError(null);
        try {
            const result = await requestScheduleChange(trimmed);
            setOpened(false);
            setComment("");
            onChangeRequested(result.message);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSending(false);
        }
    }

    return (
        <Panel
            title="Review your schedule"
            description="Accept it to make this your official schedule, or request a change and describe what you need."
        >
            <Stack gap={12}>
                {error && !opened && <ErrorState message={error} />}
                <Group gap={12}>
                    <Button
                        variant="filled"
                        color="brand"
                        leftSection={<IconCheck size={16} />}
                        loading={accepting}
                        onClick={() => void handleAccept()}
                    >
                        Accept schedule
                    </Button>
                    <Button
                        variant="default"
                        leftSection={<IconMessage size={16} />}
                        onClick={() => {
                            setError(null);
                            setOpened(true);
                        }}
                    >
                        Request change
                    </Button>
                </Group>
            </Stack>

            <Modal opened={opened} onClose={() => setOpened(false)} title="Request a change">
                <Stack gap={14}>
                    <Text fz={14} c="dimmed">
                        Tell your advisor what to change. The schedule goes back to them and stays
                        hidden until they mark it ready again.
                    </Text>
                    {error && <ErrorState message={error} />}
                    <Textarea
                        label="What should change?"
                        placeholder="Please move the Tuesday lecture to Thursday morning."
                        minRows={4}
                        maxLength={1000}
                        value={comment}
                        onChange={(event) => setComment(event.currentTarget.value)}
                        required
                    />
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setOpened(false)}>
                            Cancel
                        </Button>
                        <Button loading={sending} onClick={() => void handleRequestChange()}>
                            Send to advisor
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Panel>
    );
}
