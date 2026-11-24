import { BachelorTopicAssignment } from "./BachelorTopicAssignment.tsx";
import type { ReactNode } from "react";
import { ActionIcon, Badge, Box, Button, Flex, Group, Paper, Stack, Text } from "@mantine/core";
import { IconPencil, IconPlus } from "@tabler/icons-react";
import type {
    MissingSession,
    ScheduleMeeting,
    ScheduleWeekDay,
    WeeklySchedule,
} from "../api/schedules.ts";
import {
    ScheduleCard,
    type ScheduleCardMeeting,
    type ScheduleCardState,
} from "./schedule/ScheduleCard.tsx";
import { ScheduleGrid, ScheduleLegend } from "./schedule/ScheduleGrid.tsx";
import { slotIndexOf } from "./schedule/scheduleWeek.ts";

const HEADER_STYLE = {
    fontFamily: "inherit",
    fontSize: 16,
    fontWeight: 600,
    lineHeight: 1.3,
};

export interface ScheduleCalendarMeeting extends ScheduleCardMeeting {
    day: string;
}

/** A student's week, read-only or with whatever controls the screen adds to its classes. */
export function WeeklyScheduleGrid<Meeting extends ScheduleCalendarMeeting>({
    week,
    meetings,
    canEdit = false,
    onEditMeeting,
    cardState,
    legend,
}: {
    week: ScheduleWeekDay[];
    meetings: Meeting[];
    canEdit?: boolean;
    onEditMeeting?: (index: number) => void;
    cardState?: (meeting: Meeting) => ScheduleCardState;
    legend?: boolean;
}) {
    return (
        <ScheduleGrid
            legend={legend}
            week={week}
            renderCell={(day, slotIndex) =>
                meetings.map((meeting, index) =>
                    meeting.day === day && slotIndexOf(meeting.startTime) === slotIndex ? (
                        <ScheduleCard
                            key={`${meeting.courseCode}-${meeting.sessionType}-${meeting.groupNumber}-${meeting.startTime}-${index}`}
                            meeting={meeting}
                            action={
                                canEdit && onEditMeeting ? (
                                    <ActionIcon
                                        size="xs"
                                        variant="subtle"
                                        color="gray"
                                        aria-label={`Edit ${meeting.courseCode} ${meeting.sessionType}`}
                                        onClick={() => onEditMeeting(index)}
                                    >
                                        <IconPencil size={12} />
                                    </ActionIcon>
                                ) : undefined
                            }
                            {...cardState?.(meeting)}
                        />
                    ) : null,
                )
            }
        />
    );
}

export function WeeklyScheduleCalendar({
    schedule,
    onEditMeeting,
    onAssignSession,
    showScheduleMetadata = true,
    headerActions,
    cardState,
}: {
    schedule: WeeklySchedule;
    onEditMeeting?: (index: number, meeting: ScheduleMeeting) => void;
    onAssignSession?: (session: MissingSession) => void;
    showScheduleMetadata?: boolean;
    headerActions?: ReactNode;
    cardState?: (meeting: ScheduleMeeting) => ScheduleCardState;
}) {
    return (
        <Stack gap={12}>
            {showScheduleMetadata && (
                <Flex justify="space-between" align="center" gap={16} wrap="wrap">
                    <Group gap={20}>
                        <Text style={HEADER_STYLE}>{schedule.term.name}</Text>
                        {!schedule.projectOnly && <ScheduleLegend />}
                    </Group>
                    {headerActions && <Box>{headerActions}</Box>}
                </Flex>
            )}

            {schedule.canEdit && (
                <Text fz="xs" c="dimmed">
                    Move a timeslot or assign a missing session to clear conflicts, then mark the
                    draft ready for student review.
                </Text>
            )}

            {schedule.blockingIssues && schedule.blockingIssues.length > 0 && (
                <Paper radius="md" p={12} bg="orange.0">
                    <Text style={HEADER_STYLE} mb={4}>
                        Blocking issues
                    </Text>
                    {schedule.blockingIssues.map((issue) => (
                        <Text key={issue} fz="xs">
                            {issue}
                        </Text>
                    ))}
                </Paper>
            )}

            {schedule.missingSessions && schedule.missingSessions.length > 0 && (
                <Paper radius="md" p={12} bg="red.0">
                    <Stack gap={8}>
                        <Text style={HEADER_STYLE}>Missing slots</Text>
                        {schedule.missingSessions.map((slot) => (
                            <Group
                                key={`${slot.courseCode}-${slot.sessionType}`}
                                justify="space-between"
                                wrap="nowrap"
                            >
                                <Text fz="xs">
                                    {slot.courseCode} {slot.sessionType}: {slot.assigned} of{" "}
                                    {slot.required} assigned
                                </Text>
                                {schedule.canEdit && onAssignSession && (
                                    <Button
                                        size="xs"
                                        variant="light"
                                        leftSection={<IconPlus size={14} />}
                                        onClick={() => onAssignSession(slot)}
                                    >
                                        Assign
                                    </Button>
                                )}
                            </Group>
                        ))}
                    </Stack>
                </Paper>
            )}

            {schedule.bachelorProjects?.map((project) => (
                <Paper key={project.courseCode} withBorder p="lg" bg="brand.0">
                    <Stack gap="sm">
                        <Group justify="space-between">
                            <Text style={HEADER_STYLE}>Bachelor project</Text>
                            <Badge variant="light" tt="none">
                                Meetings arranged with instructor
                            </Badge>
                        </Group>
                        <Text style={HEADER_STYLE}>
                            {project.courseCode} · {project.courseName}
                        </Text>
                        <Text size="sm">
                            {project.creditHours} credit hours · {project.season}
                        </Text>
                        <Text size="sm">
                            Arrange your project meetings and work plan directly with your
                            instructor.
                        </Text>
                        {project.instructors.length ? (
                            <Stack gap={4}>
                                {project.instructors.map((person) => (
                                    <Text size="sm" key={person.email}>
                                        {person.fullName} · {person.email}
                                    </Text>
                                ))}
                            </Stack>
                        ) : (
                            <Text size="sm" c="dimmed">
                                No project instructor is listed yet. Contact your coordinator for
                                the assignment.
                            </Text>
                        )}
                    </Stack>
                </Paper>
            ))}
            {Boolean(schedule.bachelorProjects?.length) && schedule.student.studentId && (
                <BachelorTopicAssignment
                    studentId={schedule.student.studentId}
                    termId={schedule.term.id}
                    showEmpty
                />
            )}
            {schedule.projectOnly ? (
                <Paper radius="md" p="lg" bg="gray.0">
                    <Text style={HEADER_STYLE}>Project-only semester</Text>
                    <Text size="sm" c="dimmed" mt="xs">
                        There are no accompanying taught courses in this schedule. Project work and
                        instructor meetings are arranged separately; this does not mean every day is
                        a day off.
                    </Text>
                </Paper>
            ) : (
                <>
                    {Boolean(schedule.bachelorProjects?.length) && (
                        <Text style={HEADER_STYLE}>Accompanying-course timetable</Text>
                    )}
                    <WeeklyScheduleGrid
                        legend={!showScheduleMetadata}
                        week={schedule.week}
                        meetings={schedule.meetings}
                        canEdit={schedule.canEdit}
                        onEditMeeting={
                            onEditMeeting
                                ? (index) => {
                                      const meeting = schedule.meetings[index];
                                      if (meeting) onEditMeeting(index, meeting);
                                  }
                                : undefined
                        }
                        cardState={cardState}
                    />
                </>
            )}
        </Stack>
    );
}
