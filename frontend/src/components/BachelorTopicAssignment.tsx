import { useEffect, useState } from "react";
import { Alert, Badge, Button, Group, Paper, Select, Stack, Text } from "@mantine/core";
import {
    assignBachelorTopic,
    getStudentTopic,
    removeBachelorTopic,
    type StudentTopic,
} from "../api/bachelorTopics.ts";
import { showSuccess } from "../utils/feedback.ts";

type TopicAssignmentProps = {
    studentId: string;
    termId?: string;
    showEmpty?: boolean;
    /** Says the supervisor is not the advisor. Not for students who have no advisor. */
    advisorNote?: boolean;
    onChanged?: () => void;
};

export function BachelorTopicAssignment(props: TopicAssignmentProps) {
    return <TopicAssignment {...props} key={`${props.studentId}:${props.termId ?? "active"}`} />;
}

function TopicAssignment({
    studentId,
    termId,
    showEmpty = false,
    advisorNote = true,
    onChanged,
}: TopicAssignmentProps) {
    const [data, setData] = useState<StudentTopic | null>(null),
        [selected, setSelected] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null),
        [busy, setBusy] = useState(false),
        [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let active = true;
        getStudentTopic(studentId, termId)
            .then((d) => {
                if (active) {
                    setError(null);
                    setData(d);
                    setSelected(d.assignment?.topic?._id ?? null);
                }
            })
            .catch((e) => {
                if (active) {
                    setData(null);
                    setError(e instanceof Error ? e.message : "Unable to load topic");
                }
            });
        return () => {
            active = false;
        };
    }, [studentId, termId, attempt]);
    async function save(remove = false) {
        if (!data || (!remove && !selected)) return;
        setBusy(true);
        setError(null);
        try {
            if (remove) await removeBachelorTopic(studentId, data.termId);
            else await assignBachelorTopic(studentId, selected!);
            showSuccess(remove ? "Topic removed" : "Topic assigned");
            setAttempt((a) => a + 1);
            onChanged?.();
        } catch (e) {
            setError(e instanceof Error ? e.message : "Unable to update topic");
        } finally {
            setBusy(false);
        }
    }
    if (!showEmpty && !data?.assignment && !data?.projectCourseId) return null;
    const topic = data?.assignment?.topic;
    return (
        <Paper withBorder p="lg">
            <Stack gap="sm">
                <Group justify="space-between">
                    <Text fw={600}>Bachelor topic & supervisor</Text>
                    {topic && <Badge variant="light">Assigned</Badge>}
                </Group>
                {error && (
                    <Alert color="red">
                        {error}
                        <Button variant="subtle" size="xs" onClick={() => setAttempt((a) => a + 1)}>
                            Retry
                        </Button>
                    </Alert>
                )}
                {topic ? (
                    <>
                        <Text fw={600}>{topic.title}</Text>
                        <Text size="sm">
                            Supervisor: {topic.supervisor?.fullName ?? "Unavailable"}
                        </Text>
                        {topic.description && (
                            <Text size="sm" c="dimmed">
                                {topic.description}
                            </Text>
                        )}
                    </>
                ) : (
                    <Text size="sm" c="dimmed">
                        {data?.projectCourseId
                            ? "No topic assigned yet."
                            : "Choose a bachelor project first. Normal-student schedules activate after approval and settlement."}
                    </Text>
                )}
                {advisorNote && (
                    <Text size="xs" c="dimmed">
                        The topic supervisor is separate from the student's academic advisor.
                    </Text>
                )}
                {data?.canAssign && data.projectCourseId && (
                    <>
                        <Select
                            label="Topic"
                            placeholder="Choose an available topic"
                            value={selected}
                            onChange={setSelected}
                            searchable
                            disabled={busy}
                            data={data.topics.map((t) => ({
                                value: t._id,
                                label: `${t.title} · ${t.supervisor?.fullName ?? "Unavailable"} · ${Math.max(0, t.capacity - t.assignedCount)} ${t.capacity - t.assignedCount === 1 ? "place" : "places"} left`,
                                disabled:
                                    (!t.supervisor?.isActive || t.assignedCount >= t.capacity) &&
                                    t._id !== topic?._id,
                            }))}
                        />
                        <Group>
                            <Button
                                onClick={() => void save()}
                                loading={busy}
                                disabled={!selected || selected === topic?._id}
                            >
                                Assign topic
                            </Button>
                            {topic && (
                                <Button
                                    variant="subtle"
                                    color="red"
                                    disabled={busy}
                                    onClick={() => void save(true)}
                                >
                                    Remove assignment
                                </Button>
                            )}
                        </Group>
                        {data.topics.length === 0 && (
                            <Text size="sm" c="dimmed">
                                No active topics have been created for this project and term.
                            </Text>
                        )}
                    </>
                )}
            </Stack>
        </Paper>
    );
}
