import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Loader,
    Stack,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import {
    IconCheck,
    IconAlertCircle,
    IconPlus,
    IconSearch,
} from "@tabler/icons-react";

import {
    getMandatoryCourseCandidates,
    type MandatoryCourseCandidate,
} from "../api/advisors.ts";

interface MandatoryCoursesCardProps {
    studentId: string;
    selectedCourseIds?: string[];
    addingCourseId: string | null;
    selectionDisabled: boolean;
    onAdd: (courseId: string) => void;
    layout?: "card" | "table";
    extraHoursCourseIds?: string[];
    requireExtraHours?: boolean;
    requestedCourseIds?: string[];
    extraHoursRequestStatus?: "Pending" | "Approved";
    onRequestExtraHours?: (courseId: string) => void;
}

export function MandatoryCoursesCard({
    studentId,
    selectedCourseIds = [],
    addingCourseId,
    selectionDisabled,
    onAdd,
    layout = "card",
    extraHoursCourseIds = [],
    requireExtraHours = false,
    requestedCourseIds = [],
    extraHoursRequestStatus = "Pending",
    onRequestExtraHours,
}: MandatoryCoursesCardProps) {
    const [courses, setCourses] =
        useState<MandatoryCourseCandidate[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [search, setSearch] = useState("");

    useEffect(() => {
        let cancelled = false;

        async function load() {
            setLoading(true);
            setError(null);
            setCourses([]);
            setSearch("");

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
                        onClick={() => setAttempt((value) => value + 1)}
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

    const query = search.trim().toLowerCase();
    const filteredCourses = courses.filter(
        (course) =>
            course.courseCode.toLowerCase().includes(query) ||
            course.courseName.toLowerCase().includes(query),
    );

    function statusBadge(course: MandatoryCourseCandidate) {
        return (
            <Badge
                variant="light"
                radius="xl"
                size="sm"
                tt="none"
                fw={500}
                color={course.status === "failed" ? "red" : "orange"}
            >
                {course.status === "failed" ? "Failed" : "Unattended"}
            </Badge>
        );
    }

    function courseAction(course: MandatoryCourseCandidate) {
        const selected = selectedIds.has(course.courseId);
        if (!selected && requestedCourseIds.includes(course.courseId)) {
            return <Badge variant="light" color="orange" tt="none" role="status">
                {extraHoursRequestStatus === "Pending" ? "Pending approval" : "Approved · not active"}
            </Badge>;
        }
        const requestExtra = !selected && extraHoursCourseIds.includes(course.courseId) && onRequestExtraHours;

        return (
            <Button
                variant="light"
                color="brand"
                size={layout === "table" ? "compact-sm" : "xs"}
                radius="md"
                leftSection={
                    selected ? (
                        <IconCheck size={14} />
                    ) : layout === "card" ? (
                        <IconPlus size={14} />
                    ) : undefined
                }
                loading={!selected && addingCourseId === course.courseId}
                disabled={
                    selected ||
                    selectionDisabled ||
                    (requireExtraHours && !selected && !requestExtra) ||
                    (
                        addingCourseId !== null &&
                        addingCourseId !== course.courseId
                    )
                }
                styles={{
                    root: selected
                        ? {
                              backgroundColor: "#eaf2ff",
                              color: "#527cb5",
                              opacity: 1,
                          }
                        : undefined,
                }}
                onClick={() => requestExtra ? onRequestExtraHours?.(course.courseId) : onAdd(course.courseId)}
                aria-label={
                    selected
                        ? `${course.courseCode} already added to draft`
                        : requestExtra ? `Request extra hours for ${course.courseCode}` : `Add ${course.courseCode} to draft`
                }
            >
                {selected ? "Added" : requestExtra ? "Request extra hours" : "Add"}
            </Button>
        );
    }

    if (layout === "table") {
        return (
            <Stack gap="md">
                <TextInput
                    aria-label="Search mandatory courses"
                    placeholder="Search course name or code"
                    leftSection={<IconSearch size={17} />}
                    value={search}
                    onChange={(event) =>
                        setSearch(event.currentTarget.value)
                    }
                    radius="md"
                    size="md"
                />

                <Table.ScrollContainer minWidth={440}>
                    <Table
                        verticalSpacing="lg"
                        horizontalSpacing="md"
                        styles={{
                            th: {
                                color: "#8894a8",
                                fontSize: 11,
                                textTransform: "uppercase",
                                letterSpacing: 1,
                                background: "#f7f9fc",
                                paddingTop: 10,
                                paddingBottom: 10,
                            },
                            td: {
                                borderColor: "#edf0f5",
                            },
                        }}
                    >
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>Course</Table.Th>
                                <Table.Th ta="right">
                                    Credit hrs
                                </Table.Th>
                                <Table.Th ta="right">
                                    Action
                                </Table.Th>
                            </Table.Tr>
                        </Table.Thead>

                        <Table.Tbody>
                            {filteredCourses.map((course) => (
                                <Table.Tr
                                    key={course.courseId}
                                    style={{
                                        backgroundColor: selectedIds.has(
                                            course.courseId,
                                        )
                                            ? "#f7f9fc"
                                            : undefined,
                                    }}
                                >
                                    <Table.Td>
                                        <Group gap={8}>
                                            <Text size="sm" fw={700}>
                                                {course.courseCode}
                                            </Text>
                                            {statusBadge(course)}
                                        </Group>

                                        <Text size="sm" c="dimmed" mt={4}>
                                            {course.courseName}
                                        </Text>
                                    </Table.Td>

                                    <Table.Td ta="right">
                                        <Text fw={600}>
                                            {course.creditHours}
                                        </Text>
                                    </Table.Td>

                                    <Table.Td ta="right">
                                        {courseAction(course)}
                                    </Table.Td>
                                </Table.Tr>
                            ))}
                        </Table.Tbody>
                    </Table>
                </Table.ScrollContainer>

                {filteredCourses.length === 0 && (
                    <Stack gap={4} py="xl" align="center">
                        <Text size="sm" fw={600}>
                            No matching courses
                        </Text>
                        <Text size="sm" c="dimmed">
                            Try another course name or code.
                        </Text>
                    </Stack>
                )}
            </Stack>
        );
    }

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

            {courses.map((course) => (
                <Group
                    key={course.courseId}
                    justify="space-between"
                    align="center"
                    gap="md"
                    px={14}
                    py={10}
                    style={{
                        border: "1px solid var(--mantine-color-gray-2)",
                        borderRadius: 14,
                        background: selectedIds.has(course.courseId)
                            ? "var(--mantine-color-brand-0)"
                            : "var(--mantine-color-body)",
                    }}
                >
                    <Box style={{ flex: 1, minWidth: 0 }}>
                        <Group gap={8}>
                            <Text size="sm" fw={600}>
                                {course.courseCode}
                            </Text>
                            {statusBadge(course)}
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

                    {courseAction(course)}
                </Group>
            ))}

            <Text size="xs" c="dimmed">
                A mandatory course remains required unless its
                removal is approved.
            </Text>
        </Stack>
    );
}
