import { useEffect, useRef, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Flex,
    Modal,
    Popover,
    NativeSelect,
    Stack,
    Table,
    Text,
    Textarea,
    TextInput,
    Tooltip,
} from "@mantine/core";
import {
    IconFlag,

    IconClock,
    IconChevronRight,
    IconAlertCircle,
    IconSearch,
    IconX,
} from "@tabler/icons-react";

import {
    getMandatoryCourseCandidates,
    getMandatoryCourseRemovalReasons,
    type MandatoryCourseCandidate,
    requestMandatoryCourseRemoval,
    getMandatoryCourseRemovalRequest,
    type MandatoryCourseRemovalRequestDetails,
} from "../api/advisors.ts";
import { ApiError } from "../api/client.ts";
import { formatDateTime } from "../utils/format.ts";
import { LoadingState } from "./ui/PageStates.tsx";
import { CourseAddAction } from "./CourseAddAction.tsx";

type CourseWithSemester = MandatoryCourseCandidate & {
    recommendedSemester?: number | null;
};

const removalReasons = [
    { value: "FIRST_MAKEUP_ELIGIBILITY", label: "First makeup eligibility" },
    { value: "SECOND_MAKEUP_ELIGIBILITY", label: "Second makeup eligibility" },
    { value: "CREDIT_HOUR_DEFERRAL", label: "Credit-hour deferral" },
    { value: "RESTRICTED_COURSE_PAIR", label: "Two MATH, PHY/PHYS or CSEN courses in the same term" },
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
    extraHoursCourseIds?: string[];
    requireExtraHours?: boolean;
    requestedCourseIds?: string[];
    extraHoursRequestStatus?: "Pending" | "Approved";
    onRequestExtraHours?: (courseId: string) => void;
    canRequestRemoval?: boolean;
}
const MANDATORY_GROUPS = [
    { status: "failed", label: "Failed courses", empty: "No failed courses." },
    { status: "unattended", label: "Unattended courses", empty: "No unattended courses." },
] as const;

export function MandatoryCoursesCard({
    studentId,
    selectedCourseIds = [],
    addingCourseId = null,
    selectionDisabled = true,
    onAdd,
    layout = "card",
    extraHoursCourseIds = [],
    requireExtraHours = false,
    requestedCourseIds = [],
    extraHoursRequestStatus = "Pending",
    onRequestExtraHours,
    canRequestRemoval = false,
}: MandatoryCoursesCardProps) {
   const [courses, setCourses] = useState<CourseWithSemester[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [search, setSearch] = useState("");
    const [localRemovalStatuses, setLocalRemovalStatuses] = useState<
        Record<string, "Pending" | "Rejected">
    >({});
    const [removalTarget, setRemovalTarget] = useState<{
        studentId: string;
        course: MandatoryCourseCandidate | null;
    } | null>(null);
    const [removalReason, setRemovalReason] = useState<string | null>(null);
    const [reasonOptions, setReasonOptions] = useState<{
        key: string; reasons?: string[]; error?: string;
    } | null>(null);
    const [reasonAttempt, setReasonAttempt] = useState(0);
    const selectedRemovalCourseId = removalTarget?.studentId === studentId
        ? removalTarget.course?.courseId : undefined;
    const reasonKey = `${studentId}/${selectedRemovalCourseId ?? ""}/${reasonAttempt}`;
    const validReasons = reasonOptions?.key === reasonKey ? reasonOptions.reasons : undefined;
    const reasonError = reasonOptions?.key === reasonKey ? reasonOptions.error : undefined;
    const availableReasons = removalReasons.filter((reason) => validReasons?.includes(reason.value));

    useEffect(() => {
        if (!canRequestRemoval || !selectedRemovalCourseId) return;
        let cancelled = false;
        getMandatoryCourseRemovalReasons(studentId, selectedRemovalCourseId)
            .then(({ reasons }) => {
                if (!cancelled) setReasonOptions({ key: reasonKey, reasons });
            })
            .catch((err: unknown) => {
                if (!cancelled) setReasonOptions({ key: reasonKey,
                    error: err instanceof Error ? err.message : "Unable to check removal reasons." });
            });
        return () => { cancelled = true; };
    }, [canRequestRemoval, studentId, selectedRemovalCourseId, reasonKey]);
    const [removalText, setRemovalText] = useState("");
    const [removalErrors, setRemovalErrors] = useState<RemovalErrors>({});
    const removalCourseInput = useRef<HTMLSelectElement>(null);
    const removalReasonInput = useRef<HTMLSelectElement>(null);
    const removalTextInput = useRef<HTMLTextAreaElement>(null);
    const [submittingRemoval, setSubmittingRemoval] = useState(false);
    const [viewTarget, setViewTarget] = useState<{ studentId: string; courseId: string } | null>(null);
    const [requestDetails, setRequestDetails] = useState<MandatoryCourseRemovalRequestDetails | null>(null);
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
                if (cancelled) return;
                setRequestDetails(details);
                if (details.status === "Rejected") {
                    const key = `${viewTarget.studentId}/${viewTarget.courseId}`;
                    setLocalRemovalStatuses((current) => ({ ...current, [key]: "Rejected" }));
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) setRequestError(err instanceof Error ? err.message : "Unable to load the request.");
            })
            .finally(() => { if (!cancelled) setRequestLoading(false); });
        return () => { cancelled = true; };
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

    function removalStatus(course: MandatoryCourseCandidate) {
        const localStatus = localRemovalStatuses[`${studentId}/${course.courseId}`];
        if (localStatus === "Rejected") return localStatus;

        return course.removalRequestStatus ?? localStatus ??
            (course.hasPendingRemovalRequest ? "Pending" : null);
    }

    function openRemovalModal() {
        if (!canRequestRemoval) return;

        setRemovalReason(null);
        setReasonOptions(null);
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
        if (!removalReason || !validReasons?.includes(removalReason)) {
            errors.reason = "Choose a valid removal reason for this course.";
        }
        if (!text) {
            errors.text = isOther
                ? "Describe why this course should be removed."
                : "Explain why this reason applies to the course.";
        } else if (text.length > removalTextLimit) {
            errors.text = "Use 1,000 characters or fewer.";
        }

        if (!removalTarget.course || !removalReason || errors.reason || errors.text) {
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
        const key = `${studentId}/${course.courseId}`;
        setSubmittingRemoval(true);
        setRemovalErrors({});

        try {
            await requestMandatoryCourseRemoval(studentId, {
                courseId: course.courseId,
                reason: removalReason,
                ...(isOther ? { otherReason: text } : { explanation: text }),
            });
        } catch (error) {
            if (error instanceof ApiError &&
                error.status === 409 && error.code === "REMOVAL_ALREADY_REJECTED") {
                setLocalRemovalStatuses((current) => ({ ...current, [key]: "Rejected" }));
                setRemovalTarget((current) =>
                    current?.studentId === studentId ? { ...current, course: null } : current,
                );
                setRemovalErrors({ form: error.message });
                return;
            }
            if (!(error instanceof ApiError &&
                error.status === 409 && error.code === "REMOVAL_ALREADY_PENDING")) {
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

        setLocalRemovalStatuses((current) =>
            current[key] === "Rejected" ? current : { ...current, [key]: "Pending" },
        );
        setRemovalTarget(null);
    }

    if (loading) {
        return (
            <LoadingState variant="list" rows={3} label="Loading mandatory courses" />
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
                    Mandatory courses have been taken or an approved removal request was made.
                </Text>
            </Stack>
        );
    }

    const requestableCourses = courses.filter((course) => removalStatus(course) === null);
    const selectedIds = new Set(selectedCourseIds);
    const selectedCount = courses.filter((course) => selectedIds.has(course.courseId)).length;

    const query = search.trim().toLowerCase();
    const filteredCourses = courses.filter(
        (course) =>
            course.courseCode.toLowerCase().includes(query) ||
            course.courseName.toLowerCase().includes(query),
    );

    // In the order they are recommended.
    const sortedCourses = [...filteredCourses].sort(
        (a, b) =>
            (a.recommendedSemester ?? Infinity) - (b.recommendedSemester ?? Infinity) ||
            a.courseCode.localeCompare(b.courseCode),
    );

    function statusBadge(course: MandatoryCourseCandidate) {
        return (
            <Badge
                variant="light"
                radius="xl"
                size="sm"
                tt="none"
                fw={500}
                miw="max-content"
                color={course.status === "failed" ? "red" : "orange"}
            >
                {course.status === "failed" ? "Failed" : "Unattended"}
            </Badge>
        );
    }

    function courseAction(course: MandatoryCourseCandidate) {
        if (!onAdd) return null;

        const selected = selectedIds.has(course.courseId);
        if (!selected && requestedCourseIds.includes(course.courseId)) {
            return <Badge variant="light" color="orange" tt="none" role="status">
                {extraHoursRequestStatus === "Pending" ? "Pending approval" : "Approved · not active"}
            </Badge>;
        }
        const requestExtra = !selected && extraHoursCourseIds.includes(course.courseId) && onRequestExtraHours;
        const busy = addingCourseId !== null;

        if (!requestExtra) {
            return (
                <CourseAddAction
                    courseCode={course.courseCode}
                    selected={selected}
                    loading={!selected && addingCourseId === course.courseId}
                    disabled={selectionDisabled || requireExtraHours || busy}
                    onAdd={() => onAdd(course.courseId)}
                />
            );
        }

        return (
            <Button
                variant="light"
                color="brand"
                size={layout === "table" ? "compact-xs" : "xs"}
                radius="sm"
                px={layout === "table" ? 12 : undefined}
                fz="xs"
                fw={500}
                style={layout === "table" ? { flexShrink: 0 } : undefined}
                loading={addingCourseId === course.courseId}
                disabled={selectionDisabled || busy}
                styles={{
                    root: {
                        minWidth: 76,
                        justifyContent: "center",
                        ...(layout === "table" ? { height: "auto", paddingBlock: 4 } : {}),
                    },
                    label: { whiteSpace: "normal", lineHeight: 1.25, textAlign: "center" },
                }}
                onClick={() => requestExtra(course.courseId)}
                aria-label={`Request extra hours for ${course.courseCode}`}
            >
                Request extra hours
            </Button>
        );
    }

    function removalAction(course: MandatoryCourseCandidate) {
        const status = removalStatus(course);
        if (status !== "Pending" && status !== "Rejected") return null;
        const rejected = status === "Rejected";

        const opened = viewTarget?.studentId === studentId &&
            viewTarget.courseId === course.courseId;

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
                        color={rejected ? "red" : "orange"}
                        size="compact-xs"
                        radius="sm"
                        h={22}
                        px={6}
                        fz="xs"
                        fw={500}
                        leftSection={rejected
                            ? <IconX size={11} aria-hidden="true" />
                            : <IconClock size={11} aria-hidden="true" />}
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
                        aria-label={`View ${status.toLowerCase()} removal request for ${course.courseCode}`}
                        aria-expanded={opened}
                        className="mandatory-request-status"
                        data-status={status}
                        styles={{
                            root: { flexShrink: 0 },
                            section: { marginInline: 2 },
                        }}
                    >
                        {status}
                    </Button>
                </Popover.Target>
                <Popover.Dropdown
                    aria-label={`Removal request for ${course.courseCode}`}
                    style={{ maxWidth: "calc(100vw - 24px)", maxHeight: "min(480px, 70vh)", overflowY: "auto" }}
                >
                    <Stack gap="sm">
                        {requestLoading ? (
                            <LoadingState variant="list" rows={3} label="Loading request" />
                        ) : requestError ? (
                            <Alert color="red" title="Unable to load request">
                                <Text size="sm">{requestError}</Text>
                                <Button variant="subtle" size="compact-sm" mt="sm"
                                    onClick={() => setRequestAttempt((value) => value + 1)}>
                                    Retry
                                </Button>
                            </Alert>
                        ) : requestDetails ? (
                            <>
                                {!rejected && requestDetails.status === "Approved" && (
                                    <Group justify="space-between" align="flex-start" wrap="nowrap">
                                        <Box style={{ minWidth: 0 }}>
                                            <Text size="sm" fw={600}>{requestDetails.course.courseCode}</Text>
                                            <Text size="sm" c="dimmed">{requestDetails.course.courseName}</Text>
                                        </Box>
                                        <Badge tt="none" variant="light" color="green">
                                            {requestDetails.status}
                                        </Badge>
                                    </Group>
                                )}
                                <Box>
                                    <Text size="xs" c="dimmed">Reason</Text>
                                    <Text size="sm" fw={500} mt={3}>
                                        {removalReasons.find((reason) => reason.value === requestDetails.reason)?.label ?? requestDetails.reason}
                                    </Text>
                                </Box>
                                <Box>
                                    <Text size="xs" c="dimmed">{requestDetails.reason === "OTHER" ? "Other reason" : "Explanation"}</Text>
                                    <Text size="sm" mt={3} tabIndex={0} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 160, overflowY: "auto" }}>
                                        {requestDetails.explanation}
                                    </Text>
                                </Box>
                                {requestDetails.status === "Rejected" && (
                                    <Box>
                                        <Text size="xs" c="dimmed">Coordinator response</Text>
                                        <Text size="sm" mt={3} tabIndex={0} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 160, overflowY: "auto" }}>
                                            {requestDetails.responseNote?.trim() || "No response note was provided."}
                                        </Text>
                                    </Box>
                                )}
                                <Text size="xs" c="dimmed">
                                    Submitted {formatDateTime(requestDetails.createdAt)}
                                </Text>
                                {requestDetails.status === "Pending" && (
                                    <Text size="sm" c="dimmed">
                                        Awaiting the coordinator’s decision. This course is still mandatory.
                                    </Text>
                                )}
                            </>
                        ) : null}
                        <Group justify="flex-end">
                            <Button size="compact-xs" variant="subtle" color="gray" onClick={() => setViewTarget(null)}>Close</Button>
                        </Group>
                    </Stack>
                </Popover.Dropdown>
            </Popover>
        );
    }

    if (layout === "table") {
        const activeRemoval =
            removalTarget?.studentId === studentId ? removalTarget : null;

        return (
            <Stack gap={10} className="mandatory-courses">
                <style>{`
                    .mandatory-course-removal-action:not(:disabled):not([data-disabled]) {
    color: #4a5a73;              /* Text (slate) */
    border: 1px solid #c3cddb;   /* Border (light grey-blue) */
    background: #eef2f6;         /* Light slate fill */
    transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
}

.mandatory-course-removal-action:not(:disabled):not([data-disabled]):hover {
    color: #34425a;              /* Hover text */
    border-color: #9fb0c7;       /* Hover border */
    background: #e2e8f0;         /* Hover background */
    text-decoration: none;
}

.mandatory-course-removal-action:focus-visible {
    outline: 2px solid #4a5a73;  /* Keyboard focus ring */
    outline-offset: 2px;
}
                    .mandatory-request-status:not(:disabled):not([data-disabled]) {
                        cursor: pointer;
                        transition: background-color 150ms ease;
                    }
                    .mandatory-request-status[data-status="Pending"] {
                        background: #fff3cd;
                        color: #854d0e;
                    }
                    .mandatory-request-status[data-status="Pending"]:hover,
                    .mandatory-request-status[data-status="Pending"][aria-expanded="true"] {
                        background: #ffe59a;
                    }
                    .mandatory-request-status[data-status="Pending"]:focus-visible {
                        outline: 2px solid #946200;
                        outline-offset: 2px;
                    }
                `}</style>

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
                                <Text size="sm" c="dimmed" mt={4}>
                                    This course stays mandatory until the coordinator
                                    approves your request.
                                </Text>
                            </div>
                            <NativeSelect
                                ref={removalCourseInput}
                                label="Mandatory course"
                                description="Only courses eligible for a removal request are listed."
                                value={activeRemoval?.course?.courseId ?? ""}
                                onChange={(event) => {
                                    const course = requestableCourses.find((item) => item.courseId === event.currentTarget.value) ?? null;
                                    setRemovalTarget((current) => current ? { ...current, course } : current);
                                    setRemovalReason(null);
                                    setReasonOptions(null);
                                    setRemovalErrors((current) => ({ ...current, course: undefined, reason: undefined, form: undefined }));
                                }}
                                error={removalErrors.course}
                                disabled={submittingRemoval}
                                required
                            >
                                <option value="">Choose a course</option>
                                {requestableCourses.map((course) => (
                                    <option
                                        key={course.courseId}
                                        value={course.courseId}
                                    >
                                        {course.courseCode} · {course.courseName}
                                    </option>
                                ))}
                            </NativeSelect>
                            <NativeSelect
                                ref={removalReasonInput}
                                label="Removal reason"
                                description={!selectedRemovalCourseId ? "Choose a course first."
                                    : reasonError ? undefined
                                    : !validReasons ? "Checking valid reasons…"
                                    : availableReasons.length ? "Only reasons valid for this course are shown."
                                    : "No removal reasons are currently available for this course."}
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
                                disabled={submittingRemoval || !selectedRemovalCourseId || !validReasons || !availableReasons.length}
                                required
                            >
                                <option value="">Choose a reason</option>
                                {availableReasons.map(({ value, label }) => (
                                    <option key={value} value={value}>{label}</option>
                                ))}
                            </NativeSelect>
                            {reasonError && (
                                <Alert color="red" title="Unable to check removal reasons">
                                    {reasonError}
                                    <Button variant="subtle" size="compact-sm" mt="xs"
                                        onClick={() => { setRemovalReason(null); setReasonAttempt((value) => value + 1); }}>
                                        Retry
                                    </Button>
                                </Alert>
                            )}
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
                                    disabled={submittingRemoval || !removalReason || !validReasons?.includes(removalReason)}
                                >
                                    Submit request
                                </Button>
                            </Group>
                        </Stack>
                    </form>
                </Modal>
                <Flex gap="sm" align="center" justify="space-between" wrap="wrap" role="toolbar" aria-label="Mandatory course tools">
                    <TextInput
                        aria-label="Search mandatory courses"
                        placeholder="Search course name or code"
                        leftSection={<IconSearch size={17} />}
                        value={search}
                        onChange={(event) => setSearch(event.currentTarget.value)}
                        radius="md"
                        size="sm"
                        style={{ flex: "1 1 220px", minWidth: 0 }}
                    />
                    {canRequestRemoval && (requestableCourses.length > 0 ||
                        courses.every((course) => removalStatus(course) === "Pending")) && (
                        <Tooltip
                            label="All mandatory courses already have pending removal requests."
                            disabled={requestableCourses.length > 0}
                            withArrow
                        >
                            <span style={{ display: "inline-flex", flexShrink: 0, marginLeft: "auto" }}>
                                <Button
                                    type="button"
                                    variant="light"
                                    className="mandatory-course-removal-action"
                                    color="gray"
                                    size="compact-sm"
                                    radius="sm"
                                    h={40}
                                    px={12}
                                    leftSection={<IconFlag size={14} aria-hidden="true" />}
                                    fz="xs"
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

                <div
                    className="mandatory-courses-list course-list"
                    role="region"
                    aria-label="Failed and unattended courses"
                    tabIndex={0}
                >
                    {MANDATORY_GROUPS.map(({ status, label, empty }) => {
                        const group = sortedCourses.filter((course) => course.status === status);
                        const all = courses.filter((course) => course.status === status).length;
                        return (
                            <section key={status} aria-label={label}>
                                <Group gap={8} mb={6}>
                                    <Text size="sm" fw={600}>
                                        {label}
                                    </Text>
                                    <Badge
                                        size="sm"
                                        variant="light"
                                        color={status === "failed" ? "red" : "orange"}
                                    >
                                        {all}
                                    </Badge>
                                </Group>
                                {group.length === 0 ? (
                                    <Text size="sm" c="dimmed">
                                        {all > 0 ? "No courses match your search." : empty}
                                    </Text>
                                ) : (
                                    <Table verticalSpacing={8} horizontalSpacing="xs">
                                        <Table.Thead>
                                            <Table.Tr>
                                                <Table.Th>Course</Table.Th>
                                                <Table.Th>Hours</Table.Th>
                                                {onAdd && <Table.Th>Action</Table.Th>}
                                            </Table.Tr>
                                        </Table.Thead>
                                        <Table.Tbody>
                                            {group.map((course) => (
                                                <Table.Tr key={course.courseId}>
                                                    <Table.Td>
                                                        <Group gap={8}>
                                                            <Text
                                                                size="sm"
                                                                fw={700}
                                                                style={{ whiteSpace: "nowrap" }}
                                                            >
                                                                {course.courseCode}
                                                            </Text>
                                                            {removalAction(course)}
                                                        </Group>
                                                        <Text fz="xs" lh={1.4} c="dimmed">
                                                            {course.courseName}
                                                            {course.recommendedSemester != null &&
                                                                ` · Semester ${course.recommendedSemester}`}
                                                        </Text>
                                                    </Table.Td>
                                                    <Table.Td>
                                                        <Text size="sm" fw={600} style={{ whiteSpace: "nowrap" }}>
                                                            {course.creditHours} hrs
                                                        </Text>
                                                    </Table.Td>
                                                    {onAdd && (
                                                        <Table.Td>{courseAction(course)}</Table.Td>
                                                    )}
                                                </Table.Tr>
                                            ))}
                                        </Table.Tbody>
                                    </Table>
                                )}
                            </section>
                        );
                    })}
                </div>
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
                        borderRadius: 12,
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
                            {removalAction(course)}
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
            ))}

            <Text size="xs" c="dimmed">
                A mandatory course remains required unless its removal is approved.
            </Text>
        </Stack>
    );
}
