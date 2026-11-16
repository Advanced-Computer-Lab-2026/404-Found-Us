import { useState } from "react";
import {
    Accordion,
    Alert,
    Badge,
    Box,
    Group,
    Loader,
    SimpleGrid,
    Stack,
    Text,
} from "@mantine/core";
import { IconBook2, IconClock, IconMapPin, IconUser } from "@tabler/icons-react";
import { EmptyState, ErrorState, Panel, RecordRow, StatStrip } from "./ui/index.tsx";
import { ApiError } from "../api/client.ts";
import {
    getCourseSessions,
    type CourseSessions,
    type RegisteredCourse,
} from "../api/scheduleCourses.ts";
import type { SessionType } from "../api/schedules.ts";
import { sessionTypeColor } from "./ui/status.ts";

const SESSION_LABELS: Record<SessionType, { label: string; color: string }> = {
    lecture: { label: "Lecture", color: sessionTypeColor("lecture") },
    tutorial: { label: "Tutorial", color: sessionTypeColor("tutorial") },
    lab: { label: "Lab", color: sessionTypeColor("lab") },
};

const SESSION_ORDER: SessionType[] = ["lecture", "tutorial", "lab"];

function creditLabel(creditHours: number | null): string {
    if (creditHours === null) return "Credit hours not set";
    return `${creditHours} credit ${creditHours === 1 ? "hour" : "hours"}`;
}

function SessionGroup({
    sessionType,
    sessions,
}: {
    sessionType: SessionType;
    sessions: CourseSessions["sessions"][SessionType];
}) {
    const { label, color } = SESSION_LABELS[sessionType];

    return (
        <RecordRow>
            <Stack gap={10}>
                <Group gap={8}>
                    <Badge color={color} variant="light">
                        {label}
                    </Badge>
                    <Text fz={12} c="dimmed">
                        {sessions.length === 0
                            ? "Not assigned"
                            : `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`}
                    </Text>
                </Group>

                {sessions.length === 0 && (
                    <Text fz={13} c="dimmed">
                        No {label.toLowerCase()} is assigned for this course.
                    </Text>
                )}

                {sessions.map((session) => (
                    <Stack
                        key={`${session.day}-${session.startTime}-${session.groupNumber}`}
                        gap={4}
                    >
                        <Text fz={14} fw={600}>
                            {session.day} · Group {session.groupNumber}
                        </Text>
                        <Group gap={6} wrap="nowrap">
                            <IconClock size={14} color="var(--app-text-muted)" />
                            <Text fz={13}>
                                {session.startTime} – {session.endTime}
                            </Text>
                        </Group>
                        <Group gap={6} wrap="nowrap">
                            <IconMapPin size={14} color="var(--app-text-muted)" />
                            <Text fz={13}>{session.location}</Text>
                        </Group>
                        <Group gap={6} wrap="nowrap">
                            <IconUser size={14} color="var(--app-text-muted)" />
                            <Text fz={13}>
                                {session.instructor ?? "Instructor to be announced"}
                            </Text>
                        </Group>
                    </Stack>
                ))}
            </Stack>
        </RecordRow>
    );
}

function CourseSessionDetails({
    sessions,
    error,
    loading,
}: {
    sessions?: CourseSessions;
    error?: string;
    loading: boolean;
}) {
    if (loading) {
        return (
            <Group justify="center" gap={10} py={20} role="status" aria-live="polite">
                <Loader color="brand" size="sm" />
                <Text fz={13} c="var(--app-text-muted)">
                    Loading sessions…
                </Text>
            </Group>
        );
    }

    if (error) return <ErrorState message={error} />;
    if (!sessions) return null;

    return (
        <SimpleGrid cols={{ base: 1, md: 3 }} spacing={12}>
            {SESSION_ORDER.map((sessionType) => (
                <SessionGroup
                    key={sessionType}
                    sessionType={sessionType}
                    sessions={sessions.sessions[sessionType]}
                />
            ))}
        </SimpleGrid>
    );
}

/**
 * Registered courses with their credit hours, the total registered credit hours,
 * and an expandable row per course that loads the assigned lecture, tutorial and
 * lab details on demand.
 */
export function RegisteredCourses({
    courses,
    totalCreditHours,
    creditHoursComplete,
}: {
    courses: RegisteredCourse[];
    totalCreditHours: number;
    creditHoursComplete: boolean;
}) {
    const [opened, setOpened] = useState<string | null>(null);
    const [loaded, setLoaded] = useState<Record<string, CourseSessions>>({});
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState<string | null>(null);

    async function loadSessions(courseCode: string) {
        setLoading(courseCode);
        try {
            const result = await getCourseSessions(courseCode);
            setLoaded((current) => ({ ...current, [courseCode]: result }));
        } catch (err) {
            setErrors((current) => ({
                ...current,
                [courseCode]: err instanceof ApiError ? err.message : "Could not load sessions",
            }));
        } finally {
            setLoading(null);
        }
    }

    function handleChange(value: string | null) {
        setOpened(value);
        if (value && !loaded[value] && !errors[value]) {
            void loadSessions(value);
        }
    }

    return (
        <Stack gap={16}>
            <StatStrip
                items={[
                    {
                        label: "Total registered credit hours",
                        value: totalCreditHours,
                        tone: "brand",
                    },
                    {
                        label: courses.length === 1 ? "Registered course" : "Registered courses",
                        value: courses.length,
                        tone: "gray",
                    },
                ]}
            />

            <Panel
                title="Registered courses"
                description="Select a course to see its lecture, tutorial, and lab details."
            >
                <Stack gap={14}>
                    {!creditHoursComplete && (
                        <Alert color="orange" variant="light">
                            Some courses have no credit hours recorded yet, so this total may be
                            incomplete.
                        </Alert>
                    )}

                    {courses.length === 0 && (
                        <EmptyState
                            icon={IconBook2}
                            title="No registered courses"
                            description="You have no registered courses for this term."
                        />
                    )}

                    {courses.length > 0 && (
                        <Accordion
                            value={opened}
                            onChange={handleChange}
                            variant="separated"
                            chevronPosition="right"
                            styles={{
                                item: {
                                    background: "var(--app-surface)",
                                    border: "1px solid var(--ui-line)",
                                    borderRadius: "var(--ui-radius-record)",
                                },
                                control: { borderRadius: "var(--ui-radius-record)" },
                            }}
                        >
                            {courses.map((course) => (
                                <Accordion.Item key={course.courseCode} value={course.courseCode}>
                                    <Accordion.Control icon={<IconBook2 size={18} />}>
                                        <Group
                                            justify="space-between"
                                            wrap="nowrap"
                                            pr={8}
                                            gap={12}
                                        >
                                            <Box miw={0}>
                                                <Text fz={14} fw={650}>
                                                    {course.courseCode}
                                                </Text>
                                                <Text fz={13} c="var(--app-text-muted)">
                                                    {course.courseName}
                                                </Text>
                                            </Box>
                                            <Badge
                                                variant="light"
                                                color={
                                                    course.creditHours === null ? "gray" : "brand"
                                                }
                                                size="lg"
                                                style={{ flexShrink: 0 }}
                                            >
                                                {creditLabel(course.creditHours)}
                                            </Badge>
                                        </Group>
                                    </Accordion.Control>
                                    <Accordion.Panel>
                                        <CourseSessionDetails
                                            sessions={loaded[course.courseCode]}
                                            error={errors[course.courseCode]}
                                            loading={loading === course.courseCode}
                                        />
                                    </Accordion.Panel>
                                </Accordion.Item>
                            ))}
                        </Accordion>
                    )}
                </Stack>
            </Panel>
        </Stack>
    );
}
