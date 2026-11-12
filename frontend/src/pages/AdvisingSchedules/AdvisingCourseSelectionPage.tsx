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
    useMantineTheme,
} from "@mantine/core";
import {
    IconArrowLeft,
    IconChevronRight,
    IconSearch,
    IconLock,
    IconX,
    IconDeviceFloppy,
    IconArrowRight,
    IconCircleCheck,
    IconAlertTriangle,
} from "@tabler/icons-react";

import { AppHeader } from "../../components/AppHeader.tsx";
import { getStudentById, type StudentDetails } from "../../api/students.ts";
import { getActiveTerm, getTerm, type Term } from "../../api/terms.ts";
import {
    getAdvisingScheduleDetails,
    type AdvisingSchedule,
    type CreditSummary,
    addMandatoryCourse,
    getEligibleAdditionalCourses,
    addAdditionalCourse,
    type EligibleAdditionalCoursesResponse,
    removeAdditionalCourse,
} from "../../api/advisingSchedules.ts";
import { MandatoryCoursesCard } from "../../components/MandatoryCoursesCard.tsx";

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

interface AdvisingCourseSelectionPageProps {
    // Supply the actual slot-selection path from the router when it is available.
    slotsPath?: string;
}

export function AdvisingCourseSelectionPage({ slotsPath }: AdvisingCourseSelectionPageProps = {}) {
    const theme = useMantineTheme();
    const navigate = useNavigate();
    const [draftAction, setDraftAction] = useState<"save" | "continue" | null>(null);
    const [draftMessage, setDraftMessage] = useState<string | null>(null);
    const [draftError, setDraftError] = useState<string | null>(null);
    const { studentId } = useParams<{ studentId: string }>();
    const [searchParams] = useSearchParams();
    const termId = searchParams.get("termId");
    const resolvedSlotsPath =
        slotsPath ??
        (studentId
            ? `/advising-students/${encodeURIComponent(studentId)}/advising-schedule/slots`
            : undefined);

    const [activeTab, setActiveTab] = useState<string | null>("mandatory");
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

    const loadedStudentId = data?.student.studentId;
    const loadedTermId = data?.term._id;
    const scheduleUpdatedAt = data?.schedule.updatedAt;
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

                const details = await getAdvisingScheduleDetails(studentId, term._id);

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
                        creditSummary: details.creditSummary,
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

    useEffect(() => {
        let cancelled = false;
        setAdditionalError(null);

        if (!loadedStudentId || !loadedTermId) {
            setAdditionalOptions(null);
            setAdditionalLoading(false);
            return;
        }
        const targetStudent = loadedStudentId;
        const targetTerm = loadedTermId;
        setAdditionalLoading(true);
        async function loadOptions() {
            try {
                const options = await getEligibleAdditionalCourses(targetStudent, targetTerm);
                if (!cancelled) setAdditionalOptions(options);
            } catch (err) {
                if (!cancelled)
                    setAdditionalError(
                        err instanceof Error ? err.message : "Unable to load additional courses.",
                    );
            } finally {
                if (!cancelled) setAdditionalLoading(false);
            }
        }
        void loadOptions();
        return () => {
            cancelled = true;
        };
    }, [loadedStudentId, loadedTermId, scheduleUpdatedAt, additionalAttempt]);

    const mandatoryOutstanding = (additionalOptions?.unselectedMandatoryCourseIds.length ?? 0) > 0;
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
          ]
        : [];

    const isReadOnly = data !== null && (data.schedule.status !== "draft" || !data.term.isActive);
    const selectedHours = data?.creditSummary.selectedHours ?? 0;
    const baseAllowedHours = data?.creditSummary.baseAllowedHours ?? null;

    const creditProgress =
        baseAllowedHours !== null && baseAllowedHours > 0
            ? Math.min(100, (selectedHours / baseAllowedHours) * 100)
            : 0;

    const exceedsBase = baseAllowedHours !== null && selectedHours > baseAllowedHours;

    async function handleAddCourse(courseId: string, category: "mandatory" | "additional") {
        if (!data || isReadOnly || addingCourseId || removingCourseId || draftAction) return;

        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;

        setAddingCourseId(courseId);
        setAddError(null);
        setDraftMessage(null);
        setDraftError(null);

        try {
            const addCourse = category === "mandatory" ? addMandatoryCourse : addAdditionalCourse;
            const updatedSchedule = await addCourse(targetStudentId, targetTermId, courseId);

            const updatedSelectedHours = [
                ...updatedSchedule.mandatoryCourses,
                ...updatedSchedule.additionalCourses,
            ].reduce((total, course) => total + course.creditHours, 0);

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
            setAddError(err instanceof Error ? err.message : "Unable to add the course.");
        } finally {
            setAddingCourseId(null);
        }
    }
    async function handleRemoveAdditionalCourse(courseId: string) {
        if (!data || isReadOnly || addingCourseId || removingCourseId || draftAction) {
            return;
        }

        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;

        setRemovingCourseId(courseId);
        setAddError(null);
        setDraftMessage(null);
        setDraftError(null);

        try {
            const updatedSchedule = await removeAdditionalCourse(
                targetStudentId,
                targetTermId,
                courseId,
            );

            const updatedSelectedHours = [
                ...updatedSchedule.mandatoryCourses,
                ...updatedSchedule.additionalCourses,
            ].reduce((total, course) => total + course.creditHours, 0);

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
            setAddError(err instanceof Error ? err.message : "Unable to remove the course.");
        } finally {
            setRemovingCourseId(null);
        }
    }
    async function handleDraftAction(action: "save" | "continue") {
        if (!data || isReadOnly || addingCourseId || removingCourseId || draftAction) return;
        if (action === "continue" && !resolvedSlotsPath) return;

        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;
        setDraftAction(action);
        setDraftError(null);
        setDraftMessage(null);

        try {
            // Add and Remove persist immediately. Verify the saved draft rather
            // than inventing a second save endpoint or writing browser storage.
            const details = await getAdvisingScheduleDetails(targetStudentId, targetTermId);
            if (!details) throw new Error("The saved draft could not be found.");
            if (details.schedule.status !== "draft") {
                throw new Error("This schedule is no longer a draft. Refresh the page.");
            }

            setData((current) =>
                current &&
                current.student.studentId === targetStudentId &&
                current.term._id === targetTermId
                    ? { ...current, ...details }
                    : current,
            );

            if (action === "save") {
                setDraftMessage(
                    "All course changes are saved. You can return to this draft later.",
                );
                return;
            }

            const options = await getEligibleAdditionalCourses(targetStudentId, targetTermId);
            setAdditionalOptions(options);
            if (options.unselectedMandatoryCourseIds.length > 0) {
                throw new Error("Address all mandatory courses before continuing to slots.");
            }
            if (
                details.schedule.mandatoryCourses.length +
                    details.schedule.additionalCourses.length ===
                0
            ) {
                throw new Error("Select at least one course before continuing to slots.");
            }
            if (details.creditAllowanceError || details.creditSummary.baseAllowedHours === null) {
                throw new Error("A valid credit allowance is required before continuing.");
            }
            if (details.creditSummary.selectedHours > details.creditSummary.baseAllowedHours) {
                throw new Error("The selected courses exceed the current base credit allowance.");
            }

            const [path, query = ""] = resolvedSlotsPath!.split("?");
            const params = new URLSearchParams(query);
            params.set("termId", targetTermId);
            navigate(`${path}?${params.toString()}`);
        } catch (err) {
            setDraftError(err instanceof Error ? err.message : "Unable to verify the saved draft.");
        } finally {
            setDraftAction(null);
        }
    }

    return (
        <Stack gap={24}>
            {/* Keep back navigation close to the page heading. */}
            <Stack gap={8}>
                <Button
                    component={Link}
                    to={`/advising-students/${encodeURIComponent(studentId ?? "")}`}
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
                        title="Create advising schedule."
                        subtitle="Select the courses for this student’s schedule"
                    />

                    {data ? (
                        <Group justify="space-between" align="center" gap="md" mt={14} py={8}>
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
                                                    {" "}
                                                    ·{" "}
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
                    {/* Stage indicator */}
                    <Group
                        gap="sm"
                        pb="md"
                        style={{
                            borderBottom: "1px solid var(--mantine-color-gray-3)",
                        }}
                    >
                        <Badge color="brand" variant="light" size="lg" radius="sm" tt="none">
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
                        /* Cap only the lists, leaving controls outside their scroll areas.
                           The mandatory table lives in MandatoryCoursesCard, so scope
                           its table wrapper here without changing that component. */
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
                    <Grid align="flex-start" className="advising-course-selection">
                        {/* Available courses */}
                        <Grid.Col span={{ base: 12, lg: 7 }}>
                            <Paper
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
                                                : "Failed and unattended courses must be addressed first."}
                                        </Text>
                                    </Box>

                                    {isReadOnly ? (
                                        <Text size="sm" c="dimmed">
                                            View the saved courses in Selected Courses. Course
                                            selection is unavailable for this schedule.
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
                                                    list: { borderColor: "#e3e7ef", gap: 24 },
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
                                                                draftAction !== null
                                                            }
                                                            onAdd={(courseId) => {
                                                                void handleAddCourse(
                                                                    courseId,
                                                                    "mandatory",
                                                                );
                                                            }}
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
                                                                        color: "var(--mantine-color-brand-5)",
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
                                                                        Include each mandatory
                                                                        course in the draft, or
                                                                        obtain an approved removal,
                                                                        to unlock additional
                                                                        courses.
                                                                    </Text>
                                                                    <Button
                                                                        variant="subtle"
                                                                        color="brand"
                                                                        size="compact-sm"
                                                                        rightSection={
                                                                            <IconArrowRight
                                                                                size={16}
                                                                            />
                                                                        }
                                                                        onClick={() =>
                                                                            setActiveTab(
                                                                                "mandatory",
                                                                            )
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
                                                                            event.currentTarget
                                                                                .value,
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
                                                                    style={{ overflowX: "auto" }}
                                                                >
                                                                    <Table
                                                                        miw={440}
                                                                        verticalSpacing="lg"
                                                                        horizontalSpacing="md"
                                                                        styles={{
                                                                            th: {
                                                                                color: "#8894a8",
                                                                                fontSize: 11,
                                                                                textTransform:
                                                                                    "uppercase",
                                                                                letterSpacing: 1,
                                                                                background:
                                                                                    "#f7f9fc",
                                                                                paddingTop: 10,
                                                                                paddingBottom: 10,
                                                                            },
                                                                            td: {
                                                                                borderColor:
                                                                                    "#edf0f5",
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
                                                                                    const reason =
                                                                                        course.isAdded
                                                                                            ? null
                                                                                            : mandatoryOutstanding
                                                                                              ? "Address mandatory courses first."
                                                                                              : baseAllowedHours ===
                                                                                                  null
                                                                                                ? "Credit allowance is unavailable."
                                                                                                : selectedHours +
                                                                                                        course.creditHours >
                                                                                                    baseAllowedHours
                                                                                                  ? "This course exceeds the remaining base allowance."
                                                                                                  : null;
                                                                                    return (
                                                                                        <Table.Tr
                                                                                            key={
                                                                                                course._id
                                                                                            }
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
                                                                                                    fw={
                                                                                                        700
                                                                                                    }
                                                                                                >
                                                                                                    {
                                                                                                        course.courseCode
                                                                                                    }
                                                                                                </Text>
                                                                                                <Text
                                                                                                    size="sm"
                                                                                                    c="dimmed"
                                                                                                    mt={
                                                                                                        4
                                                                                                    }
                                                                                                >
                                                                                                    {
                                                                                                        course.courseName
                                                                                                    }
                                                                                                </Text>
                                                                                                {course.recommendedSemester !==
                                                                                                    null && (
                                                                                                    <Text
                                                                                                        size="xs"
                                                                                                        c="dimmed"
                                                                                                        mt={
                                                                                                            5
                                                                                                        }
                                                                                                    >
                                                                                                        Semester{" "}
                                                                                                        {
                                                                                                            course.recommendedSemester
                                                                                                        }
                                                                                                    </Text>
                                                                                                )}
                                                                                            </Table.Td>
                                                                                            <Table.Td ta="right">
                                                                                                <Text
                                                                                                    fw={
                                                                                                        600
                                                                                                    }
                                                                                                >
                                                                                                    {
                                                                                                        course.creditHours
                                                                                                    }
                                                                                                </Text>
                                                                                            </Table.Td>
                                                                                            <Table.Td ta="right">
                                                                                                <Tooltip
                                                                                                    label={
                                                                                                        reason ??
                                                                                                        ""
                                                                                                    }
                                                                                                    disabled={
                                                                                                        !reason
                                                                                                    }
                                                                                                    withArrow
                                                                                                >
                                                                                                    <span
                                                                                                        style={{
                                                                                                            display:
                                                                                                                "inline-block",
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
                                                                                                                reason !==
                                                                                                                    null ||
                                                                                                                addingCourseId !==
                                                                                                                    null ||
                                                                                                                removingCourseId !==
                                                                                                                    null ||
                                                                                                                draftAction !==
                                                                                                                    null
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
                                                                                                                void handleAddCourse(
                                                                                                                    course._id,
                                                                                                                    "additional",
                                                                                                                );
                                                                                                            }}
                                                                                                        >
                                                                                                            {course.isAdded
                                                                                                                ? "✓ Added"
                                                                                                                : "Add"}
                                                                                                        </Button>
                                                                                                    </span>
                                                                                                </Tooltip>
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
                                                                        <Text size="sm" c="dimmed">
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
                        </Grid.Col>

                        {/* Selected courses */}
                        <Grid.Col span={{ base: 12, lg: 5 }}>
                            <Paper
                                radius={24}
                                p={24}
                                withBorder
                                style={{
                                    borderColor: "var(--mantine-color-gray-2)",
                                }}
                            >
                                <Stack gap={12}>
                                    <Group justify="space-between" align="center" gap="sm">
                                        <Title order={4}>Draft courses</Title>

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
                                        {selectedCourses.length === 1 ? "course" : "courses"}{" "}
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
                                                <Group gap={4}>
                                                    <Text
                                                        size="xs"
                                                        fw={600}
                                                        c="dimmed"
                                                        tt="uppercase"
                                                        style={{ letterSpacing: "0.6px" }}
                                                    >
                                                        Credit allowance
                                                    </Text>
                                                </Group>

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
                                                            style={{ letterSpacing: "-0.8px" }}
                                                        >
                                                            {selectedHours}
                                                        </Text>
                                                        <Text fz={22} fw={500} c="dimmed" lh={1}>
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
                                                            c={exceedsBase ? "orange.8" : "brand.8"}
                                                        >
                                                            {exceedsBase
                                                                ? `${selectedHours - baseAllowedHours} hrs over base`
                                                                : selectedHours === baseAllowedHours
                                                                  ? "Base allowance reached"
                                                                  : `${baseAllowedHours - selectedHours} hrs remaining`}
                                                        </Text>
                                                    )}
                                                </Group>

                                                {baseAllowedHours !== null && (
                                                    <Box
                                                        role="progressbar"
                                                        aria-label="Selected credits against base allowance"
                                                        aria-valuemin={0}
                                                        aria-valuemax={baseAllowedHours}
                                                        aria-valuenow={Math.min(
                                                            selectedHours,
                                                            baseAllowedHours,
                                                        )}
                                                        aria-valuetext={`${selectedHours} selected out of ${baseAllowedHours} base allowed credit hours`}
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
                                                                transition: "width 180ms ease",
                                                            }}
                                                        />
                                                    </Box>
                                                )}
                                            </Stack>
                                        </Box>

                                        {data.creditSummary.isOnProbation === true && (
                                            <Text size="xs" c="orange.8">
                                                Probation · Allowance reduced by 25% and rounded up.
                                                No increases permitted.
                                            </Text>
                                        )}

                                        {data.creditAllowanceError && (
                                            <Alert color="orange" title="Allowance unavailable">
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
                                                        gridTemplateColumns: "minmax(0, 1fr) auto",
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
                                                            <Text size="sm" fw={700} lh={1.35}>
                                                                {course.courseCode}
                                                            </Text>
                                                            <Text size="xs" c="dimmed" lh={1.35}>
                                                                {course.category}
                                                            </Text>
                                                        </Group>
                                                        <Text
                                                            size="sm"
                                                            c="dimmed"
                                                            mt={3}
                                                            lh={1.4}
                                                            style={{ overflowWrap: "anywhere" }}
                                                        >
                                                            {course.courseName}
                                                        </Text>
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
                                                            style={{ whiteSpace: "nowrap" }}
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
                                                                                draftAction !== null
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
                                            <Group gap={8} align="flex-start" wrap="nowrap">
                                                {additionalLoading ? (
                                                    <Loader size={16} color="brand" />
                                                ) : mandatoryOutstanding ||
                                                  additionalError ||
                                                  !additionalOptions ? (
                                                    <IconAlertTriangle
                                                        size={18}
                                                        color="var(--mantine-color-orange-7)"
                                                        style={{ flexShrink: 0, marginTop: 2 }}
                                                    />
                                                ) : (
                                                    <IconCircleCheck
                                                        size={18}
                                                        color="var(--mantine-color-green-7)"
                                                        style={{ flexShrink: 0, marginTop: 2 }}
                                                    />
                                                )}
                                                <Text size="sm" c="dimmed">
                                                    {additionalLoading
                                                        ? "Checking mandatory courses…"
                                                        : additionalError || !additionalOptions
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
                                            <Box
                                                style={{
                                                    display: "grid",
                                                    gridTemplateColumns:
                                                        "minmax(0, 1fr) minmax(0, 1.5fr)",
                                                    gap: 10,
                                                }}
                                            >
                                                <Button
                                                    variant="default"
                                                    radius="md"
                                                    size="md"
                                                    leftSection={<IconDeviceFloppy size={18} />}
                                                    loading={draftAction === "save"}
                                                    disabled={
                                                        addingCourseId !== null ||
                                                        removingCourseId !== null ||
                                                        draftAction !== null
                                                    }
                                                    onClick={() => {
                                                        void handleDraftAction("save");
                                                    }}
                                                >
                                                    Save draft
                                                </Button>
                                                <Tooltip
                                                    label={
                                                        !resolvedSlotsPath
                                                            ? "Slot selection is not connected yet."
                                                            : "Address mandatory courses and stay within the credit allowance first."
                                                    }
                                                    disabled={
                                                        Boolean(resolvedSlotsPath) &&
                                                        !mandatoryOutstanding &&
                                                        !exceedsBase &&
                                                        baseAllowedHours !== null
                                                    }
                                                    withArrow
                                                >
                                                    <span style={{ display: "flex", minWidth: 0 }}>
                                                        <Button
                                                            fullWidth
                                                            color="brand"
                                                            radius="md"
                                                            size="md"
                                                            rightSection={
                                                                <IconArrowRight size={18} />
                                                            }
                                                            loading={draftAction === "continue"}
                                                            disabled={
                                                                !resolvedSlotsPath ||
                                                                selectedCourses.length === 0 ||
                                                                mandatoryOutstanding ||
                                                                additionalLoading ||
                                                                Boolean(additionalError) ||
                                                                !additionalOptions ||
                                                                baseAllowedHours === null ||
                                                                exceedsBase ||
                                                                addingCourseId !== null ||
                                                                removingCourseId !== null ||
                                                                draftAction !== null
                                                            }
                                                            onClick={() => {
                                                                void handleDraftAction("continue");
                                                            }}
                                                        >
                                                            Continue to slots
                                                        </Button>
                                                    </span>
                                                </Tooltip>
                                            </Box>

                                            {draftMessage && (
                                                <Text size="sm" c="green.8" role="status">
                                                    {draftMessage}
                                                </Text>
                                            )}
                                            {draftError && (
                                                <Alert color="red" title="Unable to continue">
                                                    {draftError}
                                                </Alert>
                                            )}
                                            <Text size="xs" c="dimmed" ta="center">
                                                {resolvedSlotsPath
                                                    ? "Course changes are saved automatically. Continue to choose slots; you can return to edit courses."
                                                    : "Course changes are saved automatically."}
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
