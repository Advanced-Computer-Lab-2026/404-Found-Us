import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import {
    Badge,
    Box,
    Button,
    Group,
    Modal,
    Stack,
    Text,
    TextInput,
    UnstyledButton,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconArrowRight, IconRefresh, IconSearch } from "@tabler/icons-react";
import { AdvisingInteractiveCalendar } from "../../components/AdvisingInteractiveCalendar.tsx";
import { AdvisingScheduleWorkflowHeader } from "../../components/AdvisingScheduleWorkflowHeader.tsx";
import { AdvisingSlotSelectionGuide } from "../../components/AdvisingSlotSelectionGuide.tsx";
import { StudentPreferencesPanel } from "../../components/StudentPreferencesPanel.tsx";
import { advisingScheduleColor } from "../../components/advisingScheduleColors.ts";
import {
    assignAdvisingSlot,
    changeAdvisingSlot,
    getAdvisingCourseSlots,
    getAdvisingScheduleDetails,
    removeAdvisingSlot,
    type AdvisingCourseSlots,
    type AdvisingOfferingSlot,
    type AdvisingScheduleDetails,
} from "../../api/advisingSchedules.ts";
import { getActiveTerm, getTerm } from "../../api/terms.ts";
import { getStudentById, type StudentDetails } from "../../api/students.ts";
import {
    EmptyState,
    ErrorState,
    LoadingState,
    PageBack,
    PageStack,
    Panel,
    RecordRow,
} from "../../components/ui/index.tsx";

type Data = AdvisingScheduleDetails & { student: StudentDetails; termName: string };
const id = (value: unknown) => String(value ?? "");
const SESSION_TYPES = ["Lecture", "Tutorial", "Lab"] as const;

export function AdvisingSlotSelectionPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const narrow = useMediaQuery("(max-width: 75em)");
    const [data, setData] = useState<Data | null>(null);
    const [catalogue, setCatalogue] = useState<Record<string, AdvisingCourseSlots>>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [focused, setFocused] = useState<string | null>(null);
    const [changing, setChanging] = useState<string | null>(null);
    const [removeSlotOpen, setRemoveSlotOpen] = useState(false);
    const [preferencesOpen, setPreferencesOpen] = useState(false);
    const [refresh, setRefresh] = useState(0);
    const [query, setQuery] = useState("");
    const requestedTermId = params.get("termId");
    const termId = data?.schedule.termId ?? requestedTermId ?? "";
    const workflowBase = `/advising-students/${encodeURIComponent(studentId ?? "")}/advising-schedule`;
    const workflowQuery = termId ? `?termId=${encodeURIComponent(termId)}` : "";
    useEffect(() => {
        let cancelled = false;
        async function load() {
            if (!studentId) {
                setError("Student ID is missing.");
                setLoading(false);
                return;
            }
            setLoading(true);
            setError(null);
            try {
                const [student, term] = await Promise.all([
                    getStudentById(studentId),
                    requestedTermId ? getTerm(requestedTermId) : getActiveTerm(),
                ]);
                if (!term) throw new Error("No active academic term is configured.");
                const details = await getAdvisingScheduleDetails(studentId, term._id);
                if (!details)
                    throw new Error("No advising draft exists for this student and term.");
                const courses = [
                    ...details.schedule.mandatoryCourses,
                    ...details.schedule.additionalCourses,
                ];
                const entries = await Promise.all(
                    courses.map(
                        async (course) =>
                            [
                                id(course.course),
                                await getAdvisingCourseSlots(studentId, term._id, course.course),
                            ] as const,
                    ),
                );
                if (!cancelled) {
                    setData({ ...details, student, termName: term.name });
                    setCatalogue(Object.fromEntries(entries));
                }
            } catch (reason) {
                if (!cancelled)
                    setError(
                        reason instanceof Error
                            ? reason.message
                            : "Unable to load advising schedule.",
                    );
            } finally {
                if (!cancelled) setLoading(false);
            }
        }
        void load();
        return () => {
            cancelled = true;
        };
    }, [refresh, requestedTermId, studentId]);
    const courses = useMemo(
        () => (data ? [...data.schedule.mandatoryCourses, ...data.schedule.additionalCourses] : []),
        [data],
    );
    const selected = useMemo(
        () => courses.find((course) => id(course.course) === focused) ?? null,
        [courses, focused],
    );
    const requiredSessionsLabel = (courseId: string) => {
        const course = catalogue[courseId]?.course;
        if (!course) return "Session requirements unavailable";
        const counts = course.requiredSessionCounts;
        const requirements = SESSION_TYPES.map((type) => ({
            type,
            count: counts?.[type] ?? (course.requiredSessionTypes.includes(type) ? 1 : 0),
        })).filter((requirement) => requirement.count > 0);
        return requirements.length
            ? `${requirements
                  .map(
                      ({ type, count: required }) =>
                          `${required} ${type.toLowerCase()}${required === 1 ? "" : "s"}`,
                  )
                  .join(" · ")} needed`
            : "No sessions required";
    };
    const reload = () => setRefresh((value) => value + 1);
    function chooseCourse(courseId: string) {
        if (busy) return;
        setFocused((current) => (current === courseId ? null : courseId));
        setChanging(null);
        setMessage(null);
        setSuccess(null);
    }
    async function deselectSlot(slotId: string) {
        if (!data || busy) return;
        const entry = data.schedule.selectedSlots.find((item) => id(item.slotId) === slotId);
        if (!entry) return;
        setBusy(true);
        setMessage(null);
        setSuccess(null);
        try {
            const schedule = await removeAdvisingSlot(
                data.student.studentId,
                slotId,
                data.schedule.termId,
                entry.course,
            );
            setData((current) => (current ? { ...current, schedule } : current));
            setChanging(null);
            setSuccess("Session deselected successfully.");
            reload();
        } catch (reason) {
            setMessage(
                reason instanceof Error ? reason.message : "Could not deselect the session.",
            );
        } finally {
            setBusy(false);
        }
    }
    async function chooseSlot(slot: AdvisingOfferingSlot) {
        if (!data || !selected || busy) return;
        setBusy(true);
        setMessage(null);
        setSuccess(null);
        try {
            const source = catalogue[id(selected.course)];
            const payload = {
                termId: data.schedule.termId,
                courseId: selected.course,
                offeringId: source.offering._id,
                slotId: slot.id,
            };
            const schedule = changing
                ? await changeAdvisingSlot(data.student.studentId, changing, payload)
                : await assignAdvisingSlot(data.student.studentId, payload);
            setData((current) => (current ? { ...current, schedule } : current));
            setChanging(null);
            setSuccess(
                changing ? "Session changed successfully." : "Session assigned successfully.",
            );
            reload();
        } catch (reason) {
            setMessage(reason instanceof Error ? reason.message : "Could not save the session.");
        } finally {
            setBusy(false);
        }
    }
    async function removeSelected() {
        if (!data || !changing || busy) return;
        setBusy(true);
        setMessage(null);
        try {
            const courseId = data.schedule.selectedSlots.find(
                (item) => id(item.slotId) === changing,
            )?.course;
            if (!courseId) throw new Error("Course not found for this session.");
            const schedule = await removeAdvisingSlot(
                data.student.studentId,
                changing,
                data.schedule.termId,
                courseId,
            );
            setData((current) => (current ? { ...current, schedule } : current));
            setChanging(null);
            setRemoveSlotOpen(false);
            setSuccess("Session removed successfully.");
            reload();
        } catch (reason) {
            setMessage(reason instanceof Error ? reason.message : "Could not remove the session.");
        } finally {
            setBusy(false);
        }
    }
    const visibleCourses = courses.filter((course) =>
        `${course.courseCode} ${course.courseName}`.toLowerCase().includes(query.toLowerCase()),
    );
    return (
        <PageStack>
            {loading && !data ? (
                <LoadingState label="Loading schedule draft…" />
            ) : error && !data ? (
                <>
                    <PageBack to="/advising-students" label="Back" />
                    <Panel title="Could not open the schedule">
                        <Stack gap="md">
                            <ErrorState message={error} />
                            <Group>
                                <Button
                                    variant="filled"
                                    color="brand"
                                    leftSection={<IconRefresh size={16} />}
                                    onClick={reload}
                                >
                                    Try again
                                </Button>
                                <Button
                                    variant="default"
                                    onClick={() => navigate("/advising-students")}
                                >
                                    Back to students
                                </Button>
                            </Group>
                        </Stack>
                    </Panel>
                </>
            ) : (
                data && (
                    <>
                        <AdvisingScheduleWorkflowHeader
                            studentId={data.student.studentId}
                            studentName={data.student.fullName}
                            major={data.student.major}
                            semester={data.student.currentSemester}
                            termName={data.termName}
                            step={2}
                            backTo={`${workflowBase}/courses${workflowQuery}`}
                        />
                        <Box
                            style={{
                                display: "grid",
                                gap: 16,
                                alignItems: "start",
                                gridTemplateColumns: narrow
                                    ? "minmax(0, 1fr)"
                                    : "minmax(0, 1fr) 300px",
                            }}
                        >
                            <Panel
                                title="Advising students timetable creation"
                                description="Select a course, then choose a group in the timetable."
                                actions={
                                    <>
                                        <AdvisingSlotSelectionGuide />
                                        <Button
                                            variant="light"
                                            color="brand"
                                            onClick={() => setPreferencesOpen(true)}
                                        >
                                            Student preferences
                                        </Button>
                                    </>
                                }
                                style={{ minWidth: 0 }}
                            >
                                <AdvisingInteractiveCalendar
                                    schedule={data.schedule}
                                    catalogue={catalogue}
                                    courses={courses}
                                    activeCourse={selected}
                                    onSlotClick={chooseSlot}
                                    onAssignedClick={deselectSlot}
                                    changingSlotId={changing}
                                    busy={busy}
                                    loading={busy || loading}
                                    message={message}
                                    successMessage={success}
                                />
                            </Panel>
                            <Panel
                                title="Courses"
                                description="Select a course to reveal its available slots."
                                actions={
                                    <Badge variant="light" color="gray">
                                        {courses.length} chosen
                                    </Badge>
                                }
                                style={{ minWidth: 0 }}
                            >
                                <Stack gap="md">
                                    <TextInput
                                        aria-label="Search selected courses"
                                        placeholder="Search courses"
                                        leftSection={<IconSearch size={16} />}
                                        value={query}
                                        onChange={(event) => setQuery(event.currentTarget.value)}
                                    />
                                    {visibleCourses.length === 0 ? (
                                        <EmptyState
                                            icon={IconSearch}
                                            title={
                                                courses.length === 0
                                                    ? "No courses in this draft"
                                                    : "No matching courses"
                                            }
                                            description={
                                                courses.length === 0
                                                    ? "Return to course selection to add courses."
                                                    : "Try another course name or code."
                                            }
                                        />
                                    ) : (
                                        <Box
                                            style={{
                                                display: "grid",
                                                gap: 8,
                                                maxHeight: 400,
                                                overflowY: "auto",
                                                scrollbarGutter: "stable",
                                                paddingRight: 4,
                                            }}
                                        >
                                            {visibleCourses.map((course) => {
                                                const courseId = id(course.course);
                                                const color = advisingScheduleColor(
                                                    course.courseCode || courseId,
                                                    courses.map(
                                                        (item) =>
                                                            item.courseCode || id(item.course),
                                                    ),
                                                );
                                                return (
                                                    <UnstyledButton
                                                        key={courseId}
                                                        className="ui-record"
                                                        data-selected={
                                                            focused === courseId || undefined
                                                        }
                                                        aria-pressed={focused === courseId}
                                                        onClick={() => chooseCourse(courseId)}
                                                    >
                                                        <Group
                                                            justify="space-between"
                                                            gap={6}
                                                            wrap="nowrap"
                                                        >
                                                            <Group gap={8} wrap="nowrap" miw={0}>
                                                                <Box
                                                                    aria-hidden
                                                                    style={{
                                                                        width: 10,
                                                                        height: 10,
                                                                        flexShrink: 0,
                                                                        borderRadius: "50%",
                                                                        background: color.border,
                                                                    }}
                                                                />
                                                                <Text fw={650} fz={14} truncate>
                                                                    {course.courseCode}
                                                                </Text>
                                                            </Group>
                                                            <Text
                                                                fz={12}
                                                                c="dimmed"
                                                                style={{ whiteSpace: "nowrap" }}
                                                            >
                                                                {course.creditHours} hr
                                                            </Text>
                                                        </Group>
                                                        <Text fz={13} lineClamp={2} mt={2}>
                                                            {course.courseName}
                                                        </Text>
                                                        <Text fz={12} c="dimmed" mt={4}>
                                                            {requiredSessionsLabel(courseId)}
                                                        </Text>
                                                    </UnstyledButton>
                                                );
                                            })}
                                        </Box>
                                    )}
                                    {selected && changing && (
                                        <RecordRow>
                                            <Text fz={14} fw={650}>
                                                Change session
                                            </Text>
                                            <Text fz={13} c="dimmed">
                                                Choose a new group in the timetable, or remove this
                                                selection.
                                            </Text>
                                            <Group mt="sm" gap="xs">
                                                <Button
                                                    size="xs"
                                                    variant="default"
                                                    onClick={() => setChanging(null)}
                                                    disabled={busy}
                                                >
                                                    Cancel
                                                </Button>
                                                <Button
                                                    size="xs"
                                                    color="red"
                                                    variant="light"
                                                    onClick={() => setRemoveSlotOpen(true)}
                                                    disabled={busy}
                                                >
                                                    Remove session
                                                </Button>
                                            </Group>
                                        </RecordRow>
                                    )}
                                </Stack>
                            </Panel>
                        </Box>
                        <Group justify="flex-end">
                            <Button
                                variant="filled"
                                color="brand"
                                rightSection={<IconArrowRight size={16} />}
                                onClick={() => navigate(`${workflowBase}/review${workflowQuery}`)}
                            >
                                Continue to review
                            </Button>
                        </Group>
                    </>
                )
            )}
            <Modal
                opened={removeSlotOpen}
                onClose={() => !busy && setRemoveSlotOpen(false)}
                title="Remove assigned session?"
            >
                <Text size="sm" c="dimmed">
                    This frees the seat but keeps the course in the draft.
                </Text>
                <Group justify="flex-end" mt="md">
                    <Button
                        variant="default"
                        onClick={() => setRemoveSlotOpen(false)}
                        disabled={busy}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="filled"
                        color="red"
                        loading={busy}
                        onClick={() => void removeSelected()}
                    >
                        Remove session
                    </Button>
                </Group>
            </Modal>
            {data && (
                <Modal
                    opened={preferencesOpen}
                    onClose={() => setPreferencesOpen(false)}
                    aria-label="Student preferences"
                    size="lg"
                >
                    <StudentPreferencesPanel studentId={data.student.studentId} />
                </Modal>
            )}
        </PageStack>
    );
}
