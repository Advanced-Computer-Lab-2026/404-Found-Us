import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Loader,
    Stack,
    Text,
} from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";

import {
    getMandatoryCourseCandidates,
    type MandatoryCourseCandidate,
} from "../api/advisors.ts";

interface MandatoryCoursesCardProps {
    studentId: string;
    selectedCourseIds?: string[];
}

// Mandatory-course candidates displayed inside the course-selection panel.
export function MandatoryCoursesCard({
    studentId,
    selectedCourseIds = [],
}: MandatoryCoursesCardProps) {
    const [courses, setCourses] =
        useState<MandatoryCourseCandidate[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            setLoading(true);
            setError(null);
            setCourses([]);

            try {
                const result =
                    await getMandatoryCourseCandidates(studentId);

                if (!cancelled) {
                    setCourses(result);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load mandatory courses.",
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void load();

        return () => {
            cancelled = true;
        };
    }, [studentId, attempt]);

    if (loading) {
        return (
            <Group justify="center" py={24}>
                <Loader size="sm" color="brand" />

                <Text size="sm" c="dimmed">
                    Loading mandatory courses…
                </Text>
            </Group>
        );
    }

    if (error) {
        return (
            <Alert
                icon={<IconAlertCircle size={18} />}
                color="red"
                title="Unable to load mandatory courses"
            >
                <Stack gap="sm">
                    <Text size="sm">{error}</Text>

                    <Button
                        variant="light"
                        color="red"
                        size="compact-sm"
                        onClick={() =>
                            setAttempt((value) => value + 1)
                        }
                        style={{ alignSelf: "flex-start" }}
                    >
                        Retry
                    </Button>
                </Stack>
            </Alert>
        );
    }

    if (courses.length === 0) {
        return (
            <Stack gap={4} py="sm">
                <Text size="sm" fw={500}>
                    No mandatory-course candidates
                </Text>

                <Text size="sm" c="dimmed">
                    No outstanding failed or unattended courses
                    remain after approved removals.
                </Text>
            </Stack>
        );
    }

    const selectedIds = new Set(selectedCourseIds);

    const selectedCount = courses.filter((course) =>
        selectedIds.has(course.courseId),
    ).length;

    return (
        <Stack gap="sm">
            <Group justify="space-between">
                <Text size="sm" fw={600}>
                    Mandatory Courses
                </Text>

                <Text size="xs" c="dimmed">
                    {selectedCount} of {courses.length} selected
                </Text>
            </Group>

            {courses.map((course) => {
                const selected = selectedIds.has(course.courseId);

                return (
                    <Group
                        key={course.courseId}
                        justify="space-between"
                        align="center"
                        gap="md"
                        px={14}
                        py={10}
                        style={{
                            border:
                                "1px solid var(--mantine-color-gray-2)",
                            borderRadius: 14,
                            background: selected
                                ? "var(--mantine-color-brand-0)"
                                : "white",
                        }}
                    >
                        <Box style={{ flex: 1, minWidth: 0 }}>
                            <Group gap={8}>
                                <Text size="sm" fw={600}>
                                    {course.courseCode}
                                </Text>

                                <Badge
                                    variant="light"
                                    radius="xl"
                                    size="sm"
                                    tt="none"
                                    fw={500}
                                    color={
                                        course.status === "failed"
                                            ? "red"
                                            : "orange"
                                    }
                                >
                                    {course.status === "failed"
                                        ? "Failed"
                                        : "Unattended"}
                                </Badge>
                            </Group>

                            <Text size="sm" c="dimmed" mt={3}>
                                {course.courseName}
                            </Text>
                        </Box>

                        <Text
                            size="sm"
                            fw={500}
                            style={{ whiteSpace: "nowrap" }}
                        >
                            {course.creditHours} credit hrs
                        </Text>

                        {selected && (
                            <Badge
                                variant="light"
                                color="brand"
                                tt="none"
                            >
                                Selected
                            </Badge>
                        )}
                    </Group>
                );
            })}

            <Text size="xs" c="dimmed">
                A mandatory course remains required unless its
                removal is approved.
            </Text>
        </Stack>
    );
}