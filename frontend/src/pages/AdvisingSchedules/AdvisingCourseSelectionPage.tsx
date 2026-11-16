import { useLocation, useParams, useSearchParams, useNavigate } from "react-router";
import { useEffect, useRef, useState } from "react";
import { useBlocker } from "react-router";

import {
    Alert,
    ActionIcon,
    Badge,
    Box,
    Button,
    Divider,
    Grid,
    Group,
    Modal,
    Stack,
    Text,
    Tooltip,
    Tabs,
    Table,
    TextInput,
    Flex,
} from "@mantine/core";
import {
    IconSearch,
    IconLock,
    IconX,
    IconCheck,
    IconDeviceFloppy,
    IconArrowRight,
    IconAlertTriangle,
} from "@tabler/icons-react";

import { getStudentById, type StudentDetails } from "../../api/students.ts";
import { getActiveTerm, getTerm, type Term } from "../../api/terms.ts";
import {
    getAdvisingScheduleDetails,
    type AdvisingSchedule,
    type CreditSummary,
    getEligibleAdditionalCourses,
    type EligibleAdditionalCoursesResponse,
    saveDraftCourses,
} from "../../api/advisingSchedules.ts";
import { getMandatoryCourseCandidates, type MandatoryCourseCandidate } from "../../api/advisors.ts";
import { MandatoryCoursesCard } from "../../components/MandatoryCoursesCard.tsx";
import { AdvisingScheduleWorkflowHeader } from "../../components/AdvisingScheduleWorkflowHeader.tsx";
import {
    EmptyState,
    ErrorState,
    LoadingState,
    PageBack,
    PageStack,
    Panel,
    RecordRow,
    SectionLabel,
} from "../../components/ui/index.tsx";

import { useAuth } from "../../context/AuthContext.tsx";
interface PageData {
    student: StudentDetails;
    term: Term;
    schedule: AdvisingSchedule;
    creditSummary: CreditSummary;
    creditAllowanceError: string | null;
}

interface SelectedCourse {
    course: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    category: "Mandatory" | "Additional";
}

interface AdditionalCourseRow {
    _id: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    recommendedSemester: number | null;
    isAdded: boolean;
}

function getSavedCourses(schedule: AdvisingSchedule): SelectedCourse[] {
    return [
        ...schedule.mandatoryCourses.map((course) => ({
            ...course,
            category: "Mandatory" as const,
        })),
        ...schedule.additionalCourses.map((course) => ({
            ...course,
            category: "Additional" as const,
        })),
    ];
}

const statusLabels = {
    draft: "Draft",
    ready_for_review: "Ready for Student Review",
    processed: "Processed",
};

interface AdvisingCourseSelectionPageProps {
    // Supply the actual slot-selection path from the router when it is available.
    slotsPath?: string;
}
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

// Keep short lists natural and scroll after the first four rendered rows.
function useFourCourseRows(rowSelector: string) {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const container = ref.current;
        if (!container) return;

        const resizeObserver = new ResizeObserver(measure);
        function measure() {
            if (!container) return;
            const rows = Array.from(container.querySelectorAll<HTMLElement>(rowSelector));
            const header = container.querySelector("thead");
            const height =
                rows
                    .slice(0, 4)
                    .reduce((total, row) => total + row.getBoundingClientRect().height, 0) +
                (header?.getBoundingClientRect().height ?? 0);

            if (height > 0) {
                container.style.setProperty("--course-list-height", `${Math.ceil(height) + 3}px`);
            }
        }

        function observeRows() {
            if (!container) return;
            resizeObserver.disconnect();
            resizeObserver.observe(container);
            container.querySelectorAll<HTMLElement>(rowSelector).forEach((row, index) => {
                if (index < 4) resizeObserver.observe(row);
            });
            const header = container.querySelector("thead");
            if (header) resizeObserver.observe(header);
            measure();
        }

        const mutationObserver = new MutationObserver(observeRows);
        mutationObserver.observe(container, {
            childList: true,
            subtree: true,
            characterData: true,
        });
        observeRows();
        return () => {
            resizeObserver.disconnect();
            mutationObserver.disconnect();
        };
    });

    return ref;
}

interface AdvisingCourseSelectionPageProps {
    // Supply the actual slot-selection path from the router when it is available.
    slotsPath?: string;
}

export function AdvisingCourseSelectionPage({ slotsPath }: AdvisingCourseSelectionPageProps = {}) {
    const availableListRef = useFourCourseRows("tbody > tr");
    const mandatoryListRef = useFourCourseRows("tbody > tr");
    const selectedListRef = useFourCourseRows(".selected-course-row");
    const navigate = useNavigate();
    const location = useLocation();
    const { user } = useAuth();
    const [savingDraft, setSavingDraft] = useState(false);
    const saveInFlight = useRef(false);
    const [draftCourses, setDraftCourses] = useState<SelectedCourse[] | null>(null);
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
    const [courseOptions, setCourseOptions] = useState<{
        additional: EligibleAdditionalCoursesResponse;
        mandatory: MandatoryCourseCandidate[];
    } | null>(null);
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
            setDraftCourses(null);
            setDraftError(null);
            setDraftMessage(null);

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
                    setData({ student, term, ...details });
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

        async function loadOptions() {
            await Promise.resolve();
            if (cancelled) return;

            setCourseOptions(null);
            setAdditionalError(null);

            if (!loadedStudentId || !loadedTermId) {
                setAdditionalLoading(false);
                return;
            }

            const student = loadedStudentId;
            const term = loadedTermId;
            setAdditionalLoading(true);

            try {
                const [additional, mandatory] = await Promise.all([
                    getEligibleAdditionalCourses(student, term),
                    getMandatoryCourseCandidates(student),
                ]);
                if (!cancelled) setCourseOptions({ additional, mandatory });
            } catch (err) {
                if (!cancelled) {
                    setAdditionalError(
                        err instanceof Error ? err.message : "Unable to load course options.",
                    );
                }
            } finally {
                if (!cancelled) setAdditionalLoading(false);
            }
        }

        void loadOptions();
        return () => {
            cancelled = true;
        };
    }, [loadedStudentId, loadedTermId, scheduleUpdatedAt, additionalAttempt]);

    const savedCourses = data ? getSavedCourses(data.schedule) : [];
    const selectedCourses = draftCourses ?? savedCourses;
    const hasUnsavedChanges =
        selectedCourses.length !== savedCourses.length ||
        selectedCourses.some(
            (course) =>
                !savedCourses.some(
                    (saved) => saved.course === course.course && saved.category === course.category,
                ),
        );

    const blocker = useBlocker(hasUnsavedChanges);
    useEffect(() => {
        if (!hasUnsavedChanges) return;

        function confirmUnload(event: BeforeUnloadEvent) {
            event.preventDefault();
            event.returnValue = true;
        }

        window.addEventListener("beforeunload", confirmUnload);
        return () => window.removeEventListener("beforeunload", confirmUnload);
    }, [hasUnsavedChanges]);

    const isReadOnly = data !== null && (data.schedule.status !== "draft" || !data.term.isActive);
    const selectedHours = selectedCourses.reduce((total, course) => total + course.creditHours, 0);
    const baseAllowedHours = data?.creditSummary.baseAllowedHours ?? null;
    const exceedsBase = baseAllowedHours !== null && selectedHours > baseAllowedHours;

    const selectedMandatoryIds = new Set(
        selectedCourses
            .filter((course) => course.category === "Mandatory")
            .map((course) => course.course),
    );
    const requiredMandatoryIds = new Set([
        ...(data?.schedule.mandatoryCourses.map((course) => course.course) ?? []),
        ...(courseOptions?.additional.unselectedMandatoryCourseIds ?? []),
        ...(courseOptions?.mandatory.map((course) => course.courseId) ?? []),
    ]);
    const missingMandatoryCount = [...requiredMandatoryIds].filter(
        (courseId) => !selectedMandatoryIds.has(courseId),
    ).length;
    const mandatoryOutstanding = missingMandatoryCount > 0;

    const selectedAdditionalCourses = selectedCourses.filter(
        (course) => course.category === "Additional",
    );
    const savedAdditionalCourses = savedCourses.filter(
        (course) => course.category === "Additional",
    );
    const additionalCourseRows = new Map<string, AdditionalCourseRow>(
        (courseOptions?.additional.courses ?? []).map((course) => [
            course._id,
            {
                _id: course._id,
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
                recommendedSemester: course.recommendedSemester ?? null,
                isAdded: false,
            },
        ]),
    );

    for (const course of [...savedAdditionalCourses, ...selectedAdditionalCourses]) {
        if (!additionalCourseRows.has(course.course)) {
            additionalCourseRows.set(course.course, {
                _id: course.course,
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
                recommendedSemester: null,
                isAdded: false,
            });
        }
    }
    for (const course of selectedAdditionalCourses) {
        const row = additionalCourseRows.get(course.course);
        if (row) additionalCourseRows.set(course.course, { ...row, isAdded: true });
    }

    const query = additionalSearch.trim().toLowerCase();
    const filteredAdditionalCourses = [...additionalCourseRows.values()]
        .filter(
            (course) =>
                course.courseCode.toLowerCase().includes(query) ||
                course.courseName.toLowerCase().includes(query),
        )
        .sort((first, second) => first.courseCode.localeCompare(second.courseCode));

    function editCourses(courses: SelectedCourse[]) {
        setDraftCourses(courses);
        setDraftMessage(null);
        setDraftError(null);
    }

    function handleAddCourse(courseId: string, category: SelectedCourse["category"]) {
        if (!data || isReadOnly || savingDraft || !courseOptions || baseAllowedHours === null)
            return;
        if (selectedCourses.some((course) => course.course === courseId)) return;

        if (category === "Mandatory") {
            const candidate = courseOptions.mandatory.find(
                (course) => course.courseId === courseId,
            );
            if (!candidate) return;

            editCourses([
                ...selectedCourses,
                {
                    course: candidate.courseId,
                    courseCode: candidate.courseCode,
                    courseName: candidate.courseName,
                    creditHours: candidate.creditHours,
                    category,
                },
            ]);
            return;
        }

        const candidate = additionalCourseRows.get(courseId);
        if (
            mandatoryOutstanding ||
            !candidate ||
            selectedHours + candidate.creditHours > baseAllowedHours
        )
            return;

        editCourses([
            ...selectedCourses,
            {
                course: candidate._id,
                courseCode: candidate.courseCode,
                courseName: candidate.courseName,
                creditHours: candidate.creditHours,
                category,
            },
        ]);
    }

    function handleRemoveCourse(courseId: string) {
        if (!data || isReadOnly || savingDraft) return;
        editCourses(selectedCourses.filter((course) => course.course !== courseId));
    }

    async function handleSaveDraft(): Promise<boolean> {
        if (!data || isReadOnly || saveInFlight.current) return false;
        if (!hasUnsavedChanges) return true;

        saveInFlight.current = true;
        setSavingDraft(true);
        setDraftMessage(null);
        setDraftError(null);

        try {
            const details = await saveDraftCourses(data.student.studentId, data.term._id, {
                expectedUpdatedAt: data.schedule.updatedAt,
                mandatoryCourseIds: [...selectedMandatoryIds],
                additionalCourseIds: selectedAdditionalCourses.map((course) => course.course),
            });
            setData((current) => (current ? { ...current, ...details } : current));
            setDraftCourses(null);
            setDraftMessage("Draft saved. You can return to it later.");
            return true;
        } catch (err) {
            setDraftError(
                err instanceof Error
                    ? err.message
                    : "Unable to save the draft. Your changes are still here.",
            );
            return false;
        } finally {
            saveInFlight.current = false;
            setSavingDraft(false);
        }
    }

    const slotsDisabledReason = !resolvedSlotsPath
        ? "Slot selection is not connected yet."
        : selectedCourses.length === 0
          ? "Select at least one course to continue."
          : baseAllowedHours === null
            ? "A valid credit allowance is required to continue."
            : exceedsBase
              ? "Bring the selected courses within the credit allowance first."
              : null;

    function continueToSlots() {
        if (!data || !resolvedSlotsPath || slotsDisabledReason || savingDraft) return;

        const [path, query = ""] = resolvedSlotsPath.split("?");
        const params = new URLSearchParams(query);
        params.set("termId", data.term._id);
        navigate(`${path}?${params.toString()}`, { state: location.state });
    }

    return (
        <PageStack>
            <Modal
                opened={blocker.state === "blocked"}
                onClose={() => {
                    if (blocker.state === "blocked" && !saveInFlight.current) {
                        blocker.reset();
                    }
                }}
                title="Save your changes?"
                size={520}
                padding="lg"
                closeOnEscape={!savingDraft}
                closeOnClickOutside={!savingDraft}
                withCloseButton={!savingDraft}
            >
                <Stack gap="lg">
                    <Text size="sm" c="dimmed" lh={1.6}>
                        Your course selection has unsaved changes. Save your draft before leaving?
                    </Text>

                    {draftError && (
                        <Alert color="red" variant="light" title="Draft could not be saved">
                            {draftError}
                        </Alert>
                    )}

                    <Divider />

                    <Flex
                        direction={{ base: "column-reverse", xs: "row" }}
                        align={{ base: "stretch", xs: "center" }}
                        justify="space-between"
                        gap="sm"
                    >
                        <Button
                            variant="subtle"
                            color="red"
                            disabled={savingDraft}
                            onClick={() => {
                                if (blocker.state === "blocked") {
                                    blocker.proceed();
                                }
                            }}
                        >
                            Discard
                        </Button>

                        <Group gap="xs" wrap="nowrap">
                            <Button
                                variant="default"
                                disabled={savingDraft}
                                onClick={() => {
                                    if (blocker.state === "blocked") {
                                        blocker.reset();
                                    }
                                }}
                            >
                                Keep editing
                            </Button>

                            <Button
                                variant="filled"
                                color="brand"
                                loading={savingDraft}
                                onClick={async () => {
                                    if (saveInFlight.current) return;

                                    const saved = await handleSaveDraft();

                                    if (saved && blocker.state === "blocked") {
                                        blocker.proceed();
                                    }
                                }}
                            >
                                Save and leave
                            </Button>
                        </Group>
                    </Flex>
                </Stack>
            </Modal>

            {loading ? (
                <LoadingState label="Loading advising schedule…" />
            ) : error ? (
                <>
                    {studentId && (
                        <PageBack to={`/advising-students/${encodeURIComponent(studentId)}`} />
                    )}
                    <ErrorState
                        message={`Unable to load schedule. ${error}`}
                        onRetry={() => setAttempt((value) => value + 1)}
                    />
                </>
            ) : data ? (
                <>
                    <AdvisingScheduleWorkflowHeader
                        studentId={data.student.studentId}
                        studentName={data.student.fullName}
                        major={data.student.major}
                        semester={data.student.currentSemester}
                        termName={data.term.name}
                        step={1}
                        backTo={`/advising-students/${encodeURIComponent(studentId ?? "")}`}
                    />

                    {isReadOnly && (
                        <Alert color="brand" variant="light" title="Read-only schedule">
                            {data.schedule.status !== "draft"
                                ? "This schedule is no longer a draft and cannot be edited here."
                                : "This academic term is inactive. You can view the saved draft."}
                        </Alert>
                    )}

                    <style>{`
                        .advising-course-selection .available-course-scroll,
                        .advising-course-selection .mandatory-course-list div:has(> table),
                        .advising-course-selection .selected-course-scroll {
                            max-height: var(--course-list-height, 352px);
                            overflow-y: auto;
                            scrollbar-gutter: stable;
                            scrollbar-width: thin;
                            scrollbar-color: var(--app-border) transparent;
                        }
                        .advising-course-selection .available-course-scroll thead,
                        .advising-course-selection .mandatory-course-list thead {
                            position: sticky;
                            top: 0;
                            z-index: 1;
                            background: var(--ui-subtle);
                        }
                        .advising-course-selection .mandatory-course-list th,
                        .advising-course-selection .mandatory-course-list td {
                            padding: 12px 8px;
                        }
                        .advising-course-selection .mandatory-course-list td {
                            font-size: var(--mantine-font-size-sm);
                        }
                        .advising-course-selection .selected-course-row + .selected-course-row {
                            border-top: 1px solid var(--ui-line);
                        }
                        .draft-remove-action:hover:not(:disabled):not([data-disabled]) {
                            color: var(--mantine-color-red-7);
                            background: color-mix(in srgb, var(--mantine-color-red-6) 10%, transparent);
                        }
                        .draft-remove-action:focus-visible {
                            outline: 2px solid var(--accent-500);
                            outline-offset: 2px;
                        }
                    `}</style>
                    <Grid align="flex-start" gap={16} className="advising-course-selection">
                        {/* Available courses */}
                        <Grid.Col span={{ base: 12, lg: 7 }}>
                            <Panel title="Course selection">
                                {isReadOnly ? (
                                    <Text size="sm" c="dimmed">
                                        View the saved courses in Selected Courses. Course selection
                                        is unavailable for this schedule.
                                    </Text>
                                ) : (
                                    <Tabs
                                        value={activeTab}
                                        onChange={setActiveTab}
                                        color="brand"
                                        keepMounted={false}
                                        styles={{ panel: { paddingTop: 14 } }}
                                    >
                                        <Tabs.List>
                                            <Tabs.Tab value="mandatory">Mandatory</Tabs.Tab>
                                            <Tabs.Tab value="additional">
                                                Additional courses
                                            </Tabs.Tab>
                                        </Tabs.List>
                                        <Tabs.Panel value="mandatory">
                                            <Box
                                                ref={mandatoryListRef}
                                                className="mandatory-course-list"
                                                role="region"
                                                aria-label="Mandatory courses"
                                                tabIndex={0}
                                            >
                                                <MandatoryCoursesCard
                                                    layout="table"
                                                    canRequestRemoval={user?.role === "Advisor"}
                                                    key={data.student.studentId}
                                                    studentId={data.student.studentId}
                                                    selectedCourseIds={[...selectedMandatoryIds]}
                                                    addingCourseId={null}
                                                    selectionDisabled={
                                                        baseAllowedHours === null ||
                                                        !courseOptions ||
                                                        savingDraft
                                                    }
                                                    onAdd={(courseId) =>
                                                        handleAddCourse(courseId, "Mandatory")
                                                    }
                                                />
                                            </Box>
                                        </Tabs.Panel>
                                        <Tabs.Panel value="additional">
                                            <Stack gap="md">
                                                {additionalLoading && courseOptions === null ? (
                                                    <LoadingState label="Loading eligible courses…" />
                                                ) : additionalError ? (
                                                    <ErrorState
                                                        message={`Unable to load courses. ${additionalError}`}
                                                        onRetry={() =>
                                                            setAdditionalAttempt(
                                                                (value) => value + 1,
                                                            )
                                                        }
                                                    />
                                                ) : (
                                                    <>
                                                        {mandatoryOutstanding && (
                                                            <Alert
                                                                color="orange"
                                                                variant="light"
                                                                role="status"
                                                                icon={<IconLock size={16} />}
                                                                p="xs"
                                                            >
                                                                <Text
                                                                    component="span"
                                                                    inherit
                                                                    fw={650}
                                                                >
                                                                    Add all mandatory courses first
                                                                </Text>
                                                                {" to unlock additional courses."}
                                                            </Alert>
                                                        )}
                                                        <TextInput
                                                            aria-label="Search additional courses"
                                                            placeholder="Search course name or code"
                                                            leftSection={<IconSearch size={17} />}
                                                            value={additionalSearch}
                                                            onChange={(event) =>
                                                                setAdditionalSearch(
                                                                    event.currentTarget.value,
                                                                )
                                                            }
                                                        />
                                                        {filteredAdditionalCourses.length > 0 && (
                                                            <Box
                                                                ref={availableListRef}
                                                                className="available-course-scroll ui-table-frame"
                                                                role="region"
                                                                aria-label="Available additional courses"
                                                                tabIndex={0}
                                                            >
                                                                <Table
                                                                    miw={440}
                                                                    verticalSpacing={12}
                                                                    horizontalSpacing={8}
                                                                >
                                                                    <Table.Thead>
                                                                        <Table.Tr>
                                                                            <Table.Th>
                                                                                Course
                                                                            </Table.Th>
                                                                            <Table.Th
                                                                                ta="center"
                                                                                w={120}
                                                                            >
                                                                                Credit hrs
                                                                            </Table.Th>
                                                                            <Table.Th
                                                                                ta="center"
                                                                                w={120}
                                                                            >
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
                                                                                    >
                                                                                        <Table.Td>
                                                                                            <Text
                                                                                                size="sm"
                                                                                                fw={
                                                                                                    650
                                                                                                }
                                                                                                lh={
                                                                                                    1.35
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
                                                                                                    3
                                                                                                }
                                                                                                lh={
                                                                                                    1.5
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
                                                                                        <Table.Td ta="center">
                                                                                            <Text
                                                                                                size="sm"
                                                                                                fw={
                                                                                                    650
                                                                                                }
                                                                                            >
                                                                                                {
                                                                                                    course.creditHours
                                                                                                }
                                                                                            </Text>
                                                                                        </Table.Td>
                                                                                        <Table.Td ta="center">
                                                                                            {course.isAdded ? (
                                                                                                <Badge
                                                                                                    variant="light"
                                                                                                    color="green"
                                                                                                    size="lg"
                                                                                                    leftSection={
                                                                                                        <IconCheck
                                                                                                            size={
                                                                                                                12
                                                                                                            }
                                                                                                        />
                                                                                                    }
                                                                                                >
                                                                                                    Added
                                                                                                </Badge>
                                                                                            ) : (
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
                                                                                                            size="compact-sm"
                                                                                                            w={
                                                                                                                84
                                                                                                            }
                                                                                                            disabled={
                                                                                                                reason !==
                                                                                                                    null ||
                                                                                                                savingDraft
                                                                                                            }
                                                                                                            onClick={() =>
                                                                                                                handleAddCourse(
                                                                                                                    course._id,
                                                                                                                    "Additional",
                                                                                                                )
                                                                                                            }
                                                                                                        >
                                                                                                            Add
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
                                                        )}

                                                        {filteredAdditionalCourses.length === 0 && (
                                                            <EmptyState
                                                                icon={IconSearch}
                                                                title={
                                                                    additionalSearch.trim()
                                                                        ? "No matching courses"
                                                                        : "No eligible additional courses"
                                                                }
                                                                description={
                                                                    additionalSearch.trim()
                                                                        ? "Try another course name or code."
                                                                        : "No additional courses are available for this student and term."
                                                                }
                                                            />
                                                        )}
                                                    </>
                                                )}
                                            </Stack>
                                        </Tabs.Panel>
                                    </Tabs>
                                )}
                            </Panel>
                        </Grid.Col>

                        {/* Selected courses */}
                        <Grid.Col span={{ base: 12, lg: 5 }}>
                            <Panel
                                title="Selected courses"
                                description={
                                    selectedCourses.length > 0
                                        ? `${selectedCourses.length} selected`
                                        : undefined
                                }
                                actions={
                                    <Badge
                                        variant="light"
                                        color={
                                            data.schedule.status === "processed" ? "green" : "brand"
                                        }
                                    >
                                        {statusLabels[data.schedule.status]}
                                    </Badge>
                                }
                            >
                                <Stack gap={12}>
                                    <RecordRow>
                                        <SectionLabel>Credit allowance</SectionLabel>
                                        <Group justify="space-between" align="flex-end" gap={8}>
                                            <Group gap={4} align="baseline">
                                                <Text
                                                    fz={24}
                                                    fw={650}
                                                    lh={1}
                                                    style={{ fontVariantNumeric: "tabular-nums" }}
                                                >
                                                    {selectedHours}
                                                </Text>
                                                <Text size="sm" c="dimmed">
                                                    / {baseAllowedHours ?? "—"} credit hrs
                                                </Text>
                                            </Group>

                                            {baseAllowedHours !== null && (
                                                <Badge
                                                    variant="light"
                                                    color={exceedsBase ? "orange" : "brand"}
                                                    size="md"
                                                >
                                                    {exceedsBase
                                                        ? `${selectedHours - baseAllowedHours} hrs over base`
                                                        : `${baseAllowedHours - selectedHours} hrs remaining`}
                                                </Badge>
                                            )}
                                        </Group>
                                    </RecordRow>

                                    {data.creditSummary.isOnProbation === true && (
                                        <Group gap={8} wrap="nowrap" align="flex-start">
                                            <Badge
                                                variant="light"
                                                color="orange"
                                                style={{ flexShrink: 0 }}
                                            >
                                                Probation
                                            </Badge>
                                            <Text size="xs" c="dimmed">
                                                Allowance reduced by 25% and rounded up. No
                                                increases permitted.
                                            </Text>
                                        </Group>
                                    )}

                                    {data.creditAllowanceError && (
                                        <Alert
                                            color="orange"
                                            variant="light"
                                            title="Allowance unavailable"
                                        >
                                            {data.creditAllowanceError}
                                        </Alert>
                                    )}

                                    {selectedCourses.length === 0 ? (
                                        <EmptyState
                                            title="No courses selected"
                                            description="Add mandatory or additional courses to build this draft."
                                        />
                                    ) : (
                                        <Box
                                            ref={selectedListRef}
                                            className="selected-course-scroll"
                                            role="region"
                                            aria-label="Selected draft courses"
                                            tabIndex={0}
                                        >
                                            {selectedCourses.map((course) => (
                                                <Box
                                                    key={course.course}
                                                    className="selected-course-row"
                                                    style={{
                                                        display: "grid",
                                                        gridTemplateColumns: "minmax(0, 1fr) auto",
                                                        columnGap: 16,
                                                        alignItems: "start",
                                                        padding: "12px 0",
                                                    }}
                                                >
                                                    <Box style={{ minWidth: 0 }}>
                                                        <Group gap={8} align="center">
                                                            <Text size="sm" fw={650} lh={1.35}>
                                                                {course.courseCode}
                                                            </Text>
                                                            <Badge
                                                                size="sm"
                                                                variant="light"
                                                                color={
                                                                    course.category === "Mandatory"
                                                                        ? "brand"
                                                                        : "gray"
                                                                }
                                                            >
                                                                {course.category}
                                                            </Badge>
                                                        </Group>
                                                        <Text
                                                            size="sm"
                                                            c="dimmed"
                                                            mt={3}
                                                            lh={1.5}
                                                            style={{ overflowWrap: "break-word" }}
                                                        >
                                                            {course.courseName}
                                                        </Text>
                                                    </Box>

                                                    <Group gap={8} wrap="nowrap">
                                                        <Text
                                                            size="sm"
                                                            fw={650}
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
                                                        {!isReadOnly && (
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
                                                                        aria-label={`Remove ${course.courseCode} from draft`}
                                                                        disabled={savingDraft}
                                                                        onClick={() =>
                                                                            handleRemoveCourse(
                                                                                course.course,
                                                                            )
                                                                        }
                                                                    >
                                                                        <IconX size={16} />
                                                                    </ActionIcon>
                                                                </span>
                                                            </Tooltip>
                                                        )}
                                                    </Group>
                                                </Box>
                                            ))}
                                        </Box>
                                    )}

                                    {!isReadOnly && (
                                        <Box aria-live="polite">
                                            {additionalLoading ? (
                                                <Text size="xs" c="dimmed">
                                                    Checking mandatory courses…
                                                </Text>
                                            ) : additionalError || !courseOptions ? (
                                                <Group justify="space-between" gap="xs">
                                                    <Text size="xs" c="red">
                                                        Mandatory courses couldn’t be checked.
                                                    </Text>
                                                    <Button
                                                        variant="subtle"
                                                        color="red"
                                                        size="compact-xs"
                                                        onClick={() =>
                                                            setAdditionalAttempt(
                                                                (value) => value + 1,
                                                            )
                                                        }
                                                    >
                                                        Retry
                                                    </Button>
                                                </Group>
                                            ) : mandatoryOutstanding ? (
                                                <Alert
                                                    color="orange"
                                                    variant="light"
                                                    p="xs"
                                                    icon={<IconAlertTriangle size={15} />}
                                                >
                                                    <Text size="xs">
                                                        {missingMandatoryCount} mandatory{" "}
                                                        {missingMandatoryCount === 1
                                                            ? "course"
                                                            : "courses"}{" "}
                                                        remaining
                                                    </Text>
                                                </Alert>
                                            ) : null}
                                        </Box>
                                    )}

                                    <Text size="xs" c="dimmed" role="status">
                                        {hasUnsavedChanges
                                            ? "Unsaved changes"
                                            : formatSavedTime(data.schedule.updatedAt)}
                                    </Text>

                                    {!isReadOnly && (
                                        <Stack gap={8}>
                                            <Box
                                                style={{
                                                    display: "grid",
                                                    gridTemplateColumns:
                                                        "repeat(auto-fit, minmax(min(100%, 10rem), 1fr))",
                                                    gap: 10,
                                                }}
                                            >
                                                <Button
                                                    variant="default"
                                                    leftSection={<IconDeviceFloppy size={16} />}
                                                    loading={savingDraft}
                                                    disabled={!hasUnsavedChanges || savingDraft}
                                                    onClick={() => {
                                                        void handleSaveDraft();
                                                    }}
                                                >
                                                    Save draft
                                                </Button>
                                                <Tooltip
                                                    label={slotsDisabledReason ?? ""}
                                                    disabled={slotsDisabledReason === null}
                                                    withArrow
                                                >
                                                    <span style={{ display: "flex", minWidth: 0 }}>
                                                        <Button
                                                            fullWidth
                                                            variant="filled"
                                                            color="brand"
                                                            rightSection={
                                                                <IconArrowRight size={16} />
                                                            }
                                                            disabled={
                                                                slotsDisabledReason !== null ||
                                                                savingDraft
                                                            }
                                                            onClick={continueToSlots}
                                                        >
                                                            Continue to slots
                                                        </Button>
                                                    </span>
                                                </Tooltip>
                                            </Box>

                                            {draftMessage && (
                                                <Alert
                                                    color="green"
                                                    variant="light"
                                                    p="xs"
                                                    role="status"
                                                >
                                                    {draftMessage}
                                                </Alert>
                                            )}
                                            {draftError && (
                                                <Alert
                                                    color="red"
                                                    variant="light"
                                                    title="Draft could not be saved"
                                                >
                                                    {draftError}
                                                </Alert>
                                            )}
                                        </Stack>
                                    )}
                                </Stack>
                            </Panel>
                        </Grid.Col>
                    </Grid>
                </>
            ) : null}
        </PageStack>
    );
}
