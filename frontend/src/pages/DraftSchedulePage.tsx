import { useCallback, useState, useEffect } from "react";
import { Alert, Badge, Button, Grid, Group, Modal, ScrollArea, Stack, Text } from "@mantine/core";
import {
    IconTrash,
    IconRefresh,
    IconCheck,
    IconAlertCircle,
    IconBooks,
    IconListCheck,
} from "@tabler/icons-react";
import { useParams } from "react-router";
import { getStudentSchedule, type WeeklySchedule } from "../api/schedules";
import { type CourseOfferingSlot } from "../api/offerings";
import { apiRequest } from "../api/client";
import { BackNavigation } from "../components/BackNavigation.tsx";
import { WeeklyScheduleGrid } from "../components/WeeklySchedule.tsx";
import {
    EmptyState,
    ErrorState,
    LoadingState,
    PageStack,
    Panel,
    RecordRow,
    StatStrip,
} from "../components/ui/index.tsx";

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

export default function DraftSchedulePage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [loading, setLoading] = useState(true);
    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
    const [eligibleCourses, setEligibleCourses] = useState<EligibleCourse[]>([]);
    const [selectedCourse, setSelectedCourse] = useState<EligibleCourse | null>(null);
    const [availableSlots, setAvailableSlots] = useState<CourseOfferingSlot[]>([]);
    const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([]);
    const [isRemoving, setIsRemoving] = useState(false);
    const [slotToRemove, setSlotToRemove] = useState<number | null>(null);

    const loadInitialData = useCallback(async () => {
        if (!studentId) return;
        await Promise.resolve();
        setLoading(true);
        try {
            const s = await getStudentSchedule(studentId);
            setSchedule(s);

            const res = await apiRequest<EligibleCoursesResponse>(
                `/schedules/draft/students/${studentId}/eligible-courses`,
            );
            setEligibleCourses(res.courses);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    }, [studentId]);

    useEffect(() => {
        const timer = window.setTimeout(() => void loadInitialData(), 0);
        return () => window.clearTimeout(timer);
    }, [loadInitialData]);

    async function handleSelectCourse(course: EligibleCourse) {
        setSelectedCourse(course);
        try {
            const res = await apiRequest<SlotsResponse>(
                `/schedules/draft/students/${studentId}/course-slots/${course.courseCode}`,
            );
            setAvailableSlots(res.slots);
        } catch (e) {
            console.error(e);
        }
    }

    async function handleAssignSlot(slot: CourseOfferingSlot) {
        try {
            const body = {
                courseCode: selectedCourse?.courseCode,
                slotId: slot.id,
                sessionType: slot.type.toLowerCase(),
                groupNumber: slot.groupNumber,
                day: slot.day,
                startTime: slot.startTime,
                endTime: slot.endTime,
                room: slot.room,
            };
            const updated = await apiRequest<ScheduleResponse>(
                `/schedules/draft/students/${studentId}/assign-slot`,
                {
                    method: "POST",
                    body,
                },
            );
            setSchedule(updated.schedule);
        } catch (e: unknown) {
            alert(e instanceof Error ? e.message : "Error assigning slot");
        }
    }

    async function handleRemoveSlot(index: number) {
        setIsRemoving(true);
        setSlotToRemove(index);
    }

    async function confirmRemoveSlot() {
        try {
            const updated = await apiRequest<ScheduleResponse>(
                `/schedules/draft/students/${studentId}/remove-slot/${slotToRemove}`,
                {
                    method: "DELETE",
                },
            );
            setSchedule(updated.schedule);
        } catch (e: unknown) {
            alert(e instanceof Error ? e.message : "Error removing slot");
        } finally {
            setIsRemoving(false);
            setSlotToRemove(null);
        }
    }

    async function checkValidation() {
        try {
            const res = await apiRequest<ValidationResponse>(
                `/schedules/draft/students/${studentId}/validate`,
            );
            setValidationIssues(res.issues);
        } catch (e: unknown) {
            alert(e instanceof Error ? e.message : "Error validating");
        }
    }

    if (!schedule) {
        return (
            <PageStack>
                <BackNavigation to={`/advising-students/${studentId}`} />
                <Panel>
                    {loading ? (
                        <LoadingState label="Loading draft schedule…" />
                    ) : (
                        <ErrorState
                            message="We couldn't load this draft schedule."
                            onRetry={() => void loadInitialData()}
                        />
                    )}
                </Panel>
            </PageStack>
        );
    }

    const registeredCourseCount = new Set(schedule.meetings.map((meeting) => meeting.courseCode))
        .size;

    return (
        <PageStack>
            <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                <BackNavigation to={`/advising-students/${studentId}`} />
                <Button
                    variant="default"
                    loading={loading}
                    onClick={() => void loadInitialData()}
                    leftSection={<IconRefresh size={16} />}
                >
                    Refresh
                </Button>
            </Group>

            <StatStrip
                items={[
                    { label: "Registered courses", value: registeredCourseCount, tone: "brand" },
                    { label: "Assigned slots", value: schedule.meetings.length, tone: "green" },
                    { label: "Eligible courses", value: eligibleCourses.length, tone: "gray" },
                ]}
            />

            <Grid gap={16}>
                {/* Left: Course Selection */}
                <Grid.Col span={{ base: 12, md: 4 }}>
                    <Panel title="Eligible courses" h="100%">
                        {eligibleCourses.length === 0 ? (
                            <EmptyState icon={IconBooks} title="No eligible courses" />
                        ) : (
                            <ScrollArea.Autosize mah={600} offsetScrollbars>
                                <Stack gap={8}>
                                    {eligibleCourses.map((course) => (
                                        <RecordRow
                                            key={course.courseCode}
                                            selected={
                                                selectedCourse?.courseCode === course.courseCode
                                            }
                                            onClick={() => void handleSelectCourse(course)}
                                        >
                                            <Group justify="space-between" wrap="nowrap" gap={8}>
                                                <Text fz={14} fw={650}>
                                                    {course.courseCode}
                                                </Text>
                                                <Badge variant="light" color="brand">
                                                    {course.creditHours} Cr
                                                </Badge>
                                            </Group>
                                            <Text fz={12} c="var(--app-text-muted)">
                                                {course.courseName}
                                            </Text>
                                        </RecordRow>
                                    ))}
                                </Stack>
                            </ScrollArea.Autosize>
                        )}
                    </Panel>
                </Grid.Col>

                {/* Middle: Slot Selection & Assigned */}
                <Grid.Col span={{ base: 12, md: 4 }}>
                    <Stack gap={16}>
                        <Panel
                            title={
                                selectedCourse
                                    ? `Available slots for ${selectedCourse.courseCode}`
                                    : "Available slots"
                            }
                        >
                            {selectedCourse ? (
                                availableSlots.length === 0 ? (
                                    <EmptyState title="No slots available for this course" />
                                ) : (
                                    <Stack gap={8}>
                                        {availableSlots.map((slot) => (
                                            <RecordRow key={slot.id}>
                                                <Group
                                                    justify="space-between"
                                                    wrap="nowrap"
                                                    gap={8}
                                                >
                                                    <Stack gap={0} miw={0}>
                                                        <Text fz={13} fw={650}>
                                                            {slot.type} - Group {slot.groupNumber}
                                                        </Text>
                                                        <Text fz={12}>
                                                            {slot.day} {slot.startTime}-
                                                            {slot.endTime} | {slot.room}
                                                        </Text>
                                                        <Text fz={12} c="var(--app-text-muted)">
                                                            Remaining: {slot.remainingCapacity}
                                                        </Text>
                                                    </Stack>
                                                    <Button
                                                        size="xs"
                                                        variant="light"
                                                        disabled={slot.remainingCapacity === 0}
                                                        onClick={() => void handleAssignSlot(slot)}
                                                    >
                                                        Assign
                                                    </Button>
                                                </Group>
                                            </RecordRow>
                                        ))}
                                    </Stack>
                                )
                            ) : (
                                <EmptyState
                                    icon={IconListCheck}
                                    title="Select a course to view slots"
                                />
                            )}
                        </Panel>

                        <Panel title="Assigned slots">
                            {schedule.meetings.length === 0 ? (
                                <EmptyState title="No slots assigned yet" />
                            ) : (
                                <Stack gap={8}>
                                    {schedule.meetings.map((meeting, idx) => (
                                        <RecordRow key={idx}>
                                            <Group justify="space-between" wrap="nowrap" gap={8}>
                                                <Stack gap={0} miw={0}>
                                                    <Text fz={13} fw={650}>
                                                        {meeting.courseCode} {meeting.sessionType}
                                                    </Text>
                                                    <Text fz={12} c="var(--app-text-muted)">
                                                        {meeting.day} {meeting.startTime}-
                                                        {meeting.endTime}
                                                    </Text>
                                                </Stack>
                                                <Group gap="xs" wrap="nowrap">
                                                    <Button
                                                        variant="subtle"
                                                        color="gray"
                                                        size="xs"
                                                        onClick={() => {
                                                            const course = eligibleCourses.find(
                                                                (entry) =>
                                                                    entry.courseCode ===
                                                                    meeting.courseCode,
                                                            );
                                                            if (course)
                                                                void handleSelectCourse(course);
                                                        }}
                                                    >
                                                        Change
                                                    </Button>
                                                    <Button
                                                        variant="subtle"
                                                        color="red"
                                                        size="xs"
                                                        onClick={() => void handleRemoveSlot(idx)}
                                                        leftSection={<IconTrash size={12} />}
                                                    >
                                                        Remove
                                                    </Button>
                                                </Group>
                                            </Group>
                                        </RecordRow>
                                    ))}
                                </Stack>
                            )}
                        </Panel>
                    </Stack>
                </Grid.Col>

                {/* Right: Validation */}
                <Grid.Col span={{ base: 12, md: 4 }}>
                    <Panel
                        title="Validation"
                        description="Check the draft for conflicts and missing sessions."
                        h="100%"
                    >
                        <Stack gap={12}>
                            <Button
                                variant="filled"
                                color="brand"
                                fullWidth
                                leftSection={<IconCheck size={16} />}
                                onClick={() => void checkValidation()}
                            >
                                Check Issues
                            </Button>
                            {validationIssues.map((issue, idx) => (
                                <Alert
                                    key={idx}
                                    color="red"
                                    variant="light"
                                    title={issue.type}
                                    icon={<IconAlertCircle size={16} />}
                                >
                                    <Text fz={13}>{issue.message}</Text>
                                </Alert>
                            ))}
                            {validationIssues.length === 0 && !loading && (
                                <Text fz={13} c="var(--app-text-muted)" ta="center">
                                    No issues checked yet
                                </Text>
                            )}
                        </Stack>
                    </Panel>
                </Grid.Col>
            </Grid>

            <Panel title="Weekly preview" description="The draft schedule as it stands.">
                <WeeklyScheduleGrid week={schedule.week} meetings={schedule.meetings} />
            </Panel>

            <Modal opened={isRemoving} onClose={() => setIsRemoving(false)} title="Confirm Removal">
                <Text size="sm" mb="md">
                    Are you sure you want to remove this slot? This action cannot be undone.
                </Text>
                <Group justify="flex-end">
                    <Button variant="default" onClick={() => setIsRemoving(false)}>
                        Cancel
                    </Button>
                    <Button color="red" onClick={() => void confirmRemoveSlot()}>
                        Remove
                    </Button>
                </Group>
            </Modal>
        </PageStack>
    );
}
