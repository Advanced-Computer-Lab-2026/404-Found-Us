import { useEffect, useRef, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Flex,
    Loader,
    Modal,
    Popover,
    NativeSelect,
    SimpleGrid,
    Stack,
    Table,
    Text,
    Textarea,
    TextInput,
    Tooltip,
} from "@mantine/core";
import {
    IconCheck,
    IconFlag,
    IconClock,
    IconChevronRight,
    IconPlus,
    IconSearch,
} from "@tabler/icons-react";

import {
    getMandatoryCourseCandidates,
    type MandatoryCourseCandidate,
    requestMandatoryCourseRemoval,
    getMandatoryCourseRemovalRequest,
    type MandatoryCourseRemovalRequestDetails,
} from "../api/advisors.ts";
import { ApiError } from "../api/client.ts";
import {
    EmptyState,
    ErrorState,
    LoadingState,
    RecordRow,
    SectionLabel,
    TableFrame,
} from "./ui/index.tsx";
import { statusColor } from "./ui/status.ts";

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
    course?: string;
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
function CourseName({ name }: { name: string }) {
    return (
        <Text
            fz={13}
            lh={1.4}
            c="dimmed"
            mt={2}
            lineClamp={2}
            style={{ height: "2.8em", overflowWrap: "anywhere" }}
        >
            {name}
        </Text>
    );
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
    const [courses, setCourses] = useState<CourseWithSemester[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [search, setSearch] = useState("");
    const [pendingRemovals, setPendingRemovals] = useState<Set<string>>(() => new Set());
    const [removalTarget, setRemovalTarget] = useState<{
        studentId: string;
        course: MandatoryCourseCandidate | null;
    } | null>(null);
    const [removalReason, setRemovalReason] = useState<string | null>(null);
    const [removalText, setRemovalText] = useState("");
    const [removalErrors, setRemovalErrors] = useState<RemovalErrors>({});
    const removalCourseInput = useRef<HTMLSelectElement>(null);
    const removalReasonInput = useRef<HTMLSelectElement>(null);
    const removalTextInput = useRef<HTMLTextAreaElement>(null);
    const [submittingRemoval, setSubmittingRemoval] = useState(false);
    const [viewTarget, setViewTarget] = useState<{ studentId: string; courseId: string } | null>(
        null,
    );
    const [requestDetails, setRequestDetails] =
        useState<MandatoryCourseRemovalRequestDetails | null>(null);
    const [requestLoading, setRequestLoading] = useState(false);
    const [requestError, setRequestError] = useState<string | null>(null);
    const [requestAttempt, setRequestAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setRequestDetails(null);
        setRequestError(null);
        if (!viewTarget || viewTarget.studentId !== studentId) {
            setRequestLoading(false);
            return;
        }
        setRequestLoading(true);
        getMandatoryCourseRemovalRequest(viewTarget.studentId, viewTarget.courseId)
            .then((details) => {
                if (!cancelled) setRequestDetails(details);
            })
            .catch((err: unknown) => {
                if (!cancelled)
                    setRequestError(
                        err instanceof Error ? err.message : "Unable to load the request.",
                    );
            })
            .finally(() => {
                if (!cancelled) setRequestLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [viewTarget, studentId, requestAttempt]);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            setLoading(true);
            setError(null);
            setCourses([]);
            setSearch("");

            try {
                const result = await getMandatoryCourseCandidates(studentId);

                if (!cancelled) {
                    setCourses(result);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error ? err.message : "Failed to load mandatory courses.",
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

    function openRemovalModal() {
        if (!canRequestRemoval) return;

        setRemovalReason(null);
        setRemovalText("");
        setRemovalErrors({});
        setRemovalTarget({ studentId, course: null });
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

        if (!removalTarget.course) {
            errors.course = "Choose a mandatory course.";
        }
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

        if (!removalTarget.course || !removalReason || errors.text) {
            setRemovalErrors(errors);
            if (!removalTarget.course) {
                removalCourseInput.current?.focus();
            } else if (!removalReason) {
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
                    setRemovalErrors({
                        form: "Your session expired. Sign in again to submit the request.",
                    });
                } else if (error instanceof ApiError && error.status === 403) {
                    setRemovalErrors({ form: "Only advisors can submit course removal requests." });
                } else if (error instanceof ApiError) {
                    setRemovalErrors({
                        form:
                            error.status >= 500
                                ? "The server returned an error. Your reason is still here. Try again in a moment."
                                : error.message,
                    });
                } else {
                    setRemovalErrors({
                        form: "Check your connection and try again. Your reason is still here.",
                    });
                }
                return;
            }
        } finally {
            setSubmittingRemoval(false);
        }

        setPendingRemovals((previous) => new Set(previous).add(`${studentId}/${course.courseId}`));
        setRemovalTarget(null);
    }

    if (loading) {
        return <LoadingState label="Loading mandatory courses…" />;
    }

    if (error) {
        return (
            <ErrorState
                message={`Unable to load mandatory courses. ${error}`}
                onRetry={() => setAttempt((value) => value + 1)}
            />
        );
    }

    if (courses.length === 0) {
        return (
            <EmptyState
                title="No mandatory-course candidates"
                description="Mandatory courses have been taken or an approved removal request was made."
            />
        );
    }

    const requestableCourses = courses.filter(
        (course) =>
            !course.hasPendingRemovalRequest &&
            !pendingRemovals.has(`${studentId}/${course.courseId}`),
    );
    const selectedIds = new Set(selectedCourseIds);
    const selectedCount = courses.filter((course) => selectedIds.has(course.courseId)).length;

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

        if (selected) {
            return (
                <Badge
                    variant="light"
                    color="brand"
                    size="lg"
                    tt="none"
                    fw={500}
                    w={layout === "table" ? 84 : undefined}
                    leftSection={<IconCheck size={13} />}
                    aria-label={`${course.courseCode} already added to draft`}
                >
                    Added
                </Badge>
            );
        }

        return (
            <Button
                variant="light"
                color="brand"
                size={layout === "table" ? "compact-xs" : "xs"}
                radius={8}
                w={layout === "table" ? 84 : undefined}
                h={layout === "table" ? 26 : undefined}
                px={layout === "table" ? 6 : undefined}
                fz={13}
                fw={500}
                style={layout === "table" ? { flexShrink: 0 } : undefined}
                leftSection={
                    layout === "card" ? (
                        selected ? (
                            <IconCheck size={14} />
                        ) : (
                            <IconPlus size={14} />
                        )
                    ) : undefined
                }
                loading={!selected && addingCourseId === course.courseId}
                disabled={
                    selected ||
                    selectionDisabled ||
                    (addingCourseId !== null && addingCourseId !== course.courseId)
                }
                styles={{ root: { minWidth: 96, justifyContent: "center" } }}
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

    function removalAction(course: MandatoryCourseCandidate) {
        const pending =
            course.hasPendingRemovalRequest ||
            pendingRemovals.has(`${studentId}/${course.courseId}`);
        if (!pending) return null;

        const opened =
            viewTarget?.studentId === studentId && viewTarget.courseId === course.courseId;

        return (
            <Popover
                opened={opened}
                onChange={(nextOpened) => {
                    if (nextOpened) {
                        setRequestDetails(null);
                        setRequestError(null);
                        setRequestLoading(true);
                        setViewTarget({ studentId, courseId: course.courseId });
                    } else if (opened) {
                        setViewTarget(null);
                    }
                }}
                width={320}
                position="bottom-start"
                withArrow
                shadow="md"
                radius="md"
                withinPortal
                closeOnClickOutside
                closeOnEscape
                trapFocus
            >
                <Popover.Target>
                    <Button
                        type="button"
                        variant="light"
                        color="orange"
                        size="compact-xs"
                        radius={6}
                        h={22}
                        px={6}
                        fz={11}
                        fw={500}
                        leftSection={<IconClock size={11} aria-hidden="true" />}
                        rightSection={<IconChevronRight size={11} aria-hidden="true" />}
                        onClick={() => {
                            if (opened) {
                                setViewTarget(null);
                            } else {
                                setRequestDetails(null);
                                setRequestError(null);
                                setRequestLoading(true);
                                setViewTarget({ studentId, courseId: course.courseId });
                            }
                        }}
                        aria-label={`View pending removal request for ${course.courseCode}`}
                        aria-expanded={opened}
                        styles={{
                            root: { flexShrink: 0 },
                            section: { marginInline: 2 },
                        }}
                    >
                        Pending
                    </Button>
                </Popover.Target>
                <Popover.Dropdown
                    aria-label={`Removal request for ${course.courseCode}`}
                    style={{
                        maxWidth: "calc(100vw - 24px)",
                        maxHeight: "min(480px, 70vh)",
                        overflowY: "auto",
                    }}
                >
                    <Stack gap="sm">
                        {requestLoading ? (
                            <Group justify="center" py="lg">
                                <Loader size="sm" />
                                <Text size="sm" c="dimmed">
                                    Loading request…
                                </Text>
                            </Group>
                        ) : requestError ? (
                            <Alert color="red" title="Unable to load request">
                                <Text size="sm">{requestError}</Text>
                                <Button
                                    variant="subtle"
                                    size="compact-sm"
                                    mt="sm"
                                    onClick={() => setRequestAttempt((value) => value + 1)}
                                >
                                    Retry
                                </Button>
                            </Alert>
                        ) : requestDetails ? (
                            <>
                                <Group justify="space-between" align="flex-start" wrap="nowrap">
                                    <Box style={{ minWidth: 0 }}>
                                        <Text size="sm" fw={600}>
                                            {requestDetails.course.courseCode}
                                        </Text>
                                        <Text size="sm" c="dimmed">
                                            {requestDetails.course.courseName}
                                        </Text>
                                    </Box>
                                    <Badge
                                        tt="none"
                                        variant="light"
                                        color={statusColor(requestDetails.status)}
                                    >
                                        {requestDetails.status}
                                    </Badge>
                                </Group>
                                <Box>
                                    <Text size="xs" c="dimmed">
                                        Reason
                                    </Text>
                                    <Text size="sm" fw={500} mt={3}>
                                        {removalReasons.find(
                                            (reason) => reason.value === requestDetails.reason,
                                        )?.label ?? requestDetails.reason}
                                    </Text>
                                </Box>
                                <Box>
                                    <Text size="xs" c="dimmed">
                                        {requestDetails.reason === "OTHER"
                                            ? "Other reason"
                                            : "Explanation"}
                                    </Text>
                                    <Text
                                        size="sm"
                                        mt={3}
                                        tabIndex={0}
                                        style={{
                                            whiteSpace: "pre-wrap",
                                            overflowWrap: "anywhere",
                                            maxHeight: 160,
                                            overflowY: "auto",
                                        }}
                                    >
                                        {requestDetails.explanation}
                                    </Text>
                                </Box>
                                <Text size="xs" c="dimmed">
                                    Submitted {new Date(requestDetails.createdAt).toLocaleString()}
                                </Text>
                                {requestDetails.status === "Pending" && (
                                    <Text size="sm" c="dimmed">
                                        Awaiting the coordinator’s decision. This course is still
                                        mandatory.
                                    </Text>
                                )}
                            </>
                        ) : null}
                        <Group justify="flex-end">
                            <Button
                                size="compact-xs"
                                variant="subtle"
                                color="gray"
                                onClick={() => setViewTarget(null)}
                            >
                                Close
                            </Button>
                        </Group>
                    </Stack>
                </Popover.Dropdown>
            </Popover>
        );
    }

    if (layout === "table") {
        const activeRemoval = removalTarget?.studentId === studentId ? removalTarget : null;

        return (
            <Stack gap="md">
                <Modal
                    opened={canRequestRemoval && activeRemoval !== null}
                    onClose={() => {
                        if (!submittingRemoval) setRemovalTarget(null);
                    }}
                    title="Request course removal"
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
                                <Text size="sm" c="dimmed" mt={4}>
                                    This course stays mandatory until the coordinator approves your
                                    request.
                                </Text>
                            </div>
                            <NativeSelect
                                ref={removalCourseInput}
                                label="Mandatory course"
                                description="Only mandatory courses without a pending request are listed."
                                value={activeRemoval?.course?.courseId ?? ""}
                                onChange={(event) => {
                                    const course =
                                        requestableCourses.find(
                                            (item) => item.courseId === event.currentTarget.value,
                                        ) ?? null;
                                    setRemovalTarget((current) =>
                                        current ? { ...current, course } : current,
                                    );
                                    setRemovalErrors((current) => ({
                                        ...current,
                                        course: undefined,
                                        form: undefined,
                                    }));
                                }}
                                error={removalErrors.course}
                                disabled={submittingRemoval}
                                required
                            >
                                <option value="">Choose a course</option>
                                {requestableCourses.map((course) => (
                                    <option key={course.courseId} value={course.courseId}>
                                        {course.courseCode} · {course.courseName}
                                    </option>
                                ))}
                            </NativeSelect>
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
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ))}
                            </NativeSelect>
                            <Textarea
                                ref={removalTextInput}
                                label={
                                    removalReason === "OTHER"
                                        ? "Describe your reason"
                                        : "Explanation"
                                }
                                value={removalText}
                                onChange={(event) => {
                                    setRemovalText(event.currentTarget.value);
                                    setRemovalErrors((current) => ({
                                        ...current,
                                        text: undefined,
                                        form: undefined,
                                    }));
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
                <Flex
                    gap="sm"
                    align="center"
                    justify="space-between"
                    wrap="wrap"
                    role="toolbar"
                    aria-label="Mandatory course tools"
                >
                    <TextInput
                        aria-label="Search mandatory courses"
                        placeholder="Search course name or code"
                        leftSection={<IconSearch size={17} />}
                        value={search}
                        onChange={(event) => setSearch(event.currentTarget.value)}
                        radius="md"
                        size="md"
                        style={{ flex: "1 1 220px", minWidth: 0 }}
                    />
                    {canRequestRemoval && (
                        <Tooltip
                            label="All mandatory courses already have pending removal requests."
                            disabled={requestableCourses.length > 0}
                            withArrow
                        >
                            <span
                                style={{
                                    display: "inline-flex",
                                    flexShrink: 0,
                                    marginLeft: "auto",
                                }}
                            >
                                <Button
                                    type="button"
                                    variant="default"
                                    size="compact-sm"
                                    radius={8}
                                    h={32}
                                    px={12}
                                    leftSection={<IconFlag size={14} aria-hidden="true" />}
                                    fz={13}
                                    fw={500}
                                    disabled={submittingRemoval || requestableCourses.length === 0}
                                    onClick={openRemovalModal}
                                >
                                    Request removal
                                </Button>
                            </span>
                        </Tooltip>
                    )}
                </Flex>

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

                        const emptyMessage =
                            query && courses.some((course) => course.status === status)
                                ? "No courses match your search."
                                : empty;

                        return (
                            <Stack
                                key={status}
                                gap="xs"
                                component="section"
                                aria-label={label}
                                style={{ minWidth: 0 }}
                            >
                                <SectionLabel>{`${label} · ${groupCourses.length}`}</SectionLabel>

                                <TableFrame>
                                    <Table
                                        verticalSpacing={8}
                                        horizontalSpacing="xs"
                                        style={{
                                            tableLayout: "fixed",
                                            width: "100%",
                                            minWidth: 340,
                                        }}
                                        styles={{
                                            td: { overflowWrap: "anywhere", verticalAlign: "top" },
                                        }}
                                    >
                                        <colgroup>
                                            <col />
                                            <col style={{ width: 56 }} />
                                            <col style={{ width: 100 }} />
                                        </colgroup>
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
                                                        backgroundColor: "var(--app-surface)",
                                                    }}
                                                >
                                                    <Table.Td>
                                                        <Group
                                                            gap={5}
                                                            align="center"
                                                            wrap="nowrap"
                                                            style={{ minHeight: 26 }}
                                                        >
                                                            <Text
                                                                size="sm"
                                                                fw={700}
                                                                style={{
                                                                    whiteSpace: "nowrap",
                                                                    flexShrink: 0,
                                                                }}
                                                            >
                                                                {course.courseCode}
                                                            </Text>
                                                            {removalAction(course)}
                                                        </Group>
                                                        <CourseName name={course.courseName} />
                                                        {course.recommendedSemester != null && (
                                                            <Text
                                                                size="xs"
                                                                lh={1.4}
                                                                c="dimmed"
                                                                mt={2}
                                                            >
                                                                Semester{" "}
                                                                {course.recommendedSemester}
                                                            </Text>
                                                        )}
                                                    </Table.Td>
                                                    <Table.Td
                                                        ta="center"
                                                        style={{ verticalAlign: "top" }}
                                                    >
                                                        <Text size="sm" fw={600} lh="26px">
                                                            {course.creditHours}
                                                            <Text
                                                                component="span"
                                                                size="xs"
                                                                c="dimmed"
                                                                fw={400}
                                                            >
                                                                {" "}
                                                                hrs
                                                            </Text>
                                                        </Text>
                                                    </Table.Td>
                                                    <Table.Td
                                                        ta="center"
                                                        style={{ verticalAlign: "top" }}
                                                    >
                                                        <Box
                                                            w={84}
                                                            style={{ marginInline: "auto" }}
                                                        >
                                                            {courseAction(course)}
                                                        </Box>
                                                    </Table.Td>
                                                </Table.Tr>
                                            ))}
                                        </Table.Tbody>
                                    </Table>
                                </TableFrame>
                            </Stack>
                        );
                    })}
                </SimpleGrid>
            </Stack>
        );
    }

    return (
        <Stack gap="sm">
            <SectionLabel
                right={
                    <Text size="xs" c="dimmed">
                        {selectedCount} of {courses.length} selected
                    </Text>
                }
            >
                Mandatory Courses
            </SectionLabel>

            {courses.map((course) => (
                <RecordRow key={course.courseId} selected={selectedIds.has(course.courseId)}>
                    <Group justify="space-between" align="center" gap="md">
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

                        <Text size="sm" fw={500} style={{ whiteSpace: "nowrap" }}>
                            {course.creditHours} credit hrs
                        </Text>

                        {courseAction(course)}
                    </Group>
                </RecordRow>
            ))}

            <Text size="xs" c="dimmed">
                A mandatory course remains required unless its removal is approved.
            </Text>
        </Stack>
    );
}
