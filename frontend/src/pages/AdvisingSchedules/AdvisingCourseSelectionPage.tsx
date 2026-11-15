
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams, useNavigate } from "react-router";
import {
    Alert,
    ActionIcon,
    Avatar,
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
    Tabs,
    Table,
    TextInput,
    Select,
    useMantineTheme,
} from "@mantine/core";
import {
    IconArrowLeft,
    IconChevronRight,
    IconSearch,
    IconLock,
    IconX,
    IconArrowRight,
    IconCircleCheck,
    IconAlertTriangle,
} from "@tabler/icons-react";

import { AppHeader } from "../../components/AppHeader.tsx";
import {
    getStudentById,
    type StudentDetails,
} from "../../api/students.ts";
import {
    getActiveTerm,
    getTerm,
    type Term,
} from "../../api/terms.ts";
import {
    getAdvisingScheduleDetails,
    type AdvisingSchedule,
    type CreditSummary,
    addMandatoryCourse,
    getEligibleAdditionalCourses,
    addAdditionalCourse,
    type EligibleAdditionalCoursesResponse,
    removeAdditionalCourse,
    getBachelorProjectOptions,
    addBachelorProject,
    removeBachelorProject,
    type BachelorProjectOptions,
} from "../../api/advisingSchedules.ts";
import { MandatoryCoursesCard } from "../../components/MandatoryCoursesCard.tsx";
import "../advisingWorkspace.css";
import { useAuth } from "../../context/AuthContext.tsx";
import {
    getExtraHoursOptions,
    getDraftExtraHoursRequest,
    type DraftExtraHoursRequest,
    type ExtraHoursOptions,
} from "../../api/extraHours.ts";
import { continueCourseDraftToSlots } from "../../api/schedules.ts";

interface PageData {
    student: StudentDetails;
    term: Term;
    schedule: AdvisingSchedule;
    creditSummary: CreditSummary;
    creditAllowanceError: string | null;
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

// Calculate the hours represented by the saved schedule.
function calculateScheduleHours(schedule: AdvisingSchedule): number {
    const regularHours = [
        ...schedule.mandatoryCourses,
        ...schedule.additionalCourses,
    ].reduce((total, course) => total + course.creditHours, 0);

    return regularHours + (schedule.bachelorProject?.creditHours ?? 0);
}

export function AdvisingCourseSelectionPage() {
    const theme = useMantineTheme();
    const navigate = useNavigate();

    const [draftAction, setDraftAction] = useState<"continue" | null>(null);
    const [draftError, setDraftError] = useState<string | null>(null);

    const { studentId } = useParams<{ studentId: string }>();

    const slotsPath = `/advising-students/${encodeURIComponent(
        studentId ?? "",
    )}/advising-schedule/slots`;

    const [searchParams] = useSearchParams();
    const termId = searchParams.get("termId");

    const [activeTab, setActiveTab] = useState<string | null>("mandatory");
    const { user } = useAuth();

    const [extraHoursOptions, setExtraHoursOptions] =
        useState<ExtraHoursOptions | null>(null);

    const [draftExtraHoursRequest, setDraftExtraHoursRequest] =
        useState<DraftExtraHoursRequest | null>(null);

    const [requestStatusError, setRequestStatusError] =
        useState<string | null>(null);

    const [data, setData] = useState<PageData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    const [addingCourseId, setAddingCourseId] = useState<string | null>(null);
    const [removingCourseId, setRemovingCourseId] = useState<string | null>(null);
    const [addError, setAddError] = useState<string | null>(null);

    const [additionalOptions, setAdditionalOptions] =
        useState<EligibleAdditionalCoursesResponse | null>(null);

    const [additionalLoading, setAdditionalLoading] = useState(true);
    const [additionalError, setAdditionalError] = useState<string | null>(null);
    const [additionalSearch, setAdditionalSearch] = useState("");
    const [additionalAttempt, setAdditionalAttempt] = useState(0);

    // Bachelor Project state
    const [bachelorOptions, setBachelorOptions] =
        useState<BachelorProjectOptions | null>(null);

    const [bachelorLoading, setBachelorLoading] = useState(true);
    const [bachelorError, setBachelorError] = useState<string | null>(null);

    const [selectedProjectCourseId, setSelectedProjectCourseId] =
        useState<string | null>(null);

    const [selectedProjectSeason, setSelectedProjectSeason] =
        useState<"Winter" | "Spring" | null>(null);

    const [bachelorSaving, setBachelorSaving] = useState(false);

    const loadedStudentId = data?.student.studentId;
    const loadedTermId = data?.term._id;
    const scheduleUpdatedAt = data?.schedule.updatedAt;

    // Load student, term and existing schedule.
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
                    termId !== null ? getTerm(termId) : getActiveTerm(),
                ]);

                if (!term) {
                    throw new Error("No active academic term is configured.");
                }

                const details = await getAdvisingScheduleDetails(
                    studentId,
                    term._id,
                );

                if (!details) {
                    throw new Error(
                        "No advising schedule exists for this student and term. Return to the student profile to create a draft.",
                    );
                }

                if (!cancelled) {
                    setData({
                        student,
                        term,
                        schedule: details.schedule,
                        creditSummary: {
                            ...details.creditSummary,
                            selectedHours: calculateScheduleHours(details.schedule),
                        },
                        creditAllowanceError: details.creditAllowanceError,
                    });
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

    // Load additional-course and extra-hours information.
    useEffect(() => {
        let cancelled = false;

        async function loadOptions() {
            setAdditionalError(null);

            if (!loadedStudentId || !loadedTermId) {
                setAdditionalOptions(null);
                setAdditionalLoading(false);
                return;
            }

            const targetStudent = loadedStudentId;
            const targetTerm = loadedTermId;

            setAdditionalLoading(true);

            try {
                const [options, extra, requestStatus] = await Promise.all([
                    getEligibleAdditionalCourses(targetStudent, targetTerm),

                    user?.role === "Advisor"
                        ? getExtraHoursOptions(targetStudent, targetTerm).catch(() => null)
                        : Promise.resolve(null),

                    getDraftExtraHoursRequest(targetStudent, targetTerm)
                        .then((result) => ({ ...result, error: null }))
                        .catch((err: unknown) => ({
                            request: null,
                            error:
                                err instanceof Error
                                    ? err.message
                                    : "Unable to load extra-hours request status.",
                        })),
                ]);

                if (!cancelled) {
                    setAdditionalOptions(options);
                    setExtraHoursOptions(extra);
                    setDraftExtraHoursRequest(requestStatus.request);
                    setRequestStatusError(requestStatus.error);
                }
            } catch (err) {
                if (!cancelled) {
                    setAdditionalError(
                        err instanceof Error
                            ? err.message
                            : "Unable to load additional courses.",
                    );
                }
            } finally {
                if (!cancelled) {
                    setAdditionalLoading(false);
                }
            }
        }

        void loadOptions();

        return () => {
            cancelled = true;
        };
    }, [
        loadedStudentId,
        loadedTermId,
        scheduleUpdatedAt,
        additionalAttempt,
        user?.role,
    ]);

    // Load Bachelor Project eligibility and available project courses.
    useEffect(() => {
        let cancelled = false;

        async function loadBachelorOptions() {
            if (!loadedStudentId || !loadedTermId) {
                setBachelorOptions(null);
                setBachelorLoading(false);
                return;
            }

            setBachelorLoading(true);
            setBachelorError(null);

            try {
                const options = await getBachelorProjectOptions(
                    loadedStudentId,
                    loadedTermId,
                );

                if (!cancelled) {
                    setBachelorOptions(options);

                    if (options.current) {
                        setSelectedProjectCourseId(options.current.course);
                        setSelectedProjectSeason(options.current.season);
                    } else {
                        setSelectedProjectCourseId(null);
                        setSelectedProjectSeason(
                            options.seasons[0] ?? null,
                        );
                    }
                }
            } catch (err) {
                if (!cancelled) {
                    setBachelorError(
                        err instanceof Error
                            ? err.message
                            : "Unable to load Bachelor Project options.",
                    );
                }
            } finally {
                if (!cancelled) {
                    setBachelorLoading(false);
                }
            }
        }

        void loadBachelorOptions();

        return () => {
            cancelled = true;
        };
    }, [loadedStudentId, loadedTermId, scheduleUpdatedAt]);

    useEffect(() => {
        const refreshRequest = () =>
            setAdditionalAttempt((value) => value + 1);

        window.addEventListener("focus", refreshRequest);

        return () => window.removeEventListener("focus", refreshRequest);
    }, []);

    const mandatoryOutstanding =
        (additionalOptions?.unselectedMandatoryCourseIds.length ?? 0) > 0;

    const selectedAdditionalIds = new Set(
        data?.schedule.additionalCourses.map((course) => course.course) ?? [],
    );

    const additionalCourseRows = [
        ...(additionalOptions?.courses ?? [])
            .filter((course) => !selectedAdditionalIds.has(course._id))
            .map((course) => ({
                ...course,
                isAdded: false,
            })),

        ...(data?.schedule.additionalCourses ?? []).map((course) => ({
            _id: course.course,
            courseCode: course.courseCode,
            courseName: course.courseName,
            creditHours: course.creditHours,
            recommendedSemester: null,
            isAdded: true,
        })),
    ].sort((a, b) => a.courseCode.localeCompare(b.courseCode));

    const filteredAdditionalCourses = additionalCourseRows.filter((course) => {
        const query = additionalSearch.trim().toLowerCase();

        return (
            course.courseCode.toLowerCase().includes(query) ||
            course.courseName.toLowerCase().includes(query)
        );
    });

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

              ...(data.schedule.bachelorProject
                  ? [
                        {
                            ...data.schedule.bachelorProject,
                            category: "Bachelor Project",
                        },
                    ]
                  : []),
          ]
        : [];

    const isReadOnly =
        data !== null &&
        (data.schedule.status !== "draft" || !data.term.isActive);

    const selectedHours = data
        ? calculateScheduleHours(data.schedule)
        : 0;

    const baseAllowedHours =
        data?.creditSummary.effectiveAllowedHours ??
        data?.creditSummary.baseAllowedHours ??
        null;

    const creditProgress =
        baseAllowedHours !== null && baseAllowedHours > 0
            ? Math.min(100, (selectedHours / baseAllowedHours) * 100)
            : 0;

    const exceedsBase =
        baseAllowedHours !== null && selectedHours > baseAllowedHours;

    async function handleAddCourse(
        courseId: string,
        category: "mandatory" | "additional",
    ) {
        if (
            !data ||
            isReadOnly ||
            addingCourseId ||
            removingCourseId ||
            draftAction ||
            bachelorSaving
        ) {
            return;
        }

        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;

        setAddingCourseId(courseId);
        setAddError(null);
        setDraftError(null);

        try {
            const addCourse =
                category === "mandatory"
                    ? addMandatoryCourse
                    : addAdditionalCourse;

            const updatedSchedule = await addCourse(
                targetStudentId,
                targetTermId,
                courseId,
            );

            const updatedSelectedHours =
                calculateScheduleHours(updatedSchedule);

            setData((current) => {
                if (
                    !current ||
                    current.student.studentId !== targetStudentId ||
                    current.term._id !== targetTermId
                ) {
                    return current;
                }

                return {
                    ...current,
                    schedule: updatedSchedule,
                    creditSummary: {
                        ...current.creditSummary,
                        selectedHours: updatedSelectedHours,
                    },
                };
            });
        } catch (err) {
            setAddError(
                err instanceof Error
                    ? err.message
                    : "Unable to add the course.",
            );
        } finally {
            setAddingCourseId(null);
        }
    }

    async function handleRemoveAdditionalCourse(courseId: string) {
        if (
            !data ||
            isReadOnly ||
            addingCourseId ||
            removingCourseId ||
            draftAction ||
            bachelorSaving
        ) {
            return;
        }

        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;

        setRemovingCourseId(courseId);
        setAddError(null);
        setDraftError(null);

        try {
            const updatedSchedule = await removeAdditionalCourse(
                targetStudentId,
                targetTermId,
                courseId,
            );

            const updatedSelectedHours =
                calculateScheduleHours(updatedSchedule);

            setData((current) => {
                if (
                    !current ||
                    current.student.studentId !== targetStudentId ||
                    current.term._id !== targetTermId
                ) {
                    return current;
                }

                return {
                    ...current,
                    schedule: updatedSchedule,
                    creditSummary: {
                        ...current.creditSummary,
                        selectedHours: updatedSelectedHours,
                    },
                };
            });
        } catch (err) {
            setAddError(
                err instanceof Error
                    ? err.message
                    : "Unable to remove the course.",
            );
        } finally {
            setRemovingCourseId(null);
        }
    }

    // Add the Bachelor Project to the draft.
    async function handleAddBachelorProject() {
        if (
            !data ||
            !bachelorOptions ||
            !selectedProjectCourseId ||
            !selectedProjectSeason ||
            isReadOnly ||
            bachelorSaving ||
            addingCourseId ||
            removingCourseId ||
            draftAction
        ) {
            return;
        }

        setBachelorSaving(true);
        setBachelorError(null);
        setDraftError(null);

        try {
            const updatedSchedule = await addBachelorProject(
                data.student.studentId,
                data.term._id,
                selectedProjectCourseId,
                selectedProjectSeason,
            );

            setData((current) => {
                if (
                    !current ||
                    current.student.studentId !== data.student.studentId ||
                    current.term._id !== data.term._id
                ) {
                    return current;
                }

                return {
                    ...current,
                    schedule: updatedSchedule,
                    creditSummary: {
                        ...current.creditSummary,
                        selectedHours: calculateScheduleHours(updatedSchedule),
                    },
                };
            });

            const refreshedOptions = await getBachelorProjectOptions(
                data.student.studentId,
                data.term._id,
            );

            setBachelorOptions(refreshedOptions);
        } catch (err) {
            setBachelorError(
                err instanceof Error
                    ? err.message
                    : "Unable to add the Bachelor Project.",
            );
        } finally {
            setBachelorSaving(false);
        }
    }

    // Remove the Bachelor Project from the draft.
    async function handleRemoveBachelorProject() {
        if (
            !data ||
            isReadOnly ||
            bachelorSaving ||
            addingCourseId ||
            removingCourseId ||
            draftAction
        ) {
            return;
        }

        setBachelorSaving(true);
        setBachelorError(null);
        setDraftError(null);

        try {
            const updatedSchedule = await removeBachelorProject(
                data.student.studentId,
                data.term._id,
            );

            setData((current) => {
                if (
                    !current ||
                    current.student.studentId !== data.student.studentId ||
                    current.term._id !== data.term._id
                ) {
                    return current;
                }

                return {
                    ...current,
                    schedule: updatedSchedule,
                    creditSummary: {
                        ...current.creditSummary,
                        selectedHours: calculateScheduleHours(updatedSchedule),
                    },
                };
            });

            const refreshedOptions = await getBachelorProjectOptions(
                data.student.studentId,
                data.term._id,
            );

            setBachelorOptions(refreshedOptions);
            setSelectedProjectCourseId(null);
            setSelectedProjectSeason(refreshedOptions.seasons[0] ?? null);
        } catch (err) {
            setBachelorError(
                err instanceof Error
                    ? err.message
                    : "Unable to remove the Bachelor Project.",
            );
        } finally {
            setBachelorSaving(false);
        }
    }

    async function handleContinueToSlots() {
        if (
            !data ||
            isReadOnly ||
            addingCourseId ||
            removingCourseId ||
            draftAction ||
            bachelorSaving
        ) {
            return;
        }

        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;

        setDraftAction("continue");
        setDraftError(null);

        try {
            const details = await getAdvisingScheduleDetails(
                targetStudentId,
                targetTermId,
            );

            if (!details) {
                throw new Error("The saved draft could not be found.");
            }

            if (details.schedule.status !== "draft") {
                throw new Error(
                    "This schedule is no longer a draft. Refresh the page.",
                );
            }

            const currentSelectedHours =
                calculateScheduleHours(details.schedule);

            setData((current) =>
                current &&
                current.student.studentId === targetStudentId &&
                current.term._id === targetTermId
                    ? {
                          ...current,
                          schedule: details.schedule,
                          creditSummary: {
                              ...details.creditSummary,
                              selectedHours: currentSelectedHours,
                          },
                          creditAllowanceError: details.creditAllowanceError,
                      }
                    : current,
            );

            const options = await getEligibleAdditionalCourses(
                targetStudentId,
                targetTermId,
            );

            setAdditionalOptions(options);

            if (options.unselectedMandatoryCourseIds.length > 0) {
                throw new Error(
                    "Address all mandatory courses before continuing to slots.",
                );
            }

            if (
                details.schedule.mandatoryCourses.length +
                    details.schedule.additionalCourses.length +
                    (details.schedule.bachelorProject ? 1 : 0) ===
                0
            ) {
                throw new Error(
                    "Select at least one course before continuing to slots.",
                );
            }

            if (
                details.creditAllowanceError ||
                details.creditSummary.baseAllowedHours === null
            ) {
                throw new Error(
                    "A valid credit allowance is required before continuing.",
                );
            }

            const allowedHours =
                details.creditSummary.effectiveAllowedHours ??
                details.creditSummary.baseAllowedHours;

            if (currentSelectedHours > allowedHours) {
                throw new Error(
                    "The selected courses exceed the current base credit allowance.",
                );
            }

            await continueCourseDraftToSlots(
                targetStudentId,
                targetTermId,
            );

            navigate(
                `${slotsPath}?termId=${encodeURIComponent(targetTermId)}`,
            );
        } catch (err) {
            setDraftError(
                err instanceof Error
                    ? err.message
                    : "Unable to verify the saved draft.",
            );
        } finally {
            setDraftAction(null);
        }
    }

    return (
        <Stack gap={24} className="course-selection-page">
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
                        title="Build advising schedule"
                        subtitle="Start with mandatory courses, then use the remaining allowance for additional courses"
                    />

                    {data ? (
                        <Group
                            className="schedule-student-summary"
                            justify="space-between"
                            align="center"
                            gap="md"
                            mt={14}
                            py={8}
                        >
                            <Group gap={12} wrap="nowrap" style={{ minWidth: 0 }}>
                                <Avatar
                                    color="brand"
                                    radius="xl"
                                    size={46}
                                    style={{ flexShrink: 0 }}
                                    aria-hidden="true"
                                >
                                    {data.student.fullName
                                        .trim()
                                        .split(/\s+/)
                                        .filter(Boolean)
                                        .slice(0, 2)
                                        .map((part) => part.charAt(0))
                                        .join("")
                                        .toUpperCase()}
                                </Avatar>

                                <Box style={{ minWidth: 0 }}>
                                    <Text
                                        fw={600}
                                        size="md"
                                        lh={1.4}
                                        style={{ overflowWrap: "anywhere" }}
                                    >
                                        {data.student.fullName}
                                    </Text>

                                    <Text size="sm" c="dimmed" mt={2}>
                                        {data.student.studentId}
                                        {"major" in data.student &&
                                            typeof data.student.major === "string" && (
                                                <>
                                                    {" · "}
                                                    {data.student.major === "CS"
                                                        ? "Computer Science"
                                                        : data.student.major === "DMET"
                                                          ? "Digital Media Engineering"
                                                          : data.student.major}
                                                </>
                                            )}
                                    </Text>
                                </Box>
                            </Group>

                            <Group gap={24} align="center">
                                <Box>
                                    <Text size="xs" c="dimmed" mb={3}>
                                        Current semester
                                    </Text>
                                    <Text size="sm" fw={600}>
                                        Semester {data.student.currentSemester}
                                    </Text>
                                </Box>

                                <Box>
                                    <Text size="xs" c="dimmed" mb={3}>
                                        Academic term
                                    </Text>
                                    <Text size="sm" fw={600}>
                                        {data.term.name}
                                    </Text>
                                </Box>
                            </Group>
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
                            onClick={() => setAttempt((value) => value + 1)}
                            style={{ alignSelf: "flex-start" }}
                        >
                            Retry
                        </Button>
                    </Stack>
                </Alert>
            ) : data ? (
                <>
                    <Group className="schedule-stages" gap="sm">
                        <Badge
                            color="brand"
                            variant="light"
                            size="lg"
                            radius="xl"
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

                    <style>{`
                        @media (min-width: ${theme.breakpoints.lg}) {
                            .advising-course-selection .available-course-scroll,
                            .advising-course-selection .mandatory-course-list div:has(> table) {
                                max-height: min(420px, 50dvh);
                                overflow-y: auto;
                                scrollbar-gutter: stable;
                            }
                            .advising-course-selection .selected-course-scroll {
                                max-height: min(300px, 35dvh);
                                overflow-y: auto;
                                scrollbar-gutter: stable;
                            }
                            .advising-course-selection .available-course-scroll thead,
                            .advising-course-selection .mandatory-course-list thead {
                                position: sticky;
                                top: 0;
                                z-index: 1;
                                background: #f7f9fc;
                            }
                        }
                    `}</style>

                    <Grid
                        align="flex-start"
                        className="advising-course-selection"
                    >
                        {/* Available courses */}
                        <Grid.Col span={{ base: 12, lg: 7 }}>
                            <Paper
                                className="schedule-course-picker"
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor: "var(--mantine-color-gray-2)",
                                }}
                            >
                                <Stack gap="md">
                                    <Box>
                                        <Text
                                            size="xs"
                                            fw={700}
                                            c="dimmed"
                                            tt="uppercase"
                                            mb={10}
                                            style={{ letterSpacing: 1.6 }}
                                        >
                                            Course selection
                                        </Text>

                                        <Title order={3}>
                                            {activeTab === "additional"
                                                ? "Choose additional courses"
                                                : "Start with mandatory courses"}
                                        </Title>

                                        <Text size="sm" c="dimmed" mt={4}>
                                            {activeTab === "additional"
                                                ? "Add eligible courses within the remaining credit allowance."
                                                : "Add failed and unattended courses to the draft before selecting additional courses."}
                                        </Text>
                                    </Box>

                                    {isReadOnly ? (
                                        <Text size="sm" c="dimmed">
                                            View the saved courses in Selected Courses.
                                            Course selection is unavailable for this schedule.
                                        </Text>
                                    ) : (
                                        <Stack gap="sm">
                                            {addError && (
                                                <Alert
                                                    color="red"
                                                    title="Course could not be updated"
                                                    withCloseButton
                                                    onClose={() => setAddError(null)}
                                                >
                                                    {addError}
                                                </Alert>
                                            )}

                                            <Tabs
                                                value={activeTab}
                                                onChange={setActiveTab}
                                                color="brand"
                                                keepMounted={false}
                                                styles={{
                                                    list: {
                                                        borderColor: "#e3e7ef",
                                                        gap: 24,
                                                    },
                                                    tab: {
                                                        padding: "16px 0",
                                                        fontWeight: 600,
                                                        fontSize: 15,
                                                    },
                                                    panel: { paddingTop: 20 },
                                                }}
                                            >
                                                <Tabs.List>
                                                    <Tabs.Tab
                                                        value="mandatory"
                                                        style={{
                                                            color:
                                                                activeTab === "mandatory"
                                                                    ? "var(--mantine-color-brand-7)"
                                                                    : "var(--mantine-color-gray-6)",
                                                        }}
                                                    >
                                                        Mandatory
                                                    </Tabs.Tab>

                                                    <Tabs.Tab
                                                        value="additional"
                                                        style={{
                                                            color:
                                                                activeTab === "additional"
                                                                    ? "var(--mantine-color-brand-7)"
                                                                    : "var(--mantine-color-gray-6)",
                                                        }}
                                                        rightSection={
                                                            mandatoryOutstanding ? (
                                                                <IconLock size={14} />
                                                            ) : undefined
                                                        }
                                                    >
                                                        Additional courses
                                                    </Tabs.Tab>
                                                </Tabs.List>

                                                <Tabs.Panel value="mandatory">
                                                    <Box
                                                        className="mandatory-course-list"
                                                        role="region"
                                                        aria-label="Mandatory courses"
                                                    >
                                                        <MandatoryCoursesCard
                                                            layout="table"
                                                            key={data.student.studentId}
                                                            studentId={data.student.studentId}
                                                            selectedCourseIds={data.schedule.mandatoryCourses.map(
                                                                (course) => course.course,
                                                            )}
                                                            addingCourseId={addingCourseId}
                                                            selectionDisabled={
                                                                baseAllowedHours === null ||
                                                                addingCourseId !== null ||
                                                                removingCourseId !== null ||
                                                                draftAction !== null ||
                                                                bachelorSaving
                                                            }
                                                            onAdd={(courseId) => {
                                                                void handleAddCourse(
                                                                    courseId,
                                                                    "mandatory",
                                                                );
                                                            }}
                                                            extraHoursCourseIds={
                                                                draftExtraHoursRequest ||
                                                                requestStatusError ||
                                                                additionalLoading
                                                                    ? []
                                                                    : extraHoursOptions?.courses.map(
                                                                          (c) => c._id,
                                                                      )
                                                            }
                                                            requestedCourseIds={draftExtraHoursRequest?.courses.map(
                                                                (c) => c.id,
                                                            )}
                                                            extraHoursRequestStatus={
                                                                draftExtraHoursRequest?.status
                                                            }
                                                            onRequestExtraHours={(courseId) =>
                                                                navigate(
                                                                    `/advising-students/${encodeURIComponent(
                                                                        data.student.studentId,
                                                                    )}/extra-hours?termId=${encodeURIComponent(
                                                                        data.term._id,
                                                                    )}&courseId=${encodeURIComponent(courseId)}`,
                                                                )
                                                            }
                                                        />
                                                    </Box>
                                                </Tabs.Panel>

                                                <Tabs.Panel value="additional">
                                                    <Stack gap="md">
                                                        {additionalLoading &&
                                                        additionalOptions === null ? (
                                                            <Group justify="center" py={40}>
                                                                <Loader size="sm" color="brand" />
                                                                <Text size="sm" c="dimmed">
                                                                    Loading eligible courses…
                                                                </Text>
                                                            </Group>
                                                        ) : additionalError ? (
                                                            <Alert
                                                                color="red"
                                                                title="Unable to load courses"
                                                            >
                                                                <Text size="sm">
                                                                    {additionalError}
                                                                </Text>
                                                                <Button
                                                                    mt="sm"
                                                                    size="compact-sm"
                                                                    variant="light"
                                                                    onClick={() =>
                                                                        setAdditionalAttempt(
                                                                            (value) => value + 1,
                                                                        )
                                                                    }
                                                                >
                                                                    Retry
                                                                </Button>
                                                            </Alert>
                                                        ) : mandatoryOutstanding ? (
                                                            <Group
                                                                gap="md"
                                                                align="flex-start"
                                                                wrap="nowrap"
                                                                py="md"
                                                                role="status"
                                                            >
                                                                <Box
                                                                    p={10}
                                                                    style={{
                                                                        display: "flex",
                                                                        flexShrink: 0,
                                                                        alignItems: "center",
                                                                        justifyContent: "center",
                                                                        background:
                                                                            "var(--mantine-color-brand-0)",
                                                                        borderRadius: 12,
                                                                        color:
                                                                            "var(--mantine-color-brand-5)",
                                                                    }}
                                                                >
                                                                    <IconLock
                                                                        size={24}
                                                                        stroke={1.5}
                                                                    />
                                                                </Box>

                                                                <Stack
                                                                    gap={6}
                                                                    style={{ minWidth: 0 }}
                                                                >
                                                                    <Text fw={600}>
                                                                        Mandatory courses come first
                                                                    </Text>
                                                                    <Text
                                                                        size="sm"
                                                                        c="dimmed"
                                                                        lh={1.5}
                                                                    >
                                                                        Include each mandatory course
                                                                        in the draft, or obtain an
                                                                        approved removal, to unlock
                                                                        additional courses.
                                                                    </Text>
                                                                    <Button
                                                                        variant="subtle"
                                                                        color="brand"
                                                                        size="compact-sm"
                                                                        rightSection={
                                                                            <IconArrowRight size={16} />
                                                                        }
                                                                        onClick={() =>
                                                                            setActiveTab("mandatory")
                                                                        }
                                                                        style={{
                                                                            alignSelf: "flex-start",
                                                                        }}
                                                                    >
                                                                        Back to mandatory courses
                                                                    </Button>
                                                                </Stack>
                                                            </Group>
                                                        ) : (
                                                            <>
                                                                <TextInput
                                                                    aria-label="Search additional courses"
                                                                    placeholder="Search course name or code"
                                                                    leftSection={
                                                                        <IconSearch size={17} />
                                                                    }
                                                                    value={additionalSearch}
                                                                    onChange={(event) =>
                                                                        setAdditionalSearch(
                                                                            event.currentTarget.value,
                                                                        )
                                                                    }
                                                                    radius="md"
                                                                    size="md"
                                                                />

                                                                <Box
                                                                    className="available-course-scroll"
                                                                    role="region"
                                                                    aria-label="Available additional courses"
                                                                    tabIndex={0}
                                                                    style={{
                                                                        overflowX: "auto",
                                                                    }}
                                                                >
                                                                    <Table
                                                                        miw={440}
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
                                                                                <Table.Th>
                                                                                    Course
                                                                                </Table.Th>
                                                                                <Table.Th ta="right">
                                                                                    Credit hrs
                                                                                </Table.Th>
                                                                                <Table.Th ta="right">
                                                                                    Action
                                                                                </Table.Th>
                                                                            </Table.Tr>
                                                                        </Table.Thead>

                                                                        <Table.Tbody>
                                                                            {filteredAdditionalCourses.map(
                                                                                (course) => {
                                                                                    const requested =
                                                                                        !course.isAdded &&
                                                                                        draftExtraHoursRequest?.courses.some(
                                                                                            (c) =>
                                                                                                c.id === course._id,
                                                                                        );

                                                                                    const requestExtra =
                                                                                        !draftExtraHoursRequest &&
                                                                                        !requestStatusError &&
                                                                                        !additionalLoading &&
                                                                                        extraHoursOptions?.courses.some(
                                                                                            (c) =>
                                                                                                c._id === course._id,
                                                                                        );

                                                                                    const reason = course.isAdded
                                                                                        ? null
                                                                                        : mandatoryOutstanding
                                                                                          ? "Address mandatory courses first."
                                                                                          : baseAllowedHours === null
                                                                                            ? "Credit allowance is unavailable."
                                                                                            : selectedHours +
                                                                                                  course.creditHours >
                                                                                                  baseAllowedHours &&
                                                                                              !requestExtra
                                                                                              ? "This course exceeds the remaining active allowance."
                                                                                              : null;

                                                                                    return (
                                                                                        <Table.Tr
                                                                                            key={course._id}
                                                                                            style={{
                                                                                                backgroundColor:
                                                                                                    course.isAdded
                                                                                                        ? "#f7f9fc"
                                                                                                        : undefined,
                                                                                            }}
                                                                                        >
                                                                                            <Table.Td>
                                                                                                <Text
                                                                                                    size="sm"
                                                                                                    fw={700}
                                                                                                >
                                                                                                    {course.courseCode}
                                                                                                </Text>
                                                                                                <Text
                                                                                                    size="sm"
                                                                                                    c="dimmed"
                                                                                                    mt={4}
                                                                                                >
                                                                                                    {course.courseName}
                                                                                                </Text>
                                                                                                {course.recommendedSemester !==
                                                                                                    null && (
                                                                                                    <Text
                                                                                                        size="xs"
                                                                                                        c="dimmed"
                                                                                                        mt={5}
                                                                                                    >
                                                                                                        Semester{" "}
                                                                                                        {course.recommendedSemester}
                                                                                                    </Text>
                                                                                                )}
                                                                                            </Table.Td>

                                                                                            <Table.Td ta="right">
                                                                                                <Text fw={600}>
                                                                                                    {course.creditHours}
                                                                                                </Text>
                                                                                            </Table.Td>

                                                                                            <Table.Td ta="right">
                                                                                                {requested ? (
                                                                                                    <Badge
                                                                                                        color="orange"
                                                                                                        variant="light"
                                                                                                        tt="none"
                                                                                                        role="status"
                                                                                                    >
                                                                                                        {draftExtraHoursRequest?.status ===
                                                                                                        "Pending"
                                                                                                            ? "Pending approval"
                                                                                                            : "Approved · not active"}
                                                                                                    </Badge>
                                                                                                ) : (
                                                                                                    <Tooltip
                                                                                                        label={reason ?? ""}
                                                                                                        disabled={!reason}
                                                                                                        withArrow
                                                                                                    >
                                                                                                        <span
                                                                                                            style={{
                                                                                                                display: "inline-block",
                                                                                                            }}
                                                                                                        >
                                                                                                            <Button
                                                                                                                variant="light"
                                                                                                                color="brand"
                                                                                                                radius="md"
                                                                                                                size="compact-sm"
                                                                                                                loading={
                                                                                                                    !course.isAdded &&
                                                                                                                    addingCourseId ===
                                                                                                                        course._id
                                                                                                                }
                                                                                                                disabled={
                                                                                                                    course.isAdded ||
                                                                                                                    reason !== null ||
                                                                                                                    addingCourseId !==
                                                                                                                        null ||
                                                                                                                    removingCourseId !==
                                                                                                                        null ||
                                                                                                                    draftAction !==
                                                                                                                        null ||
                                                                                                                    bachelorSaving
                                                                                                                }
                                                                                                                styles={{
                                                                                                                    root: course.isAdded
                                                                                                                        ? {
                                                                                                                              backgroundColor:
                                                                                                                                  "#eaf2ff",
                                                                                                                              color: "#527cb5",
                                                                                                                              opacity: 1,
                                                                                                                          }
                                                                                                                        : undefined,
                                                                                                                }}
                                                                                                                onClick={() => {
                                                                                                                    if (requestExtra) {
                                                                                                                        navigate(
                                                                                                                            `/advising-students/${encodeURIComponent(
                                                                                                                                data.student.studentId,
                                                                                                                            )}/extra-hours?termId=${encodeURIComponent(
                                                                                                                                data.term._id,
                                                                                                                            )}&courseId=${encodeURIComponent(course._id)}`,
                                                                                                                        );
                                                                                                                    } else {
                                                                                                                        void handleAddCourse(
                                                                                                                            course._id,
                                                                                                                            "additional",
                                                                                                                        );
                                                                                                                    }
                                                                                                                }}
                                                                                                            >
                                                                                                                {course.isAdded
                                                                                                                    ? "✓ Added"
                                                                                                                    : requestExtra
                                                                                                                      ? "Request extra hours"
                                                                                                                      : "Add"}
                                                                                                            </Button>
                                                                                                        </span>
                                                                                                    </Tooltip>
                                                                                                )}
                                                                                            </Table.Td>
                                                                                        </Table.Tr>
                                                                                    );
                                                                                },
                                                                            )}
                                                                        </Table.Tbody>
                                                                    </Table>
                                                                </Box>

                                                                {filteredAdditionalCourses.length ===
                                                                    0 && (
                                                                    <Stack
                                                                        gap={4}
                                                                        py="xl"
                                                                        align="center"
                                                                    >
                                                                        <Text size="sm" fw={600}>
                                                                            {additionalSearch.trim()
                                                                                ? "No matching courses"
                                                                                : "No eligible additional courses"}
                                                                        </Text>
                                                                        <Text
                                                                            size="sm"
                                                                            c="dimmed"
                                                                        >
                                                                            {additionalSearch.trim()
                                                                                ? "Try another course name or code."
                                                                                : "No additional courses are available for this student and term."}
                                                                        </Text>
                                                                    </Stack>
                                                                )}
                                                            </>
                                                        )}
                                                    </Stack>
                                                </Tabs.Panel>
                                            </Tabs>
                                        </Stack>
                                    )}
                                </Stack>
                            </Paper>

                            {/* Bachelor Project section */}
                            <Paper
                                radius={24}
                                p="xl"
                                mt="lg"
                                withBorder
                                style={{
                                    borderColor: "var(--mantine-color-gray-2)",
                                }}
                            >
                                <Stack gap="md">
                                    <Box>
                                        <Text
                                            size="xs"
                                            fw={700}
                                            c="dimmed"
                                            tt="uppercase"
                                            mb={8}
                                            style={{ letterSpacing: 1.6 }}
                                        >
                                            Requirement 60
                                        </Text>

                                        <Title order={3}>
                                            Bachelor Project
                                        </Title>

                                        <Text size="sm" c="dimmed" mt={4}>
                                            Add the Bachelor Project to this student's
                                            advising schedule.
                                        </Text>
                                    </Box>

                                    {bachelorLoading ? (
                                        <Group gap="sm">
                                            <Loader size="sm" color="brand" />
                                            <Text size="sm" c="dimmed">
                                                Checking Bachelor Project eligibility…
                                            </Text>
                                        </Group>
                                    ) : bachelorError ? (
                                        <Alert
                                            color="red"
                                            title="Bachelor Project unavailable"
                                        >
                                            {bachelorError}
                                        </Alert>
                                    ) : bachelorOptions?.current ? (
                                        <Stack gap="sm">
                                            <Alert
                                                color="green"
                                                title="Bachelor Project added"
                                            >
                                                <Text size="sm" fw={600}>
                                                    {bachelorOptions.current.courseCode} ·{" "}
                                                    {bachelorOptions.current.courseName}
                                                </Text>
                                                <Text size="sm">
                                                    {bachelorOptions.current.creditHours} credit
                                                    hours · {bachelorOptions.current.season}
                                                </Text>
                                            </Alert>

                                            {!isReadOnly && (
                                                <Button
                                                    variant="light"
                                                    color="red"
                                                    loading={bachelorSaving}
                                                    disabled={
                                                        addingCourseId !== null ||
                                                        removingCourseId !== null ||
                                                        draftAction !== null
                                                    }
                                                    onClick={() =>
                                                        void handleRemoveBachelorProject()
                                                    }
                                                >
                                                    Remove Bachelor Project
                                                </Button>
                                            )}
                                        </Stack>
                                    ) : bachelorOptions?.eligibility.eligible ? (
                                        <Stack gap="sm">
                                            <Alert color="green" title="Student is eligible">
                                                This student meets the Bachelor Project
                                                eligibility requirements.
                                            </Alert>

                                            <Select
                                                label="Bachelor Project course"
                                                placeholder="Choose a project course"
                                                data={
                                                    bachelorOptions.projectCourses.map(
                                                        (course) => ({
                                                            value: course._id,
                                                            label: `${course.courseCode} · ${course.courseName} (${course.creditHours} hrs)`,
                                                        }),
                                                    )
                                                }
                                                value={selectedProjectCourseId}
                                                onChange={setSelectedProjectCourseId}
                                                searchable
                                                nothingFoundMessage="No project courses found"
                                                disabled={
                                                    isReadOnly ||
                                                    bachelorSaving ||
                                                    bachelorOptions.projectCourses.length === 0
                                                }
                                            />

                                            <Select
                                                label="Project season"
                                                placeholder="Choose Winter or Spring"
                                                data={bachelorOptions.seasons.map(
                                                    (season) => ({
                                                        value: season,
                                                        label: season,
                                                    }),
                                                )}
                                                value={selectedProjectSeason}
                                                onChange={(value) =>
                                                    setSelectedProjectSeason(
                                                        value as "Winter" | "Spring" | null,
                                                    )
                                                }
                                                disabled={
                                                    isReadOnly ||
                                                    bachelorSaving ||
                                                    bachelorOptions.seasons.length === 0
                                                }
                                            />

                                            {bachelorOptions.projectCourses.length === 0 && (
                                                <Text size="sm" c="dimmed">
                                                    No Bachelor Project courses are currently
                                                    available.
                                                </Text>
                                            )}

                                            <Button
                                                color="brand"
                                                loading={bachelorSaving}
                                                disabled={
                                                    isReadOnly ||
                                                    !selectedProjectCourseId ||
                                                    !selectedProjectSeason ||
                                                    bachelorSaving ||
                                                    addingCourseId !== null ||
                                                    removingCourseId !== null ||
                                                    draftAction !== null
                                                }
                                                onClick={() =>
                                                    void handleAddBachelorProject()
                                                }
                                            >
                                                Add Bachelor Project
                                            </Button>
                                        </Stack>
                                    ) : (
                                        <Alert
                                            color="orange"
                                            title="Student is not eligible"
                                        >
                                            {bachelorOptions?.eligibility.reason ??
                                                "The student does not currently meet the Bachelor Project eligibility requirements."}
                                        </Alert>
                                    )}
                                </Stack>
                            </Paper>
                        </Grid.Col>

                        {/* Selected courses */}
                        <Grid.Col span={{ base: 12, lg: 5 }}>
                            <Paper
                                className="schedule-selection-summary"
                                radius={24}
                                p={24}
                                withBorder
                                style={{
                                    borderColor: "var(--mantine-color-gray-2)",
                                }}
                            >
                                <Stack gap={12}>
                                    <Group
                                        justify="space-between"
                                        align="center"
                                        gap="sm"
                                    >
                                        <Title order={4}>
                                            Selected courses
                                        </Title>

                                        <Badge
                                            variant="light"
                                            color={
                                                data.schedule.status === "processed"
                                                    ? "green"
                                                    : "brand"
                                            }
                                            tt="none"
                                        >
                                            {statusLabels[data.schedule.status]}
                                        </Badge>
                                    </Group>

                                    <Text size="sm" c="dimmed">
                                        {selectedCourses.length}{" "}
                                        {selectedCourses.length === 1
                                            ? "course"
                                            : "courses"}{" "}
                                        selected
                                    </Text>

                                    <Stack gap="sm">
                                        <Box
                                            p={16}
                                            style={{
                                                background: exceedsBase
                                                    ? "var(--mantine-color-orange-0)"
                                                    : "var(--mantine-color-brand-0)",
                                                borderRadius: 12,
                                            }}
                                        >
                                            <Stack gap={10}>
                                                <Text
                                                    size="xs"
                                                    fw={600}
                                                    c="dimmed"
                                                    tt="uppercase"
                                                    style={{
                                                        letterSpacing: "0.6px",
                                                    }}
                                                >
                                                    Active credit allowance
                                                </Text>

                                                <Group
                                                    justify="space-between"
                                                    align="baseline"
                                                    gap="sm"
                                                >
                                                    <Group gap={4} align="baseline">
                                                        <Text
                                                            fz={30}
                                                            fw={700}
                                                            lh={1}
                                                            style={{
                                                                letterSpacing: "-0.8px",
                                                            }}
                                                        >
                                                            {selectedHours}
                                                        </Text>

                                                        <Text
                                                            fz={22}
                                                            fw={500}
                                                            c="dimmed"
                                                            lh={1}
                                                        >
                                                            / {baseAllowedHours ?? "—"}
                                                        </Text>

                                                        <Text size="xs" c="dimmed">
                                                            credit hrs
                                                        </Text>
                                                    </Group>

                                                    {baseAllowedHours !== null && (
                                                        <Text
                                                            size="xs"
                                                            fw={500}
                                                            c={
                                                                exceedsBase
                                                                    ? "orange.8"
                                                                    : "brand.8"
                                                            }
                                                        >
                                                            {exceedsBase
                                                                ? `${selectedHours - baseAllowedHours} hrs over allowance`
                                                                : selectedHours ===
                                                                    baseAllowedHours
                                                                  ? "Active allowance reached"
                                                                  : `${baseAllowedHours - selectedHours} hrs remaining`}
                                                        </Text>
                                                    )}
                                                </Group>

                                                {baseAllowedHours !== null && (
                                                    <Box
                                                        role="progressbar"
                                                        aria-label="Selected credits against active allowance"
                                                        aria-valuemin={0}
                                                        aria-valuemax={baseAllowedHours}
                                                        aria-valuenow={Math.min(
                                                            selectedHours,
                                                            baseAllowedHours,
                                                        )}
                                                        aria-valuetext={`${selectedHours} selected out of ${baseAllowedHours} active allowed credit hours`}
                                                        mt={2}
                                                        style={{
                                                            height: 5,
                                                            borderRadius: 999,
                                                            overflow: "hidden",
                                                            background: exceedsBase
                                                                ? "var(--mantine-color-orange-1)"
                                                                : "var(--mantine-color-brand-1)",
                                                        }}
                                                    >
                                                        <Box
                                                            style={{
                                                                width: `${creditProgress}%`,
                                                                height: "100%",
                                                                borderRadius: 999,
                                                                background: exceedsBase
                                                                    ? "var(--mantine-color-orange-6)"
                                                                    : "var(--mantine-color-brand-5)",
                                                                transition:
                                                                    "width 180ms ease",
                                                            }}
                                                        />
                                                    </Box>
                                                )}
                                            </Stack>
                                        </Box>

                                        {requestStatusError && (
                                            <Alert
                                                color="orange"
                                                title="Extra-hours status unavailable"
                                            >
                                                {requestStatusError}
                                            </Alert>
                                        )}

                                        {draftExtraHoursRequest && (
                                            <Paper
                                                p={18}
                                                radius="md"
                                                bg="orange.0"
                                                withBorder
                                                style={{
                                                    borderColor:
                                                        "var(--mantine-color-orange-2)",
                                                }}
                                            >
                                                <Stack gap={12}>
                                                    <Group
                                                        justify="space-between"
                                                        gap={8}
                                                    >
                                                        <Text fw={600} size="sm">
                                                            Extra hours requested
                                                        </Text>

                                                        <Badge
                                                            color={
                                                                draftExtraHoursRequest.activated
                                                                    ? "green"
                                                                    : "orange"
                                                            }
                                                            variant="light"
                                                            tt="none"
                                                        >
                                                            {draftExtraHoursRequest.activated
                                                                ? "Active"
                                                                : draftExtraHoursRequest.status ===
                                                                    "Pending"
                                                                  ? "Pending coordinator review"
                                                                  : "Approved"}
                                                        </Badge>
                                                    </Group>

                                                    <Text fw={700} fz={24}>
                                                        +{draftExtraHoursRequest.extraHours} credit
                                                        hours
                                                    </Text>

                                                    {draftExtraHoursRequest.courses.map(
                                                        (course) => (
                                                            <Box key={course.id}>
                                                                <Text fw={600} size="sm">
                                                                    {course.courseCode} ·{" "}
                                                                    {course.creditHours ?? "—"} course
                                                                    hours
                                                                </Text>
                                                                <Text size="xs" c="dimmed">
                                                                    {course.courseName} ·{" "}
                                                                    {course.extraHours} extra hours
                                                                    requested
                                                                </Text>
                                                            </Box>
                                                        ),
                                                    )}

                                                    <Text size="sm">
                                                        Proposed total:{" "}
                                                        <b>
                                                            {draftExtraHoursRequest.proposedTotal ??
                                                                "—"}{" "}
                                                            hours
                                                        </b>{" "}
                                                        · EGP{" "}
                                                        {draftExtraHoursRequest.totalCost.toLocaleString()}
                                                    </Text>

                                                    <Text size="xs" c="dimmed">
                                                        {draftExtraHoursRequest.activated
                                                            ? `${draftExtraHoursRequest.settlementStatus}. These hours and courses are included in the active draft.`
                                                            : draftExtraHoursRequest.status ===
                                                                "Pending"
                                                              ? "Awaiting coordinator approval. These hours are not included in the active allowance."
                                                              : `Settlement: ${draftExtraHoursRequest.settlementStatus ?? "Awaiting payment or confirmed deferral"}. Approval alone does not activate these hours.`}
                                                    </Text>
                                                </Stack>
                                            </Paper>
                                        )}

                                        {data.creditSummary.isOnProbation === true && (
                                            <Text size="xs" c="orange.8">
                                                Probation · Allowance reduced by 25% and
                                                rounded up. No increases permitted.
                                            </Text>
                                        )}

                                        {data.creditAllowanceError && (
                                            <Alert
                                                color="orange"
                                                title="Allowance unavailable"
                                            >
                                                {data.creditAllowanceError}
                                            </Alert>
                                        )}
                                    </Stack>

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
                                        <Box
                                            className="selected-course-scroll"
                                            role="region"
                                            aria-label="Selected draft courses"
                                            tabIndex={0}
                                        >
                                            <style>{`
                                                .draft-remove-action:hover:not(:disabled):not([data-disabled]) {
                                                    color: var(--mantine-color-red-7);
                                                    background: var(--mantine-color-red-0);
                                                }
                                                .draft-remove-action:focus-visible {
                                                    outline: 2px solid var(--mantine-color-brand-5);
                                                    outline-offset: 2px;
                                                }
                                            `}</style>

                                            {selectedCourses.map((course, index) => (
                                                <Box
                                                    key={course.course}
                                                    style={{
                                                        display: "grid",
                                                        gridTemplateColumns:
                                                            "minmax(0, 1fr) auto",
                                                        columnGap: 16,
                                                        alignItems: "start",
                                                        padding: "14px 0",
                                                        borderBottom:
                                                            index < selectedCourses.length - 1
                                                                ? "1px solid var(--mantine-color-gray-2)"
                                                                : undefined,
                                                    }}
                                                >
                                                    <Box style={{ minWidth: 0 }}>
                                                        <Group gap={8} align="baseline">
                                                            <Text
                                                                size="sm"
                                                                fw={700}
                                                                lh={1.35}
                                                            >
                                                                {course.courseCode}
                                                            </Text>

                                                            <Text
                                                                size="xs"
                                                                c="dimmed"
                                                                lh={1.35}
                                                            >
                                                                {course.category}
                                                            </Text>
                                                        </Group>

                                                        <Text
                                                            size="sm"
                                                            c="dimmed"
                                                            mt={3}
                                                            lh={1.4}
                                                            style={{
                                                                overflowWrap: "anywhere",
                                                            }}
                                                        >
                                                            {course.courseName}
                                                        </Text>
                                                        {course.category === "Bachelor Project" &&
    data.schedule.bachelorProject && (
        <Text size="xs" c="dimmed" mt={4}>
            {data.schedule.bachelorProject.season} season
        </Text>
    )}

                                                        
                                                    </Box>

                                                    <Box
                                                        style={{
                                                            display: "flex",
                                                            flexDirection: "row",
                                                            alignItems: "center",
                                                            gap: 8,
                                                        }}
                                                    >
                                                        <Text
                                                            size="sm"
                                                            fw={600}
                                                            lh={1.35}
                                                            style={{
                                                                whiteSpace: "nowrap",
                                                            }}
                                                        >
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

                                                        {course.category === "Additional" &&
                                                            !isReadOnly && (
                                                                <Tooltip
                                                                    label="Remove from draft"
                                                                    withArrow
                                                                >
                                                                    <span
                                                                        style={{
                                                                            display: "inline-flex",
                                                                        }}
                                                                    >
                                                                        <ActionIcon
                                                                            className="draft-remove-action"
                                                                            variant="subtle"
                                                                            color="gray"
                                                                            size={32}
                                                                            radius="md"
                                                                            aria-label={`Remove ${course.courseCode} from draft`}
                                                                            loading={
                                                                                removingCourseId ===
                                                                                course.course
                                                                            }
                                                                            disabled={
                                                                                addingCourseId !==
                                                                                    null ||
                                                                                removingCourseId !==
                                                                                    null ||
                                                                                draftAction !==
                                                                                    null ||
                                                                                bachelorSaving
                                                                            }
                                                                            onClick={() => {
                                                                                void handleRemoveAdditionalCourse(
                                                                                    course.course,
                                                                                );
                                                                            }}
                                                                        >
                                                                            <IconX size={16} />
                                                                        </ActionIcon>
                                                                    </span>
                                                                </Tooltip>
                                                            )}
                                                    </Box>
                                                </Box>
                                            ))}
                                        </Box>
                                    )}

                                    <Divider />

                                    {!isReadOnly && (
                                        <>
                                            <Group
                                                gap={8}
                                                align="flex-start"
                                                wrap="nowrap"
                                            >
                                                {additionalLoading ? (
                                                    <Loader size={16} color="brand" />
                                                ) : mandatoryOutstanding ||
                                                  additionalError ||
                                                  !additionalOptions ? (
                                                    <IconAlertTriangle
                                                        size={18}
                                                        color="var(--mantine-color-orange-7)"
                                                        style={{
                                                            flexShrink: 0,
                                                            marginTop: 2,
                                                        }}
                                                    />
                                                ) : (
                                                    <IconCircleCheck
                                                        size={18}
                                                        color="var(--mantine-color-green-7)"
                                                        style={{
                                                            flexShrink: 0,
                                                            marginTop: 2,
                                                        }}
                                                    />
                                                )}

                                                <Text size="sm" c="dimmed">
                                                    {additionalLoading
                                                        ? "Checking mandatory courses…"
                                                        : additionalError ||
                                                            !additionalOptions
                                                          ? "Mandatory-course checks are unavailable."
                                                          : mandatoryOutstanding
                                                            ? "Address the remaining mandatory courses before continuing."
                                                            : "All mandatory courses are included or have an approved removal."}
                                                </Text>
                                            </Group>

                                            <Divider />
                                        </>
                                    )}

                                    <Text size="xs" c="dimmed">
                                        {formatSavedTime(data.schedule.updatedAt)}
                                    </Text>

                                    {!isReadOnly && (
                                        <Stack gap={12}>
                                            <Box className="schedule-draft-actions">
                                                <Tooltip
                                                    label="Address mandatory courses and stay within the credit allowance first."
                                                    disabled={
                                                        !mandatoryOutstanding &&
                                                        !exceedsBase &&
                                                        baseAllowedHours !== null
                                                    }
                                                    withArrow
                                                >
                                                    <span
                                                        style={{
                                                            display: "flex",
                                                            minWidth: 0,
                                                        }}
                                                    >
                                                        <Button
                                                            fullWidth
                                                            color="brand"
                                                            radius="md"
                                                            size="md"
                                                            rightSection={
                                                                <IconArrowRight size={18} />
                                                            }
                                                            loading={
                                                                draftAction === "continue"
                                                            }
                                                            disabled={
                                                                selectedCourses.length === 0 ||
                                                                mandatoryOutstanding ||
                                                                additionalLoading ||
                                                                Boolean(additionalError) ||
                                                                !additionalOptions ||
                                                                bachelorLoading ||
                                                                Boolean(bachelorError) ||
                                                                baseAllowedHours === null ||
                                                                exceedsBase ||
                                                                addingCourseId !== null ||
                                                                removingCourseId !== null ||
                                                                bachelorSaving ||
                                                                draftAction !== null
                                                            }
                                                            onClick={() => {
                                                                void handleContinueToSlots();
                                                            }}
                                                        >
                                                            Continue to slots
                                                        </Button>
                                                    </span>
                                                </Tooltip>
                                            </Box>

                                            {draftError && (
                                                <Alert
                                                    color="red"
                                                    title="Unable to continue"
                                                >
                                                    {draftError}
                                                </Alert>
                                            )}

                                            <Text
                                                size="xs"
                                                c="dimmed"
                                                ta="center"
                                            >
                                                Course changes are saved automatically.
                                                Continue to choose slots; you can return
                                                to edit courses.
                                            </Text>
                                        </Stack>
                                    )}
                                </Stack>
                            </Paper>
                        </Grid.Col>
                    </Grid>
                </>
            ) : null}
        </Stack>
    );
}
