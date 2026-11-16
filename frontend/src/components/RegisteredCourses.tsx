import { useState } from "react";
import {
    Accordion,
    Alert,
    Badge,
    Box,
    Center,
    Group,
    Loader,
    Paper,
    SimpleGrid,
    Stack,
    Text,
} from "@mantine/core";
import { IconBook2, IconClock, IconMapPin, IconUser } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import {
    getCourseSessions,
    type CourseSessions,
    type RegisteredCourse,
} from "../api/scheduleCourses.ts";
import type { SessionType } from "../api/schedules.ts";

const SESSION_LABELS: Record<SessionType, { label: string; color: string }> = {
    lecture: { label: "Lecture", color: "brand" },
    tutorial: { label: "Tutorial", color: "orange" },
    lab: { label: "Lab", color: "green" },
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
        <Paper radius="lg" p={16} bg="var(--paper-cool)">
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
                            <IconClock size={14} color="var(--mantine-color-gray-6)" />
                            <Text fz={13}>
                                {session.startTime} – {session.endTime}
                            </Text>
                        </Group>
                        <Group gap={6} wrap="nowrap">
                            <IconMapPin size={14} color="var(--mantine-color-gray-6)" />
                            <Text fz={13}>{session.location}</Text>
                        </Group>
                        <Group gap={6} wrap="nowrap">
                            <IconUser size={14} color="var(--mantine-color-gray-6)" />
                            <Text fz={13}>
                                {session.instructor ?? "Instructor to be announced"}
                            </Text>
                        </Group>
                    </Stack>
                ))}
            </Stack>
        </Paper>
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
            <Center py={24}>
                <Loader color="brand" size="sm" />
            </Center>
        );
    }

    if (error) return <Alert color="red">{error}</Alert>;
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
        <Paper radius="xl" p={24}>
            <Stack gap={20}>
                <Group justify="space-between" align="flex-end" wrap="wrap" gap={16}>
                    <Box>
                        <Text fz={18} fw={600}>
                            Registered courses
                        </Text>
                        <Text fz={13} c="dimmed">
                            Select a course to see its lecture, tutorial, and lab details.
                        </Text>
                    </Box>

                    <Paper radius="lg" px={20} py={14} bg="brand.0" withBorder={false}>
                        <Text fz={12} fw={600} c="brand.7" tt="uppercase">
                            Total registered credit hours
                        </Text>
                        <Group gap={8} align="baseline">
                            <Text fz={32} fw={700} lh={1.1} c="brand.8">
                                {totalCreditHours}
                            </Text>
                            <Text fz={13} c="brand.7">
                                across {courses.length}{" "}
                                {courses.length === 1 ? "course" : "courses"}
                            </Text>
                        </Group>
                    </Paper>
                </Group>

                {!creditHoursComplete && (
                    <Alert color="orange">
                        Some courses have no credit hours recorded yet, so this total may be
                        incomplete.
                    </Alert>
                )}

                {courses.length === 0 && (
                    <Text fz={14} c="dimmed">
                        You have no registered courses for this term.
                    </Text>
                )}

                {courses.length > 0 && (
                    <Accordion
                        value={opened}
                        onChange={handleChange}
                        variant="separated"
                        radius="lg"
                        chevronPosition="right"
                    >
                        {courses.map((course) => (
                            <Accordion.Item key={course.courseCode} value={course.courseCode}>
                                <Accordion.Control icon={<IconBook2 size={18} />}>
                                    <Group justify="space-between" wrap="nowrap" pr={8}>
                                        <Box>
                                            <Text fz={15} fw={600}>
                                                {course.courseCode}
                                            </Text>
                                            <Text fz={13} c="dimmed">
                                                {course.courseName}
                                            </Text>
                                        </Box>
                                        <Badge
                                            variant="light"
                                            color={course.creditHours === null ? "gray" : "brand"}
                                            size="lg"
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
        </Paper>
    );
}
