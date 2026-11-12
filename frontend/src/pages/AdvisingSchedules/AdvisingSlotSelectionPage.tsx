import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import {
    Alert,
    ActionIcon,
    Badge,
    Box,
    Button,
    Group,
    Loader,
    Modal,
    Paper,
    Progress,
    Stack,
    Text,
    TextInput,
    Title,
    Tooltip,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconArrowLeft, IconArrowRight, IconSearch, IconTrash } from "@tabler/icons-react";
import { AdvisingInteractiveCalendar } from "../../components/AdvisingInteractiveCalendar.tsx";
import { AdvisingScheduleWorkflowHeader } from "../../components/AdvisingScheduleWorkflowHeader.tsx";
import { advisingScheduleColor } from "../../components/advisingScheduleColors.ts";
import {
    assignAdvisingSlot,
    changeAdvisingSlot,
    getAdvisingCourseSlots,
    getAdvisingScheduleDetails,
    removeAdditionalCourse,
    removeAdvisingSlot,
    type AdvisingCourseSlots,
    type AdvisingOfferingSlot,
    type AdvisingScheduleDetails,
    type ScheduleCourse,
} from "../../api/advisingSchedules.ts";
import { getActiveTerm, getTerm } from "../../api/terms.ts";
import { getStudentById, type StudentDetails } from "../../api/students.ts";

type Data = AdvisingScheduleDetails & { student: StudentDetails; termName: string };
const id = (value: unknown) => String(value ?? "");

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
    const [removeCourse, setRemoveCourse] = useState<ScheduleCourse | null>(null);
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
    const count = (courseId: string) =>
        data?.schedule.selectedSlots.filter((entry) => id(entry.course) === courseId).length ?? 0;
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
    async function removeAdditional() {
        if (!data || !removeCourse || busy) return;
        setBusy(true);
        setMessage(null);
        try {
            await removeAdditionalCourse(
                data.student.studentId,
                data.schedule.termId,
                removeCourse.course,
            );
            setRemoveCourse(null);
            setFocused(null);
            setSuccess("Additional course removed and its seats released.");
            reload();
        } catch (reason) {
            setMessage(
                reason instanceof Error
                    ? reason.message
                    : "Could not remove the additional course.",
            );
        } finally {
            setBusy(false);
        }
    }
    const cap = data?.creditSummary.baseAllowedHours ?? data?.creditSummary.standardHours ?? 0;
    const used = data?.creditSummary.selectedHours ?? 0;
    return (
        <Stack gap="md" style={{ maxWidth: "100%" }}>
            {loading && !data ? (
                <Group justify="center" py={80}>
                    <Loader />
                    <Text>Loading schedule draft…</Text>
                </Group>
            ) : error && !data ? (
                <Alert color="red" title="Could not open the schedule">
                    {error}
                    <Button mt="sm" color="red" variant="light" size="xs" onClick={reload}>
                        Retry
                    </Button>
                </Alert>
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
                        <Paper withBorder radius="lg" style={{ overflow: "hidden" }}>
                            <Box p="lg" style={{ borderBottom: "1px solid #E5E7EB" }}>
                                <Group justify="flex-end">
                                    <Button color="dark" onClick={reload} loading={loading}>
                                        Save draft
                                    </Button>
                                </Group>
                            </Box>
                            <Box
                                style={{
                                    display: "grid",
                                    gridTemplateColumns: narrow
                                        ? "minmax(0, 1fr)"
                                        : "minmax(0, 1fr) 260px",
                                }}
                            >
                                <Box p="lg" style={{ minWidth: 0 }}>
                                    <AdvisingInteractiveCalendar
                                        schedule={data.schedule}
                                        catalogue={catalogue}
                                        courses={courses}
                                        activeCourse={selected}
                                        onSlotClick={chooseSlot}
                                        onAssignedClick={deselectSlot}
                                        changingSlotId={changing}
                                        busy={busy}
                                        message={message}
                                        successMessage={success}
                                    />
                                </Box>
                                <Box
                                    p="lg"
                                    style={{
                                        background: "#FCFCFB",
                                        borderLeft: narrow ? undefined : "1px solid #E5E7EB",
                                        borderTop: narrow ? "1px solid #E5E7EB" : undefined,
                                    }}
                                >
                                    <Stack gap="md">
                                        <Box
                                            p="sm"
                                            style={{
                                                border: "1px solid #E3E8EE",
                                                borderRadius: 10,
                                            }}
                                        >
                                            <Group justify="space-between">
                                                <Text fw={700}>Credit hours</Text>
                                                <Badge color="gray" variant="light">
                                                    Draft
                                                </Badge>
                                            </Group>
                                            <Group justify="space-between" mt={8}>
                                                <Text size="xl" fw={750}>
                                                    {used} / {cap || "—"}
                                                </Text>
                                                <Text size="xs" c="dimmed">
                                                    hours
                                                </Text>
                                            </Group>
                                            <Progress
                                                value={
                                                    cap > 0 ? Math.min(100, (used / cap) * 100) : 0
                                                }
                                                color="dark"
                                                mt={7}
                                            />
                                            <Text size="xs" c="dimmed" mt={6}>
                                                {cap > 0
                                                    ? `${Math.max(0, cap - used)} hours available`
                                                    : "Credit cap is not available"}
                                            </Text>
                                        </Box>
                                        <Group justify="space-between">
                                            <Title order={2} size="h4">
                                                Courses
                                            </Title>
                                            <Badge variant="light" color="gray">
                                                {courses.length} Chosen
                                            </Badge>
                                        </Group>
                                        <Text
                                            size="10px"
                                            c="dimmed"
                                            mt={2}
                                            style={{ whiteSpace: "nowrap" }}
                                        >
                                            Select a course to reveal its available groups.
                                        </Text>
                                        <TextInput
                                            aria-label="Search selected courses"
                                            placeholder="Search courses"
                                            leftSection={<IconSearch size={16} />}
                                            value={query}
                                            onChange={(event) =>
                                                setQuery(event.currentTarget.value)
                                            }
                                        />
                                        {courses
                                            .filter((course) =>
                                                `${course.courseCode} ${course.courseName}`
                                                    .toLowerCase()
                                                    .includes(query.toLowerCase()),
                                            )
                                            .map((course) => {
                                                const courseId = id(course.course);
                                                const mandatory =
                                                    data.schedule.mandatoryCourses.some(
                                                        (item) => id(item.course) === courseId,
                                                    );
                                                const color = advisingScheduleColor(
                                                    course.courseCode || courseId,
                                                );
                                                const sessions = count(courseId);
                                                return (
                                                    <Box
                                                        key={courseId}
                                                        style={{
                                                            padding: 10,
                                                            border: `${focused === courseId ? 2 : 1}px solid ${focused === courseId ? color.border : "#E0E5EB"}`,
                                                            borderRadius: 10,
                                                            background:
                                                                focused === courseId
                                                                    ? color.bg
                                                                    : "white",
                                                        }}
                                                    >
                                                        <Group
                                                            justify="space-between"
                                                            align="flex-start"
                                                            wrap="nowrap"
                                                        >
                                                            <Box
                                                                role="button"
                                                                tabIndex={0}
                                                                aria-pressed={focused === courseId}
                                                                onClick={() =>
                                                                    chooseCourse(courseId)
                                                                }
                                                                onKeyDown={(event) => {
                                                                    if (
                                                                        event.key === "Enter" ||
                                                                        event.key === " "
                                                                    ) {
                                                                        event.preventDefault();
                                                                        chooseCourse(courseId);
                                                                    }
                                                                }}
                                                                style={{
                                                                    flex: 1,
                                                                    cursor: "pointer",
                                                                }}
                                                            >
                                                                <Group
                                                                    justify="space-between"
                                                                    gap={4}
                                                                >
                                                                    <Text
                                                                        fw={750}
                                                                        size="sm"
                                                                        style={{
                                                                            color: color.text,
                                                                        }}
                                                                    >
                                                                        {course.courseCode}
                                                                    </Text>
                                                                    <Text size="xs" c="dimmed">
                                                                        {course.creditHours} hr
                                                                    </Text>
                                                                </Group>
                                                                <Text size="xs" lineClamp={2}>
                                                                    {course.courseName}
                                                                </Text>
                                                                <Text size="10px" c="dimmed" mt={4}>
                                                                    {mandatory
                                                                        ? "Mandatory"
                                                                        : "Additional"}{" "}
                                                                    · {sessions} sessions selected
                                                                </Text>
                                                            </Box>
                                                            {!mandatory && (
                                                                <ActionIcon
                                                                    variant="subtle"
                                                                    color="red"
                                                                    aria-label={`Remove ${course.courseCode}`}
                                                                    onClick={() =>
                                                                        setRemoveCourse(course)
                                                                    }
                                                                    disabled={busy}
                                                                >
                                                                    <IconTrash size={16} />
                                                                </ActionIcon>
                                                            )}
                                                        </Group>
                                                        {mandatory ? (
                                                            <Tooltip label="Coming soon" withArrow>
                                                                <Button
                                                                    mt="sm"
                                                                    size="compact-xs"
                                                                    variant="subtle"
                                                                    color="gray"
                                                                    disabled
                                                                >
                                                                    Request removal
                                                                </Button>
                                                            </Tooltip>
                                                        ) : null}
                                                    </Box>
                                                );
                                            })}
                                        {selected && changing && (
                                            <Box pt="sm" style={{ borderTop: "1px solid #E5E7EB" }}>
                                                <Text size="sm" fw={700}>
                                                    Change session
                                                </Text>
                                                <Text size="xs" c="dimmed">
                                                    Choose a new group in the timetable, or remove
                                                    this selection.
                                                </Text>
                                                <Group mt="sm">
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
                                            </Box>
                                        )}
                                    </Stack>
                                </Box>
                            </Box>
                            <Group
                                justify="space-between"
                                p="lg"
                                style={{ borderTop: "1px solid #E5E7EB" }}
                            >
                                <Button
                                    variant="default"
                                    leftSection={<IconArrowLeft size={16} />}
                                    onClick={() =>
                                        navigate(`${workflowBase}/courses${workflowQuery}`)
                                    }
                                >
                                    Back to course selection
                                </Button>
                                <Button
                                    color="dark"
                                    rightSection={<IconArrowRight size={16} />}
                                    onClick={() =>
                                        navigate(`${workflowBase}/review${workflowQuery}`)
                                    }
                                >
                                    Continue to review
                                </Button>
                            </Group>
                        </Paper>
                    </>
                )
            )}
            <Modal
                opened={removeSlotOpen}
                onClose={() => !busy && setRemoveSlotOpen(false)}
                title="Remove assigned session?"
                centered
            >
                <Text size="sm">This frees the seat but keeps the course in the draft.</Text>
                <Group justify="flex-end" mt="md">
                    <Button
                        variant="default"
                        onClick={() => setRemoveSlotOpen(false)}
                        disabled={busy}
                    >
                        Cancel
                    </Button>
                    <Button color="red" loading={busy} onClick={() => void removeSelected()}>
                        Remove session
                    </Button>
                </Group>
            </Modal>
            <Modal
                opened={!!removeCourse}
                onClose={() => !busy && setRemoveCourse(null)}
                title="Remove additional course?"
                centered
            >
                <Text size="sm">
                    Its selected sessions will be cleared and their seats released.
                </Text>
                <Group justify="flex-end" mt="md">
                    <Button variant="default" onClick={() => setRemoveCourse(null)} disabled={busy}>
                        Cancel
                    </Button>
                    <Button color="red" loading={busy} onClick={() => void removeAdditional()}>
                        Remove course
                    </Button>
                </Group>
            </Modal>
        </Stack>
    );
}
