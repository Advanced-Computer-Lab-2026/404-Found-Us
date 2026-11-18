import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import {
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Modal,
    Paper,
    Stack,
    Text,
    TextInput,
    ThemeIcon,
    Title,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconAlertCircle, IconRefresh, IconSearch, IconSend } from "@tabler/icons-react";
import { AdvisingInteractiveCalendar } from "../../components/AdvisingInteractiveCalendar.tsx";
import { AdvisingScheduleWorkflowHeader } from "../../components/AdvisingScheduleWorkflowHeader.tsx";
import { AppHeader } from "../../components/AppHeader.tsx";
import { AdvisingSlotSelectionGuide } from "../../components/AdvisingSlotSelectionGuide.tsx";
import { StudentPreferencesPanel } from "../../components/StudentPreferencesPanel.tsx";
import { advisingScheduleColor } from "../../components/advisingScheduleColors.ts";
import {
    assignAdvisingSlot,
    changeAdvisingSlot,
    getAdvisingCourseSlots,
    getAdvisingScheduleDetails,
    markAdvisingScheduleReadyForReview,
    removeAdvisingSlot,
    type AdvisingCourseSlots,
    type AdvisingOfferingSlot,
    type AdvisingScheduleDetails,
    type AdvisingValidationIssue,
    validateAdvisingSchedule,
} from "../../api/advisingSchedules.ts";
import { ApiError } from "../../api/client.ts";
import { getActiveTerm, getTerm } from "../../api/terms.ts";
import { getStudentById, type StudentDetails } from "../../api/students.ts";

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
    const [validationIssues, setValidationIssues] = useState<AdvisingValidationIssue[]>([]);
    const [sending, setSending] = useState(false);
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
                const slotResults = await Promise.allSettled(
                    courses.map(
                        async (course) =>
                            [
                                id(course.course),
                                await getAdvisingCourseSlots(studentId, term._id, course.course),
                            ] as const,
                    ),
                );
                const unexpectedFailure = slotResults.find(
                    (result) =>
                        result.status === "rejected" &&
                        !(result.reason instanceof ApiError && result.reason.status === 404),
                );
                if (unexpectedFailure?.status === "rejected") throw unexpectedFailure.reason;
                const entries = slotResults.flatMap((result) =>
                    result.status === "fulfilled" ? [result.value] : [],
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
    const validationDisplay = useMemo(() => {
        const selectedCourseIds = new Set(courses.map((course) => id(course.course)));
        const byCourse = new Map<string, AdvisingValidationIssue[]>();
        const global: AdvisingValidationIssue[] = [];

        for (const issue of validationIssues) {
            const affectedCourseIds = new Set(issue.relatedCourseIds ?? []);
            if (issue.courseId) affectedCourseIds.add(issue.courseId);
            if (issue.slotId) {
                const selectedSlot = data?.schedule.selectedSlots.find(
                    (entry) => id(entry.slotId) === id(issue.slotId),
                );
                if (selectedSlot) affectedCourseIds.add(id(selectedSlot.course));
            }

            let displayed = false;
            for (const courseId of affectedCourseIds) {
                if (!selectedCourseIds.has(courseId)) continue;
                const courseIssues = byCourse.get(courseId) ?? [];
                courseIssues.push(issue);
                byCourse.set(courseId, courseIssues);
                displayed = true;
            }
            if (!displayed) global.push(issue);
        }

        return { byCourse, global };
    }, [courses, data?.schedule.selectedSlots, validationIssues]);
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
        setValidationIssues([]);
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
        setValidationIssues([]);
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
        setSuccess(null);
        setValidationIssues([]);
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
    async function sendToStudentForReview() {
        if (!data || sending || busy) return;
        setSending(true);
        setMessage(null);
        setSuccess(null);
        setValidationIssues([]);
        try {
            const validation = await validateAdvisingSchedule(
                data.student.studentId,
                data.schedule.termId,
            );
            setValidationIssues(validation.issues);
            if (!validation.valid) {
                setQuery("");
                return;
            }

            await markAdvisingScheduleReadyForReview(data.student.studentId, data.schedule.termId);
            navigate(`/advising-students/${encodeURIComponent(data.student.studentId)}`);
        } catch (reason) {
            setMessage(
                reason instanceof Error
                    ? reason.message
                    : "Unable to send the schedule to the student for review.",
            );
        } finally {
            setSending(false);
        }
    }
    return (
        <Stack gap="md" style={{ maxWidth: "100%" }}>
            <AppHeader
                title="Advising Schedule"
                subtitle="Select courses and timetable sessions for the advising student"
            />
            {loading && !data ? (
                <Group justify="center" py={80}>
                    <Loader />
                    <Text>Loading schedule draft…</Text>
                </Group>
            ) : error && !data ? (
                <Center py={80}>
                    <Paper withBorder p="xl" radius="lg" style={{ width: "min(100%, 540px)" }}>
                        <Stack gap="md">
                            <Group gap="sm" wrap="nowrap">
                                <ThemeIcon size={42} radius="xl" color="red" variant="light">
                                    <IconAlertCircle size={23} />
                                </ThemeIcon>
                                <Box>
                                    <Title order={2} size="h3">
                                        Could not open the schedule
                                    </Title>
                                    <Text size="sm" c="dimmed" mt={2}>
                                        {error}
                                    </Text>
                                </Box>
                            </Group>
                            <Group>
                                <Button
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
                    </Paper>
                </Center>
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
                                <Group justify="space-between" align="center">
                                    <Text fw={700}>Advising Students Timetable Creation</Text>
                                    <Group gap="sm">
                                        <AdvisingSlotSelectionGuide />
                                        <Button
                                            variant="light"
                                            color="brand"
                                            onClick={() => setPreferencesOpen(true)}
                                        >
                                            Student preferences
                                        </Button>
                                    </Group>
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
                                        loading={busy || loading}
                                        message={message}
                                        validationMessages={validationDisplay.global.map(
                                            (issue) => issue.message,
                                        )}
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
                                        <Group justify="space-between">
                                            <Title order={2} size="h4">
                                                Courses
                                            </Title>
                                            <Badge variant="light" color="gray">
                                                {courses.length} Chosen
                                            </Badge>
                                        </Group>
                                        <Text
                                            size="12px"
                                            c="dimmed"
                                            mt={2}
                                            style={{ whiteSpace: "nowrap" }}
                                        >
                                            Select a course to reveal its available slots.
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
                                        <Box
                                            style={{
                                                display: "grid",
                                                gap: 8,
                                                maxHeight: 400,
                                                overflowY: "scroll",
                                                scrollbarGutter: "stable",
                                                paddingRight: 4,
                                            }}
                                        >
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
                                                            (entry) =>
                                                                id(entry.course) === courseId,
                                                        );
                                                    const courseIssues =
                                                        validationDisplay.byCourse.get(courseId) ??
                                                        [];
                                                    const color = advisingScheduleColor(
                                                        course.courseCode || courseId,
                                                        courses.map(
                                                            (item) =>
                                                                item.courseCode || id(item.course),
                                                        ),
                                                    );
                                                    return (
                                                        <Box
                                                            key={courseId}
                                                            style={{
                                                                padding: 10,
                                                                border: `${courseIssues.length > 0 || focused === courseId ? 2 : 1}px solid ${courseIssues.length > 0 ? "var(--mantine-color-red-5)" : focused === courseId ? color.border : "var(--mantine-color-gray-3)"}`,
                                                                borderRadius: 10,
                                                                background:
                                                                    focused === courseId
                                                                        ? `color-mix(in srgb, ${color.bg} 88%, var(--mantine-color-white))`
                                                                        : `color-mix(in srgb, ${color.bg} 42%, var(--mantine-color-white))`,
                                                                boxShadow:
                                                                    focused === courseId
                                                                        ? "var(--mantine-shadow-xs)"
                                                                        : undefined,
                                                                transition:
                                                                    "background 160ms ease, box-shadow 160ms ease, border-color 160ms ease, border-width 160ms ease",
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
                                                                    aria-pressed={
                                                                        focused === courseId
                                                                    }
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
                                                                        <Group
                                                                            gap={4}
                                                                            wrap="nowrap"
                                                                        >
                                                                            <Badge
                                                                                size="xs"
                                                                                variant="light"
                                                                                color={
                                                                                    mandatory
                                                                                        ? "orange"
                                                                                        : "blue"
                                                                                }
                                                                            >
                                                                                {mandatory
                                                                                    ? "Mandatory"
                                                                                    : "Additional"}
                                                                            </Badge>
                                                                            <Text
                                                                                size="xs"
                                                                                c="dimmed"
                                                                                style={{
                                                                                    whiteSpace:
                                                                                        "nowrap",
                                                                                }}
                                                                            >
                                                                                {course.creditHours}{" "}
                                                                                hr
                                                                            </Text>
                                                                        </Group>
                                                                    </Group>
                                                                    <Text size="xs" lineClamp={2}>
                                                                        {course.courseName}
                                                                    </Text>
                                                                    <Text
                                                                        size="10px"
                                                                        c="dimmed"
                                                                        mt={4}
                                                                    >
                                                                        {requiredSessionsLabel(
                                                                            courseId,
                                                                        )}
                                                                    </Text>
                                                                    {courseIssues.map(
                                                                        (issue, index) => (
                                                                            <Text
                                                                                key={`${issue.code}-${issue.slotId ?? "course"}-${index}`}
                                                                                size="xs"
                                                                                c="red.8"
                                                                                fw={650}
                                                                                mt={4}
                                                                            >
                                                                                {issue.message}
                                                                            </Text>
                                                                        ),
                                                                    )}
                                                                </Box>
                                                            </Group>
                                                        </Box>
                                                    );
                                                })}
                                        </Box>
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
                                justify="flex-end"
                                p="lg"
                                style={{ borderTop: "1px solid #E5E7EB" }}
                            >
                                <Button
                                    color="brand"
                                    leftSection={<IconSend size={16} />}
                                    loading={sending}
                                    disabled={busy}
                                    onClick={() => void sendToStudentForReview()}
                                >
                                    Send to Student for Review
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
            {data && (
                <Modal
                    opened={preferencesOpen}
                    onClose={() => setPreferencesOpen(false)}
                    title="Student preferences"
                    centered
                    size="lg"
                >
                    <StudentPreferencesPanel studentId={data.student.studentId} />
                </Modal>
            )}
        </Stack>
    );
}
