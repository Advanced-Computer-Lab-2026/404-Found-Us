import { useState } from "react";
import { Avatar, Badge, Button, Group, Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconClipboardList, IconRobot } from "@tabler/icons-react";
import { canSubmit, type MySubmission, type StudentRewardTask } from "../../api/rewards.ts";
import { EmptyState, ErrorState, LoadingState } from "../ui/PageStates.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { SectionLabel } from "../ui/index.tsx";
import { daysUntil, formatDate } from "../../utils/format.ts";
import { TaskSubmitModal } from "./TaskSubmitModal.tsx";

function closesText(endsAt: string | null): string | null {
    if (!endsAt) return null;
    const days = daysUntil(endsAt);
    if (days === null) return null;
    if (days <= 0) return "Closes today";
    if (days === 1) return "Closes tomorrow";
    if (days <= 7) return `Closes in ${days} days`;
    return `Closes ${formatDate(endsAt)}`;
}

function SubmissionStatus({ submission }: { submission: MySubmission }) {
    if (submission.status === "approved") {
        return <StatusBadge status="approved" label={`Earned +${submission.pointsAwarded}`} />;
    }
    if (submission.status === "pending") {
        return <StatusBadge status="pending" label="Waiting for review" />;
    }
    return <StatusBadge status="rejected" label="Not approved" />;
}

function TaskCard({
    task,
    onOpen,
}: {
    task: StudentRewardTask;
    onOpen: (task: StudentRewardTask) => void;
}) {
    const submission = task.mySubmission;
    const open = canSubmit(submission);
    const closes = closesText(task.endsAt);
    const Icon = task.type === "survey" ? IconClipboardList : IconRobot;

    return (
        <Paper withBorder radius="lg" p="md">
            <Stack gap="sm" h="100%">
                <Group justify="space-between" wrap="nowrap" align="flex-start">
                    <Group gap="sm" wrap="nowrap" miw={0}>
                        <Avatar src={task.sponsor?.logoUrl} radius="md" size={36}>
                            {task.sponsor?.name.slice(0, 2).toUpperCase()}
                        </Avatar>
                        <Text fz="xs" c="dimmed" truncate>
                            {task.sponsor?.name ?? "Sponsor"}
                        </Text>
                    </Group>
                    <Badge size="lg" variant="light" color="green" style={{ flexShrink: 0 }}>
                        +{task.points} pts
                    </Badge>
                </Group>

                <div>
                    <Text fw={650}>{task.title}</Text>
                    {task.description && (
                        <Text fz="sm" c="dimmed" lineClamp={2}>
                            {task.description}
                        </Text>
                    )}
                </div>

                <Group gap={6}>
                    <Badge variant="light" color="gray" leftSection={<Icon size={12} />} tt="none">
                        {task.type === "survey"
                            ? `Survey · ${task.questions.length} question${task.questions.length === 1 ? "" : "s"}`
                            : "AI log"}
                    </Badge>
                    {closes && open && (
                        <Text fz="xs" c="orange.8">
                            {closes}
                        </Text>
                    )}
                </Group>

                {submission?.status === "rejected" && (
                    <Text fz="xs" c="dimmed">
                        {submission.reviewNote
                            ? `Reviewer: ${submission.reviewNote}`
                            : "Your log wasn't approved. You can send an improved one."}
                    </Text>
                )}

                <Group justify="flex-end" gap="sm" mt="auto">
                    {submission && <SubmissionStatus submission={submission} />}
                    {open && (
                        <Button size="xs" onClick={() => onOpen(task)}>
                            {submission
                                ? "Send again"
                                : task.type === "survey"
                                  ? "Take survey"
                                  : "Submit AI log"}
                        </Button>
                    )}
                </Group>
            </Stack>
        </Paper>
    );
}

/** Open sponsor tasks: the ones still to do first, then those already sent. */
export function EarnTasksTab({
    tasks,
    error,
    onRetry,
    onSubmitted,
}: {
    tasks: StudentRewardTask[] | null;
    error: string | null;
    onRetry: () => void;
    onSubmitted: (taskId: string, submission: MySubmission, balance: number) => void;
}) {
    const [open, setOpen] = useState<StudentRewardTask | null>(null);
    // A new key per opening, so the modal's answers start empty every time.
    const [modalKey, setModalKey] = useState(0);

    if (error) return <ErrorState message={error} onRetry={onRetry} />;
    if (!tasks) return <LoadingState variant="list" rows={4} />;
    if (tasks.length === 0) {
        return (
            <EmptyState
                framed
                icon={<IconClipboardList size={24} />}
                title="No tasks right now"
                text="New sponsor surveys and tasks will appear here."
            />
        );
    }

    // A rejected AI log can be sent again, so it stays under "To do".
    const todo = tasks.filter((task) => canSubmit(task.mySubmission));
    const done = tasks.filter((task) => !canSubmit(task.mySubmission));

    function openTask(task: StudentRewardTask) {
        setModalKey((count) => count + 1);
        setOpen(task);
    }

    return (
        <Stack gap="lg">
            <Stack gap="sm">
                <SectionLabel>To do · {todo.length}</SectionLabel>
                {todo.length === 0 ? (
                    <Text fz="sm" c="dimmed">
                        You've done every open task. Check back for new ones.
                    </Text>
                ) : (
                    <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
                        {todo.map((task) => (
                            <TaskCard key={task.id} task={task} onOpen={openTask} />
                        ))}
                    </SimpleGrid>
                )}
            </Stack>

            {done.length > 0 && (
                <Stack gap="sm">
                    <SectionLabel>Submitted · {done.length}</SectionLabel>
                    <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
                        {done.map((task) => (
                            <TaskCard key={task.id} task={task} onOpen={openTask} />
                        ))}
                    </SimpleGrid>
                </Stack>
            )}

            <TaskSubmitModal
                key={modalKey}
                task={open}
                onClose={() => setOpen(null)}
                onSubmitted={onSubmitted}
            />
        </Stack>
    );
}
