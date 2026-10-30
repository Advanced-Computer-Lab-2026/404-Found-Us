import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Divider,
    Grid,
    Group,
    Loader,
    Paper,
    Stack,
    Text,
    Title,
    Tooltip,
} from "@mantine/core";
import {
    IconArrowLeft,
    IconChevronRight,
} from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import {
    getStudentById,
    type StudentDetails,
} from "../api/students.ts";
import {
    getActiveTerm,
    getTerm,
    type Term,
} from "../api/terms.ts";
import {
    getAdvisingSchedule,
    type AdvisingSchedule,
} from "../api/advisingSchedules.ts";

interface PageData {
    student: StudentDetails;
    term: Term;
    schedule: AdvisingSchedule;
}

const statusLabels = {
    draft: "Draft",
    ready_for_review: "Ready for Student Review",
    processed: "Processed",
};

function formatSavedTime(value: string): string {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Saved time unavailable";
    }

    const time = date.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
    });

    if (date.toDateString() === new Date().toDateString()) {
        return `Saved at ${time}`;
    }

    const day = date.toLocaleDateString([], {
        day: "numeric",
        month: "short",
        year: "numeric",
    });

    return `Saved ${day} at ${time}`;
}

export function AdvisingCourseSelectionPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [searchParams] = useSearchParams();
    const termId = searchParams.get("termId");

    const [data, setData] = useState<PageData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            setLoading(true);
            setError(null);
            setData(null);

            try {
                if (!studentId) {
                    throw new Error("Student ID is missing.");
                }

                const [student, term] = await Promise.all([
                    getStudentById(studentId),
                    termId !== null
                        ? getTerm(termId)
                        : getActiveTerm(),
                ]);

                if (!term) {
                    throw new Error(
                        "No active academic term is configured.",
                    );
                }

                const schedule = await getAdvisingSchedule(
                    studentId,
                    term._id,
                );

                if (!schedule) {
                    throw new Error(
                        "No advising schedule exists for this student and term. Return to the student profile to create a draft.",
                    );
                }

                if (!cancelled) {
                    setData({ student, term, schedule });
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Unable to load the advising schedule.",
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
    }, [studentId, termId, attempt]);

    const selectedCourses = data
        ? [
              ...data.schedule.mandatoryCourses.map((course) => ({
                  ...course,
                  category: "Mandatory",
              })),
              ...data.schedule.additionalCourses.map((course) => ({
                  ...course,
                  category: "Additional",
              })),
          ]
        : [];

    const selectedHours = selectedCourses.reduce(
        (total, course) => total + course.creditHours,
        0,
    );

    const isReadOnly =
        data !== null &&
        (
            data.schedule.status !== "draft" ||
            !data.term.isActive
        );

    return (
        <Stack gap={24}>
            {/* Keep back navigation close to the page heading. */}
            <Stack gap={8}>
                <Button
                    component={Link}
                    to={`/advising-students/${encodeURIComponent(
                        studentId ?? "",
                    )}`}
                    variant="subtle"
                    color="gray"
                    size="compact-sm"
                    leftSection={<IconArrowLeft size={16} />}
                    styles={{ root: { paddingLeft: 0 } }}
                    style={{ alignSelf: "flex-start" }}
                >
                    Back to Student
                </Button>

                <Stack gap={4}>
                    <AppHeader
                        title="Select Courses"
                        subtitle=""
                    />

                    {data ? (
                        <Group gap={8}>
                            <Text size="sm" fw={600}>
                                {data.student.fullName}
                            </Text>

                            <Text size="sm" c="dimmed">
                                · {data.student.studentId}
                            </Text>

                            <Text size="sm" c="dimmed">
                                · {data.term.name}
                            </Text>
                        </Group>
                    ) : (
                        <Text size="sm" c="dimmed">
                            Advising schedule · {studentId ?? ""}
                        </Text>
                    )}
                </Stack>
            </Stack>

            {loading ? (
                <Group justify="center" py={60}>
                    <Loader color="brand" />

                    <Text size="sm" c="dimmed">
                        Loading advising schedule…
                    </Text>
                </Group>
            ) : error ? (
                <Alert color="red" title="Unable to load schedule">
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
            ) : data ? (
                <>
                    {/* Stage indicator */}
                    <Group
                        gap="sm"
                        pb="md"
                        style={{
                            borderBottom:
                                "1px solid var(--mantine-color-gray-3)",
                        }}
                    >
                        <Badge
                            color="brand"
                            variant="light"
                            size="lg"
                            radius="sm"
                            tt="none"
                        >
                            1 · Courses
                        </Badge>

                        <IconChevronRight size={14} color="gray" />

                        <Text size="sm" c="dimmed">
                            2 · Slots
                        </Text>

                        <IconChevronRight size={14} color="gray" />

                        <Text size="sm" c="dimmed">
                            3 · Review
                        </Text>
                    </Group>

                    {isReadOnly && (
                        <Alert color="blue" title="Read-only schedule">
                            {data.schedule.status !== "draft"
                                ? "This schedule is no longer a draft and cannot be edited here."
                                : "This academic term is inactive. You can view the saved draft."}
                        </Alert>
                    )}

                    <Grid align="flex-start">
                        {/* Available courses */}
                        <Grid.Col span={{ base: 12, lg: 8 }}>
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-1)",
                                }}
                            >
                                <Stack gap="md">
                                    <Box>
                                        <Title order={4}>
                                            Course Selection
                                        </Title>

                                        <Text
                                            size="sm"
                                            c="dimmed"
                                            mt={4}
                                        >
                                            Address mandatory courses
                                            before adding additional
                                            courses.
                                        </Text>
                                    </Box>

                                    <Divider />

                                    <Text size="sm" c="dimmed">
                                        Mandatory and additional
                                        courses will appear here.
                                    </Text>
                                </Stack>
                            </Paper>
                        </Grid.Col>

                        {/* Selected courses */}
                        <Grid.Col span={{ base: 12, lg: 4 }}>
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-1)",
                                }}
                            >
                                <Stack gap="md">
                                    <Group
                                        justify="space-between"
                                        align="center"
                                        gap="sm"
                                    >
                                        <Title order={4}>
                                            Selected Courses
                                        </Title>

                                        <Badge
                                            variant="light"
                                            color={
                                                data.schedule.status ===
                                                "processed"
                                                    ? "green"
                                                    : "brand"
                                            }
                                            tt="none"
                                        >
                                            {
                                                statusLabels[
                                                    data.schedule.status
                                                ]
                                            }
                                        </Badge>
                                    </Group>

                                    <Text size="sm" c="dimmed">
                                        {selectedCourses.length}{" "}
                                        {selectedCourses.length === 1
                                            ? "course"
                                            : "courses"}{" "}
                                        selected
                                    </Text>

                                    <Group justify="space-between">
                                        <Text size="sm" c="dimmed">
                                            Selected credit hours
                                        </Text>

                                        <Text fw={600}>
                                            {selectedHours}
                                        </Text>
                                    </Group>

                                    <Divider />

                                    {selectedCourses.length === 0 ? (
                                        <Stack gap={4}>
                                            <Text size="sm" fw={500}>
                                                No courses selected
                                            </Text>

                                            <Text size="sm" c="dimmed">
                                                {isReadOnly
                                                    ? "This schedule contains no saved courses."
                                                    : "Start by selecting mandatory courses."}
                                            </Text>
                                        </Stack>
                                    ) : (
                                        <Stack gap="sm">
                                            {selectedCourses.map(
                                                (course) => (
                                                    <Group
                                                        key={course.course}
                                                        justify="space-between"
                                                        align="flex-start"
                                                        wrap="nowrap"
                                                    >
                                                        <Box
                                                            style={{
                                                                minWidth: 0,
                                                            }}
                                                        >
                                                            <Text
                                                                size="sm"
                                                                fw={600}
                                                            >
                                                                {
                                                                    course.courseCode
                                                                }
                                                            </Text>

                                                            <Text
                                                                size="sm"
                                                                c="dimmed"
                                                            >
                                                                {
                                                                    course.courseName
                                                                }
                                                            </Text>

                                                            <Text
                                                                size="xs"
                                                                c="dimmed"
                                                            >
                                                                {
                                                                    course.category
                                                                }
                                                            </Text>
                                                        </Box>

                                                        <Text
                                                            size="sm"
                                                            style={{
                                                                whiteSpace:
                                                                    "nowrap",
                                                            }}
                                                        >
                                                            {
                                                                course.creditHours
                                                            }{" "}
                                                            hrs
                                                        </Text>
                                                    </Group>
                                                ),
                                            )}
                                        </Stack>
                                    )}

                                    <Divider />

                                    <Tooltip
                                        label={new Date(
                                            data.schedule.updatedAt,
                                        ).toLocaleString()}
                                        withArrow
                                    >
                                        <Text
                                            size="xs"
                                            c="dimmed"
                                            tabIndex={0}
                                            style={{
                                                alignSelf: "flex-start",
                                            }}
                                        >
                                            {formatSavedTime(
                                                data.schedule.updatedAt,
                                            )}
                                        </Text>
                                    </Tooltip>
                                </Stack>
                            </Paper>
                        </Grid.Col>
                    </Grid>
                </>
            ) : null}
        </Stack>
    );
}