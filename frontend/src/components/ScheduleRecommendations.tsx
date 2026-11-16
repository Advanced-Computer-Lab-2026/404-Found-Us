import { useEffect, useState } from "react";
import { Badge, Button, Group, Stack, Text } from "@mantine/core";
import { ApiError } from "../api/client.ts";
import {
    addScheduleCourse,
    getScheduleRecommendations,
    type RecommendedCourse,
    type WeeklySchedule,
} from "../api/schedules.ts";
import { EmptyState, ErrorState, LoadingState, Panel, RecordRow } from "./ui/index.tsx";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

export function ScheduleRecommendations({
    studentId,
    scheduledCodes,
    canAdd,
    onAdded,
}: {
    studentId: string;
    scheduledCodes: string[];
    canAdd: boolean;
    onAdded: (schedule: WeeklySchedule) => void;
}) {
    const [courses, setCourses] = useState<RecommendedCourse[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [adding, setAdding] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        getScheduleRecommendations(studentId)
            .then((result) => {
                if (!cancelled) setCourses(result.courses);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [studentId]);

    async function handleAdd(courseCode: string) {
        setAdding(courseCode);
        setError(null);
        try {
            onAdded(await addScheduleCourse(studentId, courseCode));
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setAdding(null);
        }
    }

    return (
        <Panel
            title="Recommended courses"
            description="Failed and untaken core courses for this student. Add the ones you want. A missing prerequisite or a time clash is flagged and does not block the change."
        >
            <Stack gap={8}>
                {error && <ErrorState message={error} />}
                {!courses && !error && <LoadingState label="Loading recommendations…" />}
                {courses && courses.length === 0 && (
                    <EmptyState
                        title="No recommendations"
                        description="No failed or untaken core courses are left for this student."
                    />
                )}
                {courses?.map((course) => {
                    const placed = scheduledCodes.includes(course.courseCode);
                    const notes: string[] = [];
                    if (!course.hasOffering) {
                        notes.push("No published times this term. Add it, then assign each session.");
                    }
                    if (course.missingPrerequisites.length > 0) {
                        notes.push(
                            `Prerequisite not passed: ${course.missingPrerequisites.join(", ")}. You can still add it.`,
                        );
                    } else if (course.hasOffering) {
                        notes.push(
                            course.sessions
                                .map(
                                    (session) =>
                                        `${session.sessionType} ${session.day} ${session.startTime}–${session.endTime} ${session.location}`,
                                )
                                .join(" · "),
                        );
                    }
                    const note = notes.join(" ");

                    return (
                        <RecordRow key={course.courseCode}>
                            <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
                                <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
                                    <Group gap={8}>
                                        <Text fz={14} fw={650}>
                                            {course.courseCode} {course.courseName}
                                        </Text>
                                        <Badge color={course.priority === "failed" ? "red" : "gray"} variant="light">
                                            {course.priority === "failed" ? "Failed" : "Not taken"}
                                        </Badge>
                                    </Group>
                                    <Text fz={13} c="dimmed">
                                        {note}
                                    </Text>
                                </Stack>
                                {placed ? (
                                    <Badge variant="light" color="green">
                                        On the schedule
                                    </Badge>
                                ) : (
                                    <Button
                                        size="xs"
                                        variant="light"
                                        disabled={!canAdd}
                                        loading={adding === course.courseCode}
                                        onClick={() => void handleAdd(course.courseCode)}
                                    >
                                        Add
                                    </Button>
                                )}
                            </Group>
                        </RecordRow>
                    );
                })}
            </Stack>
        </Panel>
    );
}
