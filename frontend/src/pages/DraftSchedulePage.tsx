import { useState, useEffect } from "react";
import {
    Container,
    Grid,
    Title,
    Text,
    Card,
    Button,
    Group,
    Stack,
    Divider,
    Badge,
    Alert,
    ScrollArea,
    Modal,
    LoadingOverlay,
} from "@mantine/core";
import { IconTrash, IconRefresh, IconCheck, IconAlertCircle } from "@tabler/icons-react";
import { useParams } from "react-router";
import { getStudentSchedule, type WeeklySchedule } from "../api/schedules";
import { type CourseOfferingSlot } from "../api/offerings";
import { apiRequest } from "../api/client";
import { getAdvisingScheduleDetails } from "../api/advisingSchedules.ts";
import { WeeklyScheduleGrid } from "../components/WeeklySchedule.tsx";
import { LoadingState } from "../components/ui/PageStates.tsx";
import { showError } from "../utils/feedback.ts";
import { Paged } from "../components/ui/Paged.tsx";

interface EligibleCourseResponse {
    courses: any[];
}
interface CourseSlotsResponse {
    slots: CourseOfferingSlot[];
}
interface ScheduleMutationResponse {
    schedule: WeeklySchedule;
}
interface ValidationResponse {
    issues: any[];
}

export default function DraftSchedulePage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [totalCredits, setTotalCredits] = useState(0);
    const [loading, setLoading] = useState(true);
    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
    const [eligibleCourses, setEligibleCourses] = useState<any[]>([]);
    const [selectedCourse, setSelectedCourse] = useState<any>(null);
    const [availableSlots, setAvailableSlots] = useState<CourseOfferingSlot[]>([]);
    const [validationIssues, setValidationIssues] = useState<any[]>([]);
    const [isRemoving, setIsRemoving] = useState(false);
    const [slotToRemove, setSlotToRemove] = useState<number | null>(null);

    useEffect(() => {
        loadInitialData();
    }, [studentId]);

    async function loadInitialData() {
        setLoading(true);
        try {
            const s = await getStudentSchedule(studentId!);
            setSchedule(s);
            const details = await getAdvisingScheduleDetails(studentId!);
            setTotalCredits(details?.creditSummary.selectedHours ?? 0);

            const res = await apiRequest<EligibleCourseResponse>(
                `/schedules/draft/students/${studentId}/eligible-courses`,
            );
            setEligibleCourses(res.courses);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    }

    async function handleSelectCourse(course: any) {
        setSelectedCourse(course);
        try {
            const res = await apiRequest<CourseSlotsResponse>(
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
                tutorialNumber: slot.tutorialNumber ?? Number(slot.groupNumber),
            };
            const updated = await apiRequest<ScheduleMutationResponse>(
                `/schedules/draft/students/${studentId}/assign-slot`,
                {
                    method: "POST",
                    body,
                },
            );
            setSchedule(updated.schedule);
        } catch (e: any) {
            showError("Could not assign the slot", e.message);
        }
    }

    async function handleRemoveSlot(index: number) {
        setIsRemoving(true);
        setSlotToRemove(index);
    }

    async function confirmRemoveSlot() {
        try {
            const updated = await apiRequest<ScheduleMutationResponse>(
                `/schedules/draft/students/${studentId}/remove-slot/${slotToRemove}`,
                {
                    method: "DELETE",
                },
            );
            setSchedule(updated.schedule);
        } catch (e: any) {
            showError("Could not remove the slot", e.message);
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
        } catch (e: any) {
            showError("Could not check the schedule", e.message);
        }
    }

    if (!schedule)
        return (
            <LoadingState variant="schedule" label="Loading draft schedule" />
        );


    return (
        <Container size="xl" py="xl">
            <LoadingOverlay visible={loading} />
            <Stack gap="lg">
                <Group justify="space-between">
                    <Title order={2}>Advising Draft Builder</Title>
                    <Group>
                        <Text size="sm">Total Credits: {totalCredits} / 12</Text>
                        <Button
                            variant="outline"
                            onClick={loadInitialData}
                            leftSection={<IconRefresh size={16} />}
                        >
                            Refresh
                        </Button>
                    </Group>
                </Group>

                <Grid>
                    {/* Left: Course Selection */}
                    <Grid.Col span={{ base: 12, md: 4 }}>
                        <Stack gap="md">
                            <Title order={4}>Eligible courses</Title>
                            <ScrollArea h={600}>
                                <Paged items={eligibleCourses} noun="course">
                                    {(shown) => (
                                        <Stack gap="xs">
                                            {shown.map((course) => (
                                                <Card
                                                    key={course.courseCode}
                                                    withBorder
                                                    style={{
                                                        cursor: "pointer",
                                                        borderColor:
                                                            selectedCourse?.courseCode === course.courseCode
                                                                ? "var(--mantine-color-brand-filled)"
                                                                : undefined,
                                                    }}
                                                    onClick={() => handleSelectCourse(course)}
                                                >
                                                    <Group justify="space-between">
                                                        <Text fw={500}>{course.courseCode}</Text>
                                                        <Badge variant="light">
                                                            {course.creditHours} Cr
                                                        </Badge>
                                                    </Group>
                                                    <Text size="xs" c="dimmed">
                                                        {course.courseName}
                                                    </Text>
                                                </Card>
                                            ))}
                                        </Stack>
                                    )}
                                </Paged>
                            </ScrollArea>
                        </Stack>
                    </Grid.Col>

                    {/* Middle: Slot Selection & Assigned */}
                    <Grid.Col span={{ base: 12, md: 4 }}>
                        <Stack gap="lg">
                            {selectedCourse ? (
                                <>
                                    <Title order={4}>
                                        Available Slots for {selectedCourse.courseCode}
                                    </Title>
                                    <Paged items={availableSlots} noun="slot" resetKey={selectedCourse.courseCode}>
                                        {(shown) => (
                                            <Stack gap="xs">
                                                {shown.map((slot) => (
                                                    <Card key={slot.id} withBorder>
                                                        <Group justify="space-between">
                                                            <Stack gap={0}>
                                                                <Text size="sm" fw={500}>
                                                                    Tutorial{" "}
                                                                    {slot.tutorialNumber ??
                                                                        slot.groupNumber}
                                                                    {slot.lectureGroupNumber
                                                                        ? ` · Lecture Group ${slot.lectureGroupNumber}`
                                                                        : ""}
                                                                </Text>
                                                                <Text size="xs">
                                                                    {slot.day} {slot.startTime}-
                                                                    {slot.endTime} | {slot.room}
                                                                </Text>
                                                                <Text size="xs" c="dimmed">
                                                                    Remaining: {slot.remainingCapacity}
                                                                </Text>
                                                            </Stack>
                                                            <Button
                                                                size="xs"
                                                                disabled={slot.remainingCapacity === 0}
                                                                onClick={() => handleAssignSlot(slot)}
                                                            >
                                                                Assign
                                                            </Button>
                                                        </Group>
                                                    </Card>
                                                ))}
                                            </Stack>
                                        )}
                                    </Paged>
                                </>
                            ) : (
                                <Alert variant="light" color="gray">
                                    Select a course to view slots
                                </Alert>
                            )}

                            <Divider my="sm" />

                            <Title order={4}>Assigned slots</Title>
                            <Stack gap="xs">
                                {schedule.meetings.map((meeting, idx) => (
                                    <Card key={idx} withBorder>
                                        <Group justify="space-between">
                                            <Stack gap={0}>
                                                <Text size="sm" fw={500}>
                                                    {meeting.courseCode} {meeting.sessionType}
                                                </Text>
                                                <Text size="xs">
                                                    {meeting.day} {meeting.startTime}-
                                                    {meeting.endTime}
                                                </Text>
                                            </Stack>
                                            <Group gap="xs">
                                                <Button
                                                    variant="subtle"
                                                    color="gray"
                                                    size="xs"
                                                    onClick={() => {
                                                        // Change slot would open a modal or similar
                                                        // For now, just select the course to change
                                                        handleSelectCourse({
                                                            courseCode: meeting.courseCode,
                                                        });
                                                    }}
                                                >
                                                    Change
                                                </Button>
                                                <Button
                                                    variant="subtle"
                                                    color="red"
                                                    size="xs"
                                                    onClick={() => handleRemoveSlot(idx)}
                                                    leftSection={<IconTrash size={12} />}
                                                >
                                                    Remove
                                                </Button>
                                            </Group>
                                        </Group>
                                    </Card>
                                ))}
                            </Stack>
                        </Stack>
                    </Grid.Col>

                    {/* Right: Preview & Validation */}
                    <Grid.Col span={{ base: 12, md: 4 }}>
                        <Stack gap="lg">
                            <Title order={4}>Weekly preview</Title>
                            <Card withBorder p="xs">
                                <WeeklyScheduleGrid
                                    week={schedule.week}
                                    meetings={schedule.meetings}
                                />
                            </Card>

                            <Divider my="sm" />

                            <Title order={4}>Validation</Title>
                            <Button
                                fullWidth
                                leftSection={<IconCheck size={16} />}
                                onClick={checkValidation}
                            >
                                Check issues
                            </Button>
                            <Stack gap="xs">
                                {validationIssues.map((issue, idx) => (
                                    <Alert
                                        key={idx}
                                        color="red"
                                        variant="light"
                                        title={issue.type}
                                        icon={<IconAlertCircle size={16} />}
                                        opacity={0.8}
                                    >
                                        <Text size="xs">{issue.message}</Text>
                                    </Alert>
                                ))}
                                {validationIssues.length === 0 && !loading && (
                                    <Text size="xs" c="dimmed" ta="center">
                                        No issues checked yet
                                    </Text>
                                )}
                            </Stack>
                        </Stack>
                    </Grid.Col>
                </Grid>

                <Modal
                    opened={isRemoving}
                    onClose={() => setIsRemoving(false)}
                    title="Remove this slot?"
                    centered
                >
                    <Text size="sm" mb="md">
                        Are you sure you want to remove this slot? This action cannot be undone.
                    </Text>
                    <Group justify="flex-end">
                        <Button variant="outline" onClick={() => setIsRemoving(false)}>
                            Cancel
                        </Button>
                        <Button color="red" onClick={confirmRemoveSlot}>
                            Remove
                        </Button>
                    </Group>
                </Modal>
            </Stack>
        </Container>
    );
}
