import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import {
    Alert,
    Avatar,
    Badge,
    Box,
    Button,
    Divider,
    Grid,
    Group,
    Loader,
    Modal,
    Paper,
    Stack,
    Text,
    Title,
} from "@mantine/core";
import { IconArrowLeft, IconArrowRight, IconCheck, IconTrash } from "@tabler/icons-react";
import { AdvisingInteractiveCalendar } from "../../components/AdvisingInteractiveCalendar.tsx";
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

type PageData = AdvisingScheduleDetails & {
    student: StudentDetails;
    termName: string;
    termSeason: string;
    termActive: boolean;
};
type SessionType = "Lecture" | "Tutorial" | "Lab";
const SESSION_TYPES: SessionType[] = ["Lecture", "Tutorial", "Lab"];

export function AdvisingSlotSelectionPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const termId = params.get("termId");
    const [data, setData] = useState<PageData | null>(null);
    const [catalogue, setCatalogue] = useState<Record<string, AdvisingCourseSlots>>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [slotError, setSlotError] = useState<string | null>(null);
    const [slotSuccess, setSlotSuccess] = useState<string | null>(null);
    const [focusedCourseId, setFocusedCourseId] = useState<string | null>(null);
    const [changingSlotId, setChangingSlotId] = useState<string | null>(null);
    const [confirmRemove, setConfirmRemove] = useState(false);
    const [refresh, setRefresh] = useState(0);

    useEffect(() => {
        let cancelled = false;
        async function load() {
            if (!studentId) {
                setError("Student ID is missing.");
                setLoading(false);
                return;
            }
            // Refresh live capacities in place instead of flashing a full-page spinner after each save.
            if (refresh === 0) setLoading(true);
            setError(null);
            try {
                const [student, term] = await Promise.all([
                    getStudentById(studentId),
                    termId ? getTerm(termId) : getActiveTerm(),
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
                                course.course,
                                await getAdvisingCourseSlots(studentId, term._id, course.course),
                            ] as const,
                    ),
                );
                if (cancelled) return;
                setData({
                    ...details,
                    student,
                    termName: term.name,
                    termSeason: term.season,
                    termActive: term.isActive,
                });
                setCatalogue(Object.fromEntries(entries));
                setFocusedCourseId((previous) =>
                    previous && courses.some((course) => course.course === previous)
                        ? previous
                        : (courses[0]?.course ?? null),
                );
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
    }, [studentId, termId, refresh]);

    const courses = data
        ? [...data.schedule.mandatoryCourses, ...data.schedule.additionalCourses]
        : [];
    const focusedCourse = courses.find((course) => course.course === focusedCourseId) ?? null;
    const changingAssignment = data?.schedule.selectedSlots.find(
        (entry) => String(entry.slotId) === String(changingSlotId),
    );
    const changingSlot = changingAssignment
        ? catalogue[changingAssignment.course]?.offering.slots.find(
              (slot) => String(slot.id) === String(changingAssignment.slotId),
          )
        : undefined;
    const source = focusedCourse ? catalogue[focusedCourse.course] : undefined;
    const countSelected = (courseId: string, type: SessionType): number =>
        data?.schedule.selectedSlots.filter(
            (entry) =>
                entry.course === courseId &&
                catalogue[courseId]?.offering.slots.some(
                    (slot) => String(slot.id) === String(entry.slotId) && slot.type === type,
                ),
        ).length ?? 0;
    const requiredFor = (courseId: string, type: SessionType): number => {
        const info = catalogue[courseId]?.course;
        return (
            info?.requiredSessionCounts?.[type] ??
            (info?.requiredSessionTypes.includes(type) ? 1 : 0)
        );
    };
    const firstMissingType = focusedCourse
        ? SESSION_TYPES.find(
              (type) =>
                  countSelected(focusedCourse.course, type) <
                  requiredFor(focusedCourse.course, type),
          )
        : undefined;

    const studentPath = `/advising-students/${encodeURIComponent(studentId ?? "")}`;
    const reviewPath = `/advising-students/${encodeURIComponent(studentId ?? "")}/advising-schedule/review?termId=${encodeURIComponent(data?.schedule.termId ?? termId ?? "")}`;

    function selectCourse(courseId: string) {
        if (busy) return;
        setFocusedCourseId(courseId);
        setChangingSlotId(null);
        setSlotError(null);
        setSlotSuccess(null);
    }
    function selectSaved(slotId: string) {
        if (!data || busy) return;
        const entry = data.schedule.selectedSlots.find(
            (item) => String(item.slotId) === String(slotId),
        );
        if (!entry) return;
        setFocusedCourseId(entry.course);
        setChangingSlotId(slotId);
        setSlotError(null);
    }
    function afterMutation(schedule: PageData["schedule"], success: string) {
        setData((current) => (current ? { ...current, schedule } : current));
        setChangingSlotId(null);
        setSlotSuccess(success);
        setRefresh((value) => value + 1);
    }
    async function assign(slot: AdvisingOfferingSlot) {
        if (!data || !focusedCourse || !source || busy) return;
        setBusy(true);
        setSlotError(null);
        setSlotSuccess(null);
        try {
            const changingThisType =
                changingAssignment?.course === focusedCourse.course &&
                changingSlot?.type === slot.type &&
                String(changingAssignment.slotId) !== String(slot.id);
            const payload = {
                termId: data.schedule.termId,
                courseId: focusedCourse.course,
                offeringId: source.offering._id,
                slotId: slot.id,
            };
            const updated =
                changingThisType && changingAssignment
                    ? await changeAdvisingSlot(
                          data.student.studentId,
                          changingAssignment.slotId,
                          payload,
                      )
                    : await assignAdvisingSlot(data.student.studentId, payload);
            afterMutation(
                updated,
                changingThisType
                    ? "Session changed successfully."
                    : "Session assigned successfully.",
            );
        } catch (reason) {
            setSlotError(
                reason instanceof Error
                    ? reason.message
                    : "Unable to save this session. Existing assignments were kept.",
            );
        } finally {
            setBusy(false);
        }
    }
    async function remove() {
        if (!data || !changingAssignment || busy) return;
        setBusy(true);
        setSlotError(null);
        setSlotSuccess(null);
        try {
            const updated = await removeAdvisingSlot(
                data.student.studentId,
                changingAssignment.slotId,
                data.schedule.termId,
                changingAssignment.course,
            );
            setConfirmRemove(false);
            afterMutation(updated, "Session removed successfully.");
        } catch (reason) {
            setSlotError(
                reason instanceof Error
                    ? reason.message
                    : "Unable to remove session. Existing assignments were kept.",
            );
            setConfirmRemove(false);
        } finally {
            setBusy(false);
        }
    }

    return (
        <Stack gap="md">
            <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                <Box>
                    <Button
                        component={Link}
                        to={studentPath}
                        variant="subtle"
                        color="gray"
                        size="compact-sm"
                        leftSection={<IconArrowLeft size={16} />}
                        px={0}
                    >
                        Back to student
                    </Button>
                    <Title order={2} size="h3" mt={5}>
                        Build advising schedule
                    </Title>
                    <Text size="sm" c="dimmed">
                        Choose course sessions directly on the student's timetable.
                    </Text>
                </Box>
                <Badge color="brand" variant="light" size="lg">
                    Step 2 of 3 · Slots
                </Badge>
            </Group>

            {loading && !data ? (
                <Group justify="center" py={60}>
                    <Loader />
                    <Text>Loading schedule…</Text>
                </Group>
            ) : error && !data ? (
                <Alert color="red" title="Unable to load schedule">
                    {error}
                    <Button
                        variant="light"
                        color="red"
                        size="xs"
                        mt="sm"
                        onClick={() => setRefresh((value) => value + 1)}
                    >
                        Retry
                    </Button>
                </Alert>
            ) : data ? (
                <>
                    <Paper withBorder p="sm" radius="md">
                        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                            <Group gap="sm" wrap="nowrap">
                                <Avatar color="brand" radius="xl" size="md">
                                    {data.student.fullName
                                        .trim()
                                        .split(/\s+/)
                                        .slice(0, 2)
                                        .map((part) => part[0])
                                        .join("")
                                        .toUpperCase()}
                                </Avatar>
                                <Box>
                                    <Text fw={650} size="sm">
                                        {data.student.fullName}
                                    </Text>
                                    <Text size="xs" c="dimmed">
                                        {data.student.studentId} · {data.student.major} · Semester{" "}
                                        {data.student.currentSemester}
                                    </Text>
                                </Box>
                            </Group>
                            <Group gap="md">
                                <Text size="sm" fw={600}>
                                    {data.termName}
                                </Text>
                                <Badge variant="light" color="blue">
                                    {data.schedule.status}
                                </Badge>
                            </Group>
                        </Group>
                    </Paper>
                    {error && (
                        <Alert color="orange" title="Could not refresh the latest availability">
                            {error}{" "}
                            <Button
                                variant="subtle"
                                color="orange"
                                size="compact-sm"
                                onClick={() => setRefresh((v) => v + 1)}
                            >
                                Retry
                            </Button>
                        </Alert>
                    )}
                    <Grid gap="md" align="flex-start">
                        <Grid.Col span={{ base: 12, lg: 9 }}>
                            <Paper withBorder p={{ base: "xs", sm: "md" }} radius="md">
                                <AdvisingInteractiveCalendar
                                    schedule={data.schedule}
                                    catalogue={catalogue}
                                    courses={courses}
                                    activeCourse={focusedCourse}
                                    onSlotClick={(slot) => void assign(slot)}
                                    onAssignedClick={selectSaved}
                                    changingSlotId={changingSlotId}
                                    busy={busy}
                                    message={slotError}
                                    successMessage={slotSuccess}
                                    prioritySessionType={firstMissingType}
                                />
                            </Paper>
                        </Grid.Col>
                        <Grid.Col span={{ base: 12, lg: 3 }}>
                            <Paper withBorder p="md" radius="md">
                                <Stack gap="sm">
                                    <Group justify="space-between" align="baseline">
                                        <Title order={3} size="h4">
                                            Courses
                                        </Title>
                                        <Badge color="gray" variant="light">
                                            {courses.length}
                                        </Badge>
                                    </Group>
                                    <Text size="xs" c="dimmed">
                                        Choose a course to show its session options.
                                    </Text>
                                    <Divider />
                                    {courses.length === 0 && (
                                        <Text c="dimmed" size="sm">
                                            No courses in this draft. Return to course selection to
                                            add one.
                                        </Text>
                                    )}
                                    {courses.map((course) => {
                                        const active = focusedCourse?.course === course.course;
                                        return (
                                            <Paper
                                                component="button"
                                                type="button"
                                                key={course.course}
                                                withBorder
                                                p="sm"
                                                radius="md"
                                                onClick={() => selectCourse(course.course)}
                                                disabled={busy}
                                                aria-pressed={active}
                                                style={{
                                                    display: "block",
                                                    width: "100%",
                                                    textAlign: "left",
                                                    cursor: busy ? "wait" : "pointer",
                                                    borderColor: active
                                                        ? "var(--mantine-color-blue-5)"
                                                        : undefined,
                                                    background: active
                                                        ? "var(--mantine-color-blue-0)"
                                                        : "var(--mantine-color-body)",
                                                }}
                                            >
                                                <Group
                                                    justify="space-between"
                                                    gap={5}
                                                    wrap="nowrap"
                                                >
                                                    <Text fw={700} size="sm">
                                                        {course.courseCode}
                                                    </Text>
                                                    <Text size="xs" c="dimmed">
                                                        {course.creditHours} credits
                                                    </Text>
                                                </Group>
                                                <Text size="xs" c="dimmed" lineClamp={2}>
                                                    {course.courseName}
                                                </Text>
                                                <Group gap={5} mt={7} wrap="wrap">
                                                    {SESSION_TYPES.filter(
                                                        (type) =>
                                                            requiredFor(course.course, type) > 0,
                                                    ).map((type) => {
                                                        const have = countSelected(
                                                            course.course,
                                                            type,
                                                        );
                                                        const need = requiredFor(
                                                            course.course,
                                                            type,
                                                        );
                                                        return (
                                                            <Badge
                                                                key={type}
                                                                size="xs"
                                                                color={
                                                                    have >= need ? "green" : "gray"
                                                                }
                                                                variant="light"
                                                            >
                                                                {type === "Lecture"
                                                                    ? "L"
                                                                    : type === "Tutorial"
                                                                      ? "T"
                                                                      : "Lab"}{" "}
                                                                {have}/{need}
                                                            </Badge>
                                                        );
                                                    })}
                                                </Group>
                                            </Paper>
                                        );
                                    })}
                                    {focusedCourse && (
                                        <>
                                            <Divider />
                                            <Text size="sm" fw={600}>
                                                {focusedCourse.courseCode} · Next action
                                            </Text>
                                            {changingAssignment && changingSlot ? (
                                                <Stack gap="xs">
                                                    <Text size="sm">
                                                        Changing {changingSlot.type}{" "}
                                                        {changingSlot.groupNumber}. Select a
                                                        replacement on the calendar. Your current
                                                        seat stays reserved until the change
                                                        succeeds.
                                                    </Text>
                                                    <Group gap="xs">
                                                        <Button
                                                            size="xs"
                                                            variant="light"
                                                            color="gray"
                                                            disabled={busy}
                                                            onClick={() => setChangingSlotId(null)}
                                                        >
                                                            Cancel change
                                                        </Button>
                                                        <Button
                                                            size="xs"
                                                            variant="light"
                                                            color="red"
                                                            leftSection={<IconTrash size={14} />}
                                                            disabled={busy}
                                                            onClick={() => setConfirmRemove(true)}
                                                        >
                                                            Remove
                                                        </Button>
                                                    </Group>
                                                </Stack>
                                            ) : firstMissingType ? (
                                                <Text size="sm" c="dimmed">
                                                    Select {firstMissingType.toLowerCase()}{" "}
                                                    {countSelected(
                                                        focusedCourse.course,
                                                        firstMissingType,
                                                    ) + 1}{" "}
                                                    of{" "}
                                                    {requiredFor(
                                                        focusedCourse.course,
                                                        firstMissingType,
                                                    )}{" "}
                                                    from the calendar.
                                                </Text>
                                            ) : (
                                                <Group gap={6}>
                                                    <IconCheck size={16} color="green" />
                                                    <Text size="sm">
                                                        All required sessions assigned.
                                                    </Text>
                                                </Group>
                                            )}
                                        </>
                                    )}
                                </Stack>
                            </Paper>
                        </Grid.Col>
                    </Grid>
                    <Group justify="space-between" gap="sm">
                        <Button
                            component={Link}
                            to={studentPath}
                            color="gray"
                            variant="subtle"
                            leftSection={<IconArrowLeft size={16} />}
                        >
                            Back to student
                        </Button>
                        <Button
                            color="brand"
                            rightSection={<IconArrowRight size={16} />}
                            onClick={() => navigate(reviewPath)}
                        >
                            Continue to review
                        </Button>
                    </Group>
                </>
            ) : null}
            <Modal
                opened={confirmRemove}
                onClose={() => {
                    if (!busy) setConfirmRemove(false);
                }}
                title="Remove assigned session?"
                centered
            >
                <Stack gap="md">
                    <Text size="sm">
                        {changingSlot
                            ? `Remove ${changingSlot.type} ${changingSlot.groupNumber} (${changingSlot.day}, ${changingSlot.startTime}–${changingSlot.endTime})?`
                            : "Remove this session?"}{" "}
                        The course will remain in your draft.
                    </Text>
                    <Group justify="flex-end" gap="sm">
                        <Button
                            variant="default"
                            disabled={busy}
                            onClick={() => setConfirmRemove(false)}
                        >
                            Cancel
                        </Button>
                        <Button color="red" loading={busy} onClick={() => void remove()}>
                            Remove session
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
