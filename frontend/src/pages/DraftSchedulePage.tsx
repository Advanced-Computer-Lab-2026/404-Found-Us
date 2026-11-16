import { useCallback, useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Grid,
    Group,
    Loader,
    LoadingOverlay,
    Modal,
    Paper,
    ScrollArea,
    SimpleGrid,
    Stack,
    Text,
    ThemeIcon,
    UnstyledButton,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconCalendarEvent,
    IconCheck,
    IconRefresh,
    IconTrash,
} from "@tabler/icons-react";
import { useParams } from "react-router";
import { apiRequest } from "../api/client";
import { type CourseOfferingSlot } from "../api/offerings";
import { getStudentSchedule, type WeeklySchedule } from "../api/schedules";
import { BackNavigation } from "../components/BackNavigation.tsx";
import { WeeklyScheduleCalendar } from "../components/WeeklySchedule.tsx";

interface EligibleCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
}

interface ValidationIssue {
    type: string;
    message: string;
}

interface ScheduleResponse {
    schedule: WeeklySchedule;
}
interface EligibleCoursesResponse {
    courses: EligibleCourse[];
}
interface SlotsResponse {
    slots: CourseOfferingSlot[];
}
interface ValidationResponse {
    issues: ValidationIssue[];
}

function errorMessage(reason: unknown, fallback: string) {
    return reason instanceof Error ? reason.message : fallback;
}

export default function DraftSchedulePage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [loading, setLoading] = useState(true);
    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
    const [eligibleCourses, setEligibleCourses] = useState<EligibleCourse[]>([]);
    const [selectedCourse, setSelectedCourse] = useState<EligibleCourse | null>(null);
    const [availableSlots, setAvailableSlots] = useState<CourseOfferingSlot[]>([]);
    const [loadingSlots, setLoadingSlots] = useState(false);
    const [actionLoading, setActionLoading] = useState<string | null>(null);
    const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([]);
    const [validationChecked, setValidationChecked] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isRemoving, setIsRemoving] = useState(false);
    const [slotToRemove, setSlotToRemove] = useState<number | null>(null);

    const loadInitialData = useCallback(async () => {
        if (!studentId) {
            setError("The student ID is missing from this page address.");
            setLoading(false);
            return;
        }

        setLoading(true);
        setError(null);
        try {
            const [studentSchedule, courseResponse] = await Promise.all([
                getStudentSchedule(studentId),
                apiRequest<EligibleCoursesResponse>(
                    `/schedules/draft/students/${studentId}/eligible-courses`,
                ),
            ]);
            setSchedule(studentSchedule);
            setEligibleCourses(courseResponse.courses);
        } catch (reason) {
            setError(errorMessage(reason, "Unable to load the student's draft schedule."));
        } finally {
            setLoading(false);
        }
    }, [studentId]);

    useEffect(() => {
        const timer = window.setTimeout(() => void loadInitialData(), 0);
        return () => window.clearTimeout(timer);
    }, [loadInitialData]);

    async function handleSelectCourse(course: EligibleCourse) {
        if (!studentId) return;
        setSelectedCourse(course);
        setAvailableSlots([]);
        setLoadingSlots(true);
        setError(null);
        try {
            const response = await apiRequest<SlotsResponse>(
                `/schedules/draft/students/${studentId}/course-slots/${course.courseCode}`,
            );
            setAvailableSlots(response.slots);
        } catch (reason) {
            setError(errorMessage(reason, `Unable to load slots for ${course.courseCode}.`));
        } finally {
            setLoadingSlots(false);
        }
    }

    async function handleAssignSlot(slot: CourseOfferingSlot) {
        if (!studentId || !selectedCourse) return;
        setActionLoading(`assign-${slot.id}`);
        setError(null);
        try {
            const response = await apiRequest<ScheduleResponse>(
                `/schedules/draft/students/${studentId}/assign-slot`,
                {
                    method: "POST",
                    body: {
                        courseCode: selectedCourse.courseCode,
                        slotId: slot.id,
                        sessionType: slot.type.toLowerCase(),
                        groupNumber: slot.groupNumber,
                        day: slot.day,
                        startTime: slot.startTime,
                        endTime: slot.endTime,
                        room: slot.room,
                    },
                },
            );
            setSchedule(response.schedule);
            setValidationChecked(false);
        } catch (reason) {
            setError(errorMessage(reason, "Unable to assign this slot. Choose another slot or retry."));
        } finally {
            setActionLoading(null);
        }
    }

    function requestRemoveSlot(index: number) {
        setSlotToRemove(index);
        setIsRemoving(true);
    }

    async function confirmRemoveSlot() {
        if (!studentId || slotToRemove === null) return;
        setActionLoading("remove");
        setError(null);
        try {
            const response = await apiRequest<ScheduleResponse>(
                `/schedules/draft/students/${studentId}/remove-slot/${slotToRemove}`,
                { method: "DELETE" },
            );
            setSchedule(response.schedule);
            setValidationChecked(false);
            setIsRemoving(false);
            setSlotToRemove(null);
        } catch (reason) {
            setError(errorMessage(reason, "Unable to remove this slot. Please retry."));
        } finally {
            setActionLoading(null);
        }
    }

    async function checkValidation() {
        if (!studentId) return;
        setActionLoading("validate");
        setError(null);
        try {
            const response = await apiRequest<ValidationResponse>(
                `/schedules/draft/students/${studentId}/validate`,
            );
            setValidationIssues(response.issues);
            setValidationChecked(true);
        } catch (reason) {
            setError(errorMessage(reason, "Unable to validate this draft. Please retry."));
        } finally {
            setActionLoading(null);
        }
    }

    if (loading && !schedule) {
        return (
            <Center py={80}>
                <Stack align="center" gap="sm">
                    <Loader size="sm" />
                    <Text size="sm" c="dimmed">Loading draft schedule…</Text>
                </Stack>
            </Center>
        );
    }

    if (!schedule) {
        return (
            <Stack gap="lg">
                <BackNavigation label="Student details" to={`/advising-students/${studentId ?? ""}`} />
                <Alert color="red" title="Unable to open the draft schedule" icon={<IconAlertCircle size={18} />}>
                    {error ?? "No draft schedule is available for this student."}
                </Alert>
                <Button variant="light" onClick={() => void loadInitialData()} w="fit-content">
                    Retry
                </Button>
            </Stack>
        );
    }

    const registeredCourseCount = new Set(
        schedule.meetings.map((meeting) => meeting.courseCode),
    ).size;

    return (
        <Stack gap="lg" pos="relative">
            <LoadingOverlay visible={loading} overlayProps={{ blur: 1 }} />
            <BackNavigation label="Student details" to={`/advising-students/${studentId}`} />

            {error && (
                <Alert
                    color="red"
                    title="The draft could not be updated"
                    icon={<IconAlertCircle size={18} />}
                    withCloseButton
                    onClose={() => setError(null)}
                >
                    {error}
                </Alert>
            )}

            <Paper withBorder p="lg">
                <Group justify="space-between" align="flex-start" gap="md">
                    <Box>
                        <Text fw={700}>{schedule.student.fullName}</Text>
                        <Text size="sm" c="dimmed">
                            {schedule.student.studentId ?? studentId} · {schedule.term.name}
                        </Text>
                    </Box>
                    <Group gap="xs">
                        <Badge variant="light" color="brand">
                            {registeredCourseCount} {registeredCourseCount === 1 ? "course" : "courses"}
                        </Badge>
                        <Badge variant="light" color={schedule.readOnly ? "orange" : "green"}>
                            {schedule.readOnly ? "Read-only" : "Editable draft"}
                        </Badge>
                        <Button
                            variant="default"
                            size="xs"
                            leftSection={<IconRefresh size={15} />}
                            onClick={() => void loadInitialData()}
                        >
                            Refresh
                        </Button>
                    </Group>
                </Group>
            </Paper>

            <Grid align="stretch">
                <Grid.Col span={{ base: 12, lg: 5 }}>
                    <Paper withBorder p="lg" h="100%">
                        <Stack gap="md">
                            <Box>
                                <Text fw={700}>1. Choose an eligible course</Text>
                                <Text size="sm" c="dimmed">
                                    Select a course to review its available sessions.
                                </Text>
                            </Box>
                            <ScrollArea h={420} type="auto" offsetScrollbars>
                                <Stack gap="xs" pr="sm">
                                    {eligibleCourses.length === 0 ? (
                                        <Text size="sm" c="dimmed" py="xl" ta="center">
                                            No eligible courses are available.
                                        </Text>
                                    ) : (
                                        eligibleCourses.map((course) => {
                                            const selected = selectedCourse?.courseCode === course.courseCode;
                                            return (
                                                <UnstyledButton
                                                    key={course.courseCode}
                                                    className={`draft-course-option ${selected ? "is-selected" : ""}`}
                                                    aria-pressed={selected}
                                                    onClick={() => void handleSelectCourse(course)}
                                                >
                                                    <Group justify="space-between" align="flex-start" wrap="nowrap">
                                                        <Box>
                                                            <Text fw={700}>{course.courseCode}</Text>
                                                            <Text size="sm" c="dimmed" mt={2}>
                                                                {course.courseName}
                                                            </Text>
                                                        </Box>
                                                        <Badge variant="light" color={selected ? "brand" : "gray"}>
                                                            {course.creditHours} cr
                                                        </Badge>
                                                    </Group>
                                                </UnstyledButton>
                                            );
                                        })
                                    )}
                                </Stack>
                            </ScrollArea>
                        </Stack>
                    </Paper>
                </Grid.Col>

                <Grid.Col span={{ base: 12, lg: 7 }}>
                    <Paper withBorder p="lg" h="100%" pos="relative">
                        <Stack gap="md">
                            <Box>
                                <Text fw={700}>2. Assign a session</Text>
                                <Text size="sm" c="dimmed">
                                    {selectedCourse
                                        ? `Available sessions for ${selectedCourse.courseCode}`
                                        : "Choose a course to continue."}
                                </Text>
                            </Box>

                            {loadingSlots ? (
                                <Center py={60}><Loader size="sm" /></Center>
                            ) : !selectedCourse ? (
                                <Center py={60}>
                                    <Stack align="center" gap="sm">
                                        <ThemeIcon variant="light" color="gray" size={44}>
                                            <IconCalendarEvent size={22} />
                                        </ThemeIcon>
                                        <Text size="sm" c="dimmed">No course selected</Text>
                                    </Stack>
                                </Center>
                            ) : availableSlots.length === 0 ? (
                                <Alert color="orange" title="No sessions available">
                                    This course has no open sessions in the current term.
                                </Alert>
                            ) : (
                                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                                    {availableSlots.map((slot) => (
                                        <Paper key={slot.id} withBorder p="sm">
                                            <Stack gap="sm">
                                                <Box>
                                                    <Text size="sm" fw={700}>
                                                        {slot.type} · Group {slot.groupNumber}
                                                    </Text>
                                                    <Text size="sm" c="dimmed" mt={2}>
                                                        {slot.day}, {slot.startTime}–{slot.endTime}
                                                    </Text>
                                                    <Text size="xs" c="dimmed">
                                                        {slot.room} · {slot.remainingCapacity} seats left
                                                    </Text>
                                                </Box>
                                                <Button
                                                    size="xs"
                                                    variant="light"
                                                    disabled={slot.remainingCapacity === 0}
                                                    loading={actionLoading === `assign-${slot.id}`}
                                                    onClick={() => void handleAssignSlot(slot)}
                                                >
                                                    {slot.remainingCapacity === 0 ? "Session full" : "Assign session"}
                                                </Button>
                                            </Stack>
                                        </Paper>
                                    ))}
                                </SimpleGrid>
                            )}
                        </Stack>
                    </Paper>
                </Grid.Col>
            </Grid>

            <Paper withBorder p="lg">
                <Stack gap="lg">
                    <Group justify="space-between" align="flex-start" gap="md">
                        <Box>
                            <Text fw={700}>Assigned sessions</Text>
                            <Text size="sm" c="dimmed">
                                Review or remove the sessions currently in this draft.
                            </Text>
                        </Box>
                        <Badge variant="light" color="gray">
                            {schedule.meetings.length} sessions
                        </Badge>
                    </Group>
                    {schedule.meetings.length === 0 ? (
                        <Text size="sm" c="dimmed" ta="center" py="lg">
                            No sessions have been assigned yet.
                        </Text>
                    ) : (
                        <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing="sm">
                            {schedule.meetings.map((meeting, index) => (
                                <Paper key={`${meeting.courseCode}-${meeting.sessionType}-${index}`} withBorder p="sm">
                                    <Group justify="space-between" align="flex-start" wrap="nowrap">
                                        <Box>
                                            <Text size="sm" fw={700}>
                                                {meeting.courseCode} · {meeting.sessionType}
                                            </Text>
                                            <Text size="xs" c="dimmed" mt={3}>
                                                {meeting.day}, {meeting.startTime}–{meeting.endTime}
                                            </Text>
                                            <Text size="xs" c="dimmed">{meeting.location}</Text>
                                        </Box>
                                        <Button
                                            variant="subtle"
                                            color="red"
                                            size="compact-sm"
                                            aria-label={`Remove ${meeting.courseCode} ${meeting.sessionType}`}
                                            leftSection={<IconTrash size={14} />}
                                            onClick={() => requestRemoveSlot(index)}
                                        >
                                            Remove
                                        </Button>
                                    </Group>
                                </Paper>
                            ))}
                        </SimpleGrid>
                    )}
                </Stack>
            </Paper>

            <Paper withBorder p="lg">
                <Stack gap="lg">
                    <Box>
                        <Text fw={700}>Weekly preview</Text>
                        <Text size="sm" c="dimmed">
                            The live timetable reflects every assigned session.
                        </Text>
                    </Box>
                    <WeeklyScheduleCalendar schedule={schedule} showScheduleMetadata={false} />
                </Stack>
            </Paper>

            <Paper withBorder p="lg">
                <Stack gap="md">
                    <Group justify="space-between" align="flex-start" gap="md">
                        <Box>
                            <Text fw={700}>3. Validate the draft</Text>
                            <Text size="sm" c="dimmed">
                                Check the schedule before moving it forward for review.
                            </Text>
                        </Box>
                        <Button
                            leftSection={<IconCheck size={16} />}
                            loading={actionLoading === "validate"}
                            onClick={() => void checkValidation()}
                        >
                            Check schedule
                        </Button>
                    </Group>

                    {validationChecked && validationIssues.length === 0 && (
                        <Alert color="green" title="No validation issues" icon={<IconCheck size={18} />}>
                            This draft is ready for the next step.
                        </Alert>
                    )}
                    {validationIssues.map((issue, index) => (
                        <Alert
                            key={`${issue.type}-${index}`}
                            color="red"
                            title={issue.type}
                            icon={<IconAlertCircle size={18} />}
                        >
                            {issue.message}
                        </Alert>
                    ))}
                </Stack>
            </Paper>

            <Modal
                opened={isRemoving}
                onClose={() => {
                    if (actionLoading !== "remove") {
                        setIsRemoving(false);
                        setSlotToRemove(null);
                    }
                }}
                title="Remove assigned session?"
                closeOnClickOutside={actionLoading !== "remove"}
                closeOnEscape={actionLoading !== "remove"}
            >
                <Stack gap="lg">
                    <Text size="sm">
                        The session will be removed from this draft. You can assign it again later.
                    </Text>
                    <Group justify="flex-end">
                        <Button
                            variant="default"
                            disabled={actionLoading === "remove"}
                            onClick={() => {
                                setIsRemoving(false);
                                setSlotToRemove(null);
                            }}
                        >
                            Keep session
                        </Button>
                        <Button
                            color="red"
                            loading={actionLoading === "remove"}
                            onClick={() => void confirmRemoveSlot()}
                        >
                            Remove session
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
