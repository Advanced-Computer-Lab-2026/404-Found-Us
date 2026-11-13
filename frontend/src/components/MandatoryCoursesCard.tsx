import { useEffect, useRef, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Loader,
    Modal,
    NativeSelect,
    SimpleGrid,
    Stack,
    Table,
    Text,
    Textarea,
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
    requestMandatoryCourseRemoval,
} from "../api/advisors.ts";
import { ApiError } from "../api/client.ts";

type CourseWithSemester = MandatoryCourseCandidate & {
    recommendedSemester?: number | null;
};

const mandatoryGroups = [
    { status: "failed", label: "Failed courses", empty: "No failed courses." },
    { status: "unattended", label: "Unattended courses", empty: "No unattended courses." },
] as const;

const removalReasons = [
    { value: "FIRST_MAKEUP_ELIGIBILITY", label: "First makeup eligibility" },
    { value: "SECOND_MAKEUP_ELIGIBILITY", label: "Second makeup eligibility" },
    { value: "CREDIT_HOUR_DEFERRAL", label: "Credit-hour deferral" },
    { value: "RESTRICTED_COURSE_PAIR", label: "Restricted course pair" },
    { value: "OTHER", label: "Other" },
];

interface RemovalErrors {
    reason?: string;
    text?: string;
    form?: string;
}

const removalTextLimit = 1000;

interface MandatoryCoursesCardProps {
    studentId: string;
    selectedCourseIds?: string[];
    addingCourseId?: string | null;
    selectionDisabled?: boolean;
    onAdd?: (courseId: string) => void;
    layout?: "card" | "table";
    canRequestRemoval?: boolean;
}

export function MandatoryCoursesCard({
    studentId,
    selectedCourseIds = [],
    addingCourseId = null,
    selectionDisabled = true,
    onAdd,
    layout = "card",
    canRequestRemoval = false,
}: MandatoryCoursesCardProps) {
    const [courses, setCourses] =
        useState<CourseWithSemester[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [search, setSearch] = useState("");
    const [pendingRemovals, setPendingRemovals] = useState<Set<string>>(
        () => new Set(),
    );
    const [removalTarget, setRemovalTarget] = useState<{
        studentId: string;
        course: MandatoryCourseCandidate;
    } | null>(null);
    const [removalReason, setRemovalReason] = useState<string | null>(null);
    const [removalText, setRemovalText] = useState("");
    const [removalErrors, setRemovalErrors] = useState<RemovalErrors>({});
    const removalReasonInput = useRef<HTMLSelectElement>(null);
    const removalTextInput = useRef<HTMLTextAreaElement>(null);
    const [submittingRemoval, setSubmittingRemoval] = useState(false);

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

    function openRemovalModal(course: MandatoryCourseCandidate) {
        if (!canRequestRemoval) return;

        setRemovalReason(null);
        setRemovalText("");
        setRemovalErrors({});
        setRemovalTarget({ studentId, course });
    }

    async function submitRemovalRequest() {
        if (
            !canRequestRemoval ||
            !removalTarget ||
            removalTarget.studentId !== studentId ||
            submittingRemoval
        ) {
            return;
        }

        const text = removalText.trim();
        const isOther = removalReason === "OTHER";
        const errors: RemovalErrors = {};

        if (!removalReason) {
            errors.reason = "Choose a removal reason.";
        }
        if (!text) {
            errors.text = isOther
                ? "Describe why this course should be removed."
                : "Explain why this reason applies to the course.";
        } else if (text.length > removalTextLimit) {
            errors.text = "Use 1,000 characters or fewer.";
        }

        if (!removalReason || errors.text) {
            setRemovalErrors(errors);
            if (!removalReason) {
                removalReasonInput.current?.focus();
            } else {
                removalTextInput.current?.focus();
            }
            return;
        }

        const { course } = removalTarget;
        setSubmittingRemoval(true);
        setRemovalErrors({});

        try {
            await requestMandatoryCourseRemoval(studentId, {
                courseId: course.courseId,
                reason: removalReason,
                ...(isOther ? { otherReason: text } : { explanation: text }),
            });
        } catch (error) {
            if (!(error instanceof ApiError && error.status === 409)) {
                if (error instanceof ApiError && (error.status === 400 || error.status === 422)) {
                    if (/^(explanation|other reason)\b/i.test(error.message)) {
                        setRemovalErrors({ text: error.message });
                    } else if (/makeup|credit.hour|restricted course pair/i.test(error.message)) {
                        setRemovalErrors({ reason: error.message });
                    } else {
                        setRemovalErrors({ form: error.message });
                    }
                } else if (error instanceof ApiError && error.status === 401) {
                    setRemovalErrors({ form: "Your session expired. Sign in again to submit the request." });
                } else if (error instanceof ApiError && error.status === 403) {
                    setRemovalErrors({ form: "Only advisors can submit course removal requests." });
                } else if (error instanceof ApiError) {
                    setRemovalErrors({
                        form: error.status >= 500
                            ? "The server returned an error. Your reason is still here. Try again in a moment."
                            : error.message,
                    });
                } else {
                    setRemovalErrors({ form: "Check your connection and try again. Your reason is still here." });
                }
                return;
            }
        } finally {
            setSubmittingRemoval(false);
        }

        setPendingRemovals((previous) =>
            new Set(previous).add(`${studentId}/${course.courseId}`),
        );
        setRemovalTarget(null);
    }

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
        if (!onAdd) return null;

        const selected = selectedIds.has(course.courseId);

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
                onClick={() => onAdd(course.courseId)}
                aria-label={
                    selected
                        ? `${course.courseCode} already added to draft`
                        : `Add ${course.courseCode} to draft`
                }
            >
                {selected ? "Added" : "Add"}
            </Button>
        );
    }

    if (layout === "table") {
        const activeRemoval =
            removalTarget?.studentId === studentId ? removalTarget : null;

        return (
            <Stack gap="md">
                <Modal
                    opened={canRequestRemoval && activeRemoval !== null}
                    onClose={() => {
                        if (!submittingRemoval) setRemovalTarget(null);
                    }}
                    title="Request course removal"
                    centered
                    withCloseButton={!submittingRemoval}
                    closeOnClickOutside={!submittingRemoval}
                    closeOnEscape={!submittingRemoval}
                >
                    <form
                        noValidate
                        onSubmit={(event) => {
                            event.preventDefault();
                            void submitRemovalRequest();
                        }}
                    >
                        <Stack gap="md">
                            <div>
                                <Text size="sm" fw={600}>
                                    {activeRemoval?.course.courseCode}
                                    {" · "}
                                    {activeRemoval?.course.courseName}
                                </Text>
                                <Text size="sm" c="dimmed" mt={4}>
                                    This course stays mandatory until the coordinator
                                    approves your request.
                                </Text>
                            </div>
                            <NativeSelect
                                ref={removalReasonInput}
                                label="Removal reason"
                                value={removalReason ?? ""}
                                onChange={(event) => {
                                    setRemovalReason(event.currentTarget.value || null);
                                    setRemovalErrors((current) => ({
                                        ...current,
                                        reason: undefined,
                                        text: undefined,
                                        form: undefined,
                                    }));
                                }}
                                error={removalErrors.reason}
                                disabled={submittingRemoval}
                                required
                            >
                                <option value="">Choose a reason</option>
                                {removalReasons.map(({ value, label }) => (
                                    <option key={value} value={value}>{label}</option>
                                ))}
                            </NativeSelect>
                            <Textarea
                                ref={removalTextInput}
                                label={removalReason === "OTHER" ? "Describe your reason" : "Explanation"}
                                value={removalText}
                                onChange={(event) => {
                                    setRemovalText(event.currentTarget.value);
                                    setRemovalErrors((current) => ({ ...current, text: undefined, form: undefined }));
                                }}
                                description={`${removalText.length} / ${removalTextLimit.toLocaleString()} characters`}
                                error={removalErrors.text}
                                maxLength={removalTextLimit}
                                minRows={3}
                                autosize
                                disabled={submittingRemoval}
                                required
                            />
                            {removalErrors.form && (
                                <Alert color="red" role="alert">
                                    {removalErrors.form}
                                </Alert>
                            )}
                            <Group justify="flex-end">
                                <Button
                                    type="button"
                                    variant="default"
                                    disabled={submittingRemoval}
                                    onClick={() => setRemovalTarget(null)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    color="brand"
                                    loading={submittingRemoval}
                                    disabled={submittingRemoval}
                                >
                                    Submit request
                                </Button>
                            </Group>
                        </Stack>
                    </form>
                </Modal>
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

                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                    {mandatoryGroups.map(({ status, label, empty }) => {
                        const groupCourses = filteredCourses
                            .filter((course) => course.status === status)
                            .sort((a, b) => {
                                const firstSemester = a.recommendedSemester ?? Infinity;
                                const secondSemester = b.recommendedSemester ?? Infinity;

                                if (firstSemester !== secondSemester) {
                                    return firstSemester - secondSemester;
                                }

                                return a.courseCode.localeCompare(b.courseCode);
                            });

                        const emptyMessage = query && courses.some((course) => course.status === status)
                            ? "No courses match your search."
                            : empty;

                        return (
                            <Stack key={status} gap="xs" component="section" aria-label={label}>
                                <Text size="sm" fw={600}>{label}</Text>

                                <Table.ScrollContainer minWidth={220}>
                                    <Table
                                        verticalSpacing="sm"
                                        horizontalSpacing="xs"
                                        styles={{
                                            th: {
                                                color: "#8894a8",
                                                fontSize: 11,
                                                textTransform: "uppercase",
                                                background: "#f7f9fc",
                                            },
                                            td: { borderColor: "#edf0f5" },
                                        }}
                                    >
                                        <Table.Thead>
                                            <Table.Tr>
                                                <Table.Th scope="col">Course</Table.Th>
                                                <Table.Th scope="col" ta="right" w={44}>Hrs</Table.Th>
                                                <Table.Th scope="col" ta="right" w={88}>Action</Table.Th>
                                            </Table.Tr>
                                        </Table.Thead>
                                        <Table.Tbody>
                                            {groupCourses.length === 0 && (
                                                <Table.Tr>
                                                    <Table.Td colSpan={3}>
                                                        <Text size="sm" c="dimmed" py="sm">
                                                            {emptyMessage}
                                                        </Text>
                                                    </Table.Td>
                                                </Table.Tr>
                                            )}
                                            {groupCourses.map((course) => (
                                                <Table.Tr
                                                    key={course.courseId}
                                                    style={{
                                                        backgroundColor: selectedIds.has(course.courseId)
                                                            ? "#f7f9fc"
                                                            : undefined,
                                                    }}
                                                >
                                                    <Table.Td>
                                                        <Text size="sm" fw={700}>
                                                            {course.courseCode}
                                                        </Text>
                                                        <Text size="sm" c="dimmed" mt={4}>
                                                            {course.courseName}
                                                        </Text>
                                                        {course.recommendedSemester != null && (
                                                            <Text size="xs" c="dimmed" mt={4}>
                                                                Semester {course.recommendedSemester}
                                                            </Text>
                                                        )}
                                                        {(course.hasPendingRemovalRequest ||
                                                            pendingRemovals.has(`${studentId}/${course.courseId}`)) ? (
                                                            <Badge
                                                                color="yellow"
                                                                variant="light"
                                                                size="sm"
                                                                tt="none"
                                                                mt={6}
                                                                style={{ color: "#854d0e" }}
                                                            >
                                                                Removal pending
                                                            </Badge>
                                                        ) : canRequestRemoval ? (
                                                            <Button
                                                                variant="subtle"
                                                                color="brand"
                                                                size="compact-xs"
                                                                px={0}
                                                                mt={4}
                                                                disabled={submittingRemoval}
                                                                onClick={() => openRemovalModal(course)}
                                                                aria-label={`Request removal for ${course.courseCode}`}
                                                            >
                                                                Request removal
                                                            </Button>
                                                        ) : null}
                                                    </Table.Td>
                                                    <Table.Td ta="right">
                                                        <Text size="sm" fw={600}>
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
                            </Stack>
                        );
                    })}
                </SimpleGrid>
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
