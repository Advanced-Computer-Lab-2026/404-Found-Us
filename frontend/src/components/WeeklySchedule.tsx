import { BachelorTopicAssignment } from "./BachelorTopicAssignment.tsx";
import type { ReactNode } from "react";
import { ActionIcon, Badge, Box, Button, Flex, Group, Paper, Stack, Text } from "@mantine/core";
import { IconPencil, IconPlus } from "@tabler/icons-react";
import type {
    MissingSession,
    ScheduleMeeting,
    ScheduleWeekDay,
    SessionType,
    WeeklySchedule,
} from "../api/schedules.ts";
import { SCHEDULE_SESSION_STYLES } from "./scheduleSessionStyles.ts";

const HEADER_STYLE = {
    fontFamily: "inherit",
    fontSize: 16,
    fontWeight: 600,
    lineHeight: 1.3,
};
const SLOT_HEIGHT = 90;
const SCHEDULE_SLOTS = [
    { label: "1st", time: "08:15–09:45", start: "08:15", end: "09:45" },
    { label: "2nd", time: "10:00–11:30", start: "10:00", end: "11:30" },
    { label: "3rd", time: "11:45–13:15", start: "11:45", end: "13:15" },
    { label: "4th", time: "13:45–15:15", start: "13:45", end: "15:15" },
    { label: "5th", time: "15:45–17:15", start: "15:45", end: "17:15" },
] as const;

export interface ScheduleCalendarMeeting {
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    groupNumber: string | number;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
}

function minutes(value: string): number {
    const [hours, mins] = value.split(":").map(Number);
    return hours * 60 + mins;
}

function layoutMeetings(meetings: ScheduleCalendarMeeting[]) {
    const sorted = [...meetings].sort((a, b) => a.startTime.localeCompare(b.startTime));
    const columns: ScheduleCalendarMeeting[][] = [];
    const placed: {
        meeting: ScheduleCalendarMeeting;
        column: number;
        columnCount: number;
    }[] = [];

    for (const meeting of sorted) {
        const start = minutes(meeting.startTime);
        let column = columns.findIndex((stack) =>
            stack.every((item) => minutes(item.endTime) <= start),
        );
        if (column === -1) {
            column = columns.length;
            columns.push([]);
        }
        columns[column].push(meeting);
        placed.push({ meeting, column, columnCount: 0 });
    }

    const columnCount = Math.max(columns.length, 1);
    return placed.map((item) => ({ ...item, columnCount }));
}

function formatGroup(groupNumber: string | number): string {
    const group = String(groupNumber);
    return /^g/i.test(group) ? group : `G${group}`;
}

export function WeeklyScheduleGrid({
    week,
    meetings,
    canEdit = false,
    onEditMeeting,
}: {
    week: ScheduleWeekDay[];
    meetings: ScheduleCalendarMeeting[];
    canEdit?: boolean;
    onEditMeeting?: (index: number) => void;
}) {
    const height = SCHEDULE_SLOTS.length * SLOT_HEIGHT;

    function slotPosition(startTime: string) {
        const meetingStart = minutes(startTime);
        const slotIndex = SCHEDULE_SLOTS.findIndex((slot) =>
            meetingStart >= minutes(slot.start) && meetingStart < minutes(slot.end),
        );
        if (slotIndex >= 0) {
            const slot = SCHEDULE_SLOTS[slotIndex];
            const offset =
                ((meetingStart - minutes(slot.start)) /
                    (minutes(slot.end) - minutes(slot.start))) *
                SLOT_HEIGHT;
            return {
                top: slotIndex * SLOT_HEIGHT + Math.max(0, offset) + 4,
                height: SLOT_HEIGHT - 8,
            };
        }

        const fallbackIndex = SCHEDULE_SLOTS.findIndex((slot) =>
            meetingStart < minutes(slot.start),
        );
        const index = fallbackIndex >= 0 ? fallbackIndex : SCHEDULE_SLOTS.length - 1;
        return { top: index * SLOT_HEIGHT + 4, height: SLOT_HEIGHT - 8 };
    }

    return (
        <Stack gap={10}>
            <Group gap={16}>
                {(Object.keys(SCHEDULE_SESSION_STYLES) as SessionType[]).map((type) => (
                    <Group key={type} gap={6}>
                        <Box
                            w={10}
                            h={10}
                            style={{
                                borderRadius: 3,
                                background: SCHEDULE_SESSION_STYLES[type].border,
                            }}
                        />
                        <Text fz={12} c="dimmed">
                            {SCHEDULE_SESSION_STYLES[type].label}
                        </Text>
                    </Group>
                ))}
            </Group>

            <Box style={{ overflowX: "auto" }}>
                <Box
                    style={{
                        display: "grid",
                        gridTemplateColumns: `44px repeat(${week.length}, minmax(0, 1fr))`,
                    }}
                >
                    <Box />
                    {week.map((day) => (
                        <Stack key={day.day} gap={2} align="center" pb={6}>
                            <Text style={HEADER_STYLE}>
                                {day.day}
                            </Text>
                            {day.isDayOff && (
                                <Badge color="gray" variant="light" size="xs">
                                    Day off
                                </Badge>
                            )}
                        </Stack>
                    ))}

                    <Box pos="relative" h={height}>
                        {SCHEDULE_SLOTS.map((slot, index) => (
                            <Stack
                                key={slot.label}
                                gap={2}
                                align="flex-end"
                                pos="absolute"
                                top={index * SLOT_HEIGHT + 10}
                                right={5}
                            >
                                <Text fz={11} fw={700}>
                                    {slot.label}
                                </Text>
                                <Text fz={9} c="dimmed" ta="right">
                                    {slot.time}
                                </Text>
                            </Stack>
                        ))}
                    </Box>

                    {week.map((day) => {
                        const dayMeetings = meetings.filter(
                            (meeting) => meeting.day === day.day,
                        );
                        const placed = layoutMeetings(dayMeetings);

                        return (
                            <Box
                                key={`${day.day}-grid`}
                                pos="relative"
                                h={height}
                                style={{
                                    background: day.isDayOff
                                        ? "var(--mantine-color-gray-0)"
                                        : "white",
                                    borderLeft: "1px solid var(--mantine-color-gray-2)",
                                    borderTop: "1px solid var(--mantine-color-gray-2)",
                                    borderRadius: 12,
                                }}
                            >
                                {SCHEDULE_SLOTS.map((slot, index) => (
                                    <Box
                                        key={slot.label}
                                        pos="absolute"
                                        top={(index + 1) * SLOT_HEIGHT}
                                        left={0}
                                        right={0}
                                        h={1}
                                        bg="gray.1"
                                    />
                                ))}

                                {day.isDayOff && (
                                    <Flex align="center" justify="center" h="100%">
                                        <Text fz={13} c="dimmed" fw={500}>
                                            Day off
                                        </Text>
                                    </Flex>
                                )}

                                {placed.map(({ meeting, column, columnCount }) => {
                                    const style = SCHEDULE_SESSION_STYLES[meeting.sessionType];
                                    const meetingIndex = meetings.indexOf(meeting);
                                    const position = slotPosition(meeting.startTime);
                                    const width = `calc(${100 / columnCount}% - 8px)`;
                                    const left = `calc(${(100 / columnCount) * column}% + 4px)`;

                                    return (
                                        <Box
                                            key={`${meeting.courseCode}-${meeting.sessionType}-${meeting.groupNumber}-${meeting.day}-${meeting.startTime}`}
                                            pos="absolute"
                                            top={position.top}
                                            h={position.height}
                                            style={{
                                                left,
                                                width,
                                                background: style.bg,
                                                borderLeft: `3px solid ${style.border}`,
                                                borderRadius: 10,
                                                padding: "7px 8px",
                                                overflow: "hidden",
                                                boxShadow: "0 4px 10px rgba(15, 23, 42, 0.08)",
                                            }}
                                        >
                                            <Group justify="space-between" wrap="nowrap" gap={4}>
                                                <Text fz={13} fw={700} lh={1.2} lineClamp={1}>
                                                    {meeting.courseCode}
                                                </Text>
                                                {canEdit && onEditMeeting && (
                                                    <ActionIcon
                                                        size="xs"
                                                        variant="subtle"
                                                        color="gray"
                                                        aria-label={`Edit ${meeting.courseCode} ${meeting.sessionType}`}
                                                        onClick={() =>
                                                            onEditMeeting(meetingIndex)
                                                        }
                                                    >
                                                        <IconPencil size={12} />
                                                    </ActionIcon>
                                                )}
                                            </Group>
                                            <Text fz={12} fw={600} lh={1.2} lineClamp={1}>
                                                {meeting.courseName}
                                            </Text>
                                            <Text fz={11} c="dimmed" lh={1.2} lineClamp={1}>
                                                {style.label} · {formatGroup(meeting.groupNumber)}
                                            </Text>
                                            <Text fz={11} lh={1.2}>
                                                {meeting.startTime}–{meeting.endTime}
                                            </Text>
                                            <Text fz={11} fw={500} lh={1.2} lineClamp={1}>
                                                {meeting.location}
                                            </Text>
                                        </Box>
                                    );
                                })}
                            </Box>
                        );
                    })}
                </Box>
            </Box>
        </Stack>
    );
}

export function WeeklyScheduleCalendar({
    schedule,
    onEditMeeting,
    onAssignSession,
    showScheduleMetadata = true,
    headerActions,
}: {
    schedule: WeeklySchedule;
    onEditMeeting?: (index: number, meeting: ScheduleMeeting) => void;
    onAssignSession?: (session: MissingSession) => void;
    showScheduleMetadata?: boolean;
    headerActions?: ReactNode;
}) {
    return (
        <Stack gap={16}>
            {showScheduleMetadata && (
                <Flex justify="space-between" align="flex-end" gap={16} wrap="wrap">
                    <Box>
                        <Text style={HEADER_STYLE}>
                            {schedule.term.name}
                        </Text>
                    </Box>
                    {headerActions && <Box>{headerActions}</Box>}
                </Flex>
            )}

            {schedule.canEdit && (
                <Text fz={13} c="dimmed">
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
                        <Text key={issue} fz={13}>
                            {issue}
                        </Text>
                    ))}
                </Paper>
            )}

            {schedule.missingSessions && schedule.missingSessions.length > 0 && (
                <Paper radius="md" p={12} bg="red.0">
                    <Stack gap={8}>
                        <Text style={HEADER_STYLE}>
                            Missing slots
                        </Text>
                        {schedule.missingSessions.map((slot) => (
                            <Group
                                key={`${slot.courseCode}-${slot.sessionType}`}
                                justify="space-between"
                                wrap="nowrap"
                            >
                                <Text fz={13}>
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
                <Paper key={project.courseCode} withBorder radius="lg" p="lg" bg="brand.0">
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
            {Boolean(schedule.bachelorProjects?.length) && schedule.student.studentId && <BachelorTopicAssignment studentId={schedule.student.studentId} termId={schedule.term.id} showEmpty/>}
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
            />
                </>
            )}
        </Stack>
    );
}
