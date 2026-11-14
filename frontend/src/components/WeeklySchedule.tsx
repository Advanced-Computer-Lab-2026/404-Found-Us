import { ActionIcon, Badge, Box, Button, Flex, Group, Paper, Stack, Text } from "@mantine/core";
import { IconPencil, IconPlus } from "@tabler/icons-react";
import type {
    MissingSession,
    ScheduleMeeting,
    SessionType,
    WeeklySchedule,
} from "../api/schedules.ts";

const PX_PER_HOUR = 84;

const SESSION_STYLE: Record<SessionType, { bg: string; border: string; label: string }> = {
    lecture: {
        bg: "var(--mantine-color-brand-0)",
        border: "var(--mantine-color-brand-5)",
        label: "Lecture",
    },
    tutorial: {
        bg: "var(--mantine-color-orange-0)",
        border: "var(--mantine-color-orange-5)",
        label: "Tutorial",
    },
    lab: {
        bg: "var(--mantine-color-green-0)",
        border: "var(--mantine-color-green-6)",
        label: "Lab",
    },
};

function minutes(value: string): number {
    const [hours, mins] = value.split(":").map(Number);
    return hours * 60 + mins;
}

function hourLabel(hour: number): string {
    return `${String(hour).padStart(2, "0")}:00`;
}

function layoutMeetings(meetings: ScheduleMeeting[]) {
    const sorted = [...meetings].sort((a, b) => a.startTime.localeCompare(b.startTime));
    const columns: ScheduleMeeting[][] = [];
    const placed: { meeting: ScheduleMeeting; column: number; columnCount: number }[] = [];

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

function bounds(meetings: ScheduleMeeting[]) {
    if (meetings.length === 0) return { start: 8, end: 16 };
    const start = Math.min(
        8,
        Math.floor(Math.min(...meetings.map((m) => minutes(m.startTime))) / 60),
    );
    const end = Math.max(16, Math.ceil(Math.max(...meetings.map((m) => minutes(m.endTime))) / 60));
    return { start, end };
}

export function WeeklyScheduleCalendar({
    schedule,
    onEditMeeting,
    onAssignSession,
}: {
    schedule: WeeklySchedule;
    onEditMeeting?: (index: number, meeting: ScheduleMeeting) => void;
    onAssignSession?: (session: MissingSession) => void;
}) {
    const { start, end } = bounds(schedule.meetings);
    const height = (end - start) * PX_PER_HOUR;
    const hours = Array.from({ length: end - start }, (_, index) => start + index);

    return (
        <Stack gap={16}>
            <Flex justify="space-between" align="flex-end" gap={16} wrap="wrap">
                <Box>
                    <Text fz={18} fw={600}>
                        {schedule.term.name}
                    </Text>
                    <Text fz={13} c="dimmed">
                        {schedule.student.fullName}
                        {schedule.student.studentId ? ` · ${schedule.student.studentId}` : ""}
                        {schedule.student.major ? ` · ${schedule.student.major}` : ""}
                    </Text>
                </Box>
                <Group gap={8}>
                    <Badge
                        color={schedule.status === "processed" ? "green" : "brand"}
                        variant="light"
                    >
                        {schedule.statusLabel}
                    </Badge>
                    <Badge color="gray" variant="light">
                        {schedule.bachelorProjects?.length
                            ? "Bachelor-project semester"
                            : schedule.kind === "standard"
                              ? "Standard schedule"
                              : "Advising schedule"}
                    </Badge>
                    {schedule.readOnly && (
                        <Badge color="orange" variant="light">
                            Read-only
                        </Badge>
                    )}
                </Group>
            </Flex>

            {schedule.readOnly && (
                <Text fz={13} c="dimmed">
                    Administrators can view this schedule and cannot change it.
                </Text>
            )}

            {schedule.bachelorProjects?.map((project) => (
                <Paper key={project.courseCode} withBorder radius="lg" p="lg" bg="brand.0">
                    <Stack gap="sm">
                        <Group justify="space-between">
                            <Text fw={600}>Bachelor project</Text>
                            <Badge variant="light" tt="none">
                                Meetings arranged with instructor
                            </Badge>
                        </Group>
                        <Text fw={600}>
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
            {schedule.projectOnly ? (
                <Paper radius="md" p="lg" bg="gray.0">
                    <Text fw={600}>Project-only semester</Text>
                    <Text size="sm" c="dimmed" mt="xs">
                        There are no accompanying taught courses in this schedule. Project work and
                        instructor meetings are arranged separately; this does not mean every day is
                        a day off.
                    </Text>
                </Paper>
            ) : (
                <>
                    {Boolean(schedule.bachelorProjects?.length) && (
                        <Text fw={600}>Accompanying-course timetable</Text>
                    )}
                    <Group gap={16}>
                        {(Object.keys(SESSION_STYLE) as SessionType[]).map((type) => (
                            <Group key={type} gap={6}>
                                <Box
                                    w={10}
                                    h={10}
                                    style={{
                                        borderRadius: 3,
                                        background: SESSION_STYLE[type].border,
                                    }}
                                />
                                <Text fz={12} c="dimmed">
                                    {SESSION_STYLE[type].label}
                                </Text>
                            </Group>
                        ))}
                    </Group>

                    {schedule.canEdit && (
                        <Text fz={13} c="dimmed">
                            Move a timeslot or assign a missing session to clear conflicts, then
                            mark the draft ready for student review.
                        </Text>
                    )}

                    {schedule.blockingIssues && schedule.blockingIssues.length > 0 && (
                        <Paper radius="md" p={12} bg="orange.0">
                            <Text fz={13} fw={600} mb={4}>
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
                                <Text fz={13} fw={600}>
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

                    <Box style={{ overflowX: "auto" }}>
                        <Box
                            style={{
                                display: "grid",
                                gridTemplateColumns: `72px repeat(${schedule.week.length}, minmax(168px, 1fr))`,
                                minWidth: 72 + schedule.week.length * 168,
                            }}
                        >
                            <Box />
                            {schedule.week.map((day) => (
                                <Stack key={day.day} gap={4} align="center" pb={10}>
                                    <Text fz={14} fw={600}>
                                        {day.day}
                                    </Text>
                                    {day.isDayOff && (
                                        <Badge color="gray" variant="light" size="sm">
                                            {schedule.bachelorProjects?.length
                                                ? "No taught classes"
                                                : "Day off"}
                                        </Badge>
                                    )}
                                </Stack>
                            ))}

                            <Box pos="relative" h={height}>
                                {hours.map((hour, index) => (
                                    <Text
                                        key={hour}
                                        fz={11}
                                        c="dimmed"
                                        pos="absolute"
                                        top={index * PX_PER_HOUR - 7}
                                        right={8}
                                    >
                                        {hourLabel(hour)}
                                    </Text>
                                ))}
                            </Box>

                            {schedule.week.map((day) => {
                                const dayMeetings = schedule.meetings.filter(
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
                                        {hours.map((hour, index) => (
                                            <Box
                                                key={hour}
                                                pos="absolute"
                                                top={index * PX_PER_HOUR}
                                                left={0}
                                                right={0}
                                                h={1}
                                                bg="gray.1"
                                            />
                                        ))}

                                        {day.isDayOff && (
                                            <Flex align="center" justify="center" h="100%">
                                                <Text fz={13} c="dimmed" fw={500}>
                                                    {schedule.bachelorProjects?.length
                                                        ? "No taught classes"
                                                        : "Day off"}
                                                </Text>
                                            </Flex>
                                        )}

                                        {placed.map(({ meeting, column, columnCount }) => {
                                            const style = SESSION_STYLE[meeting.sessionType];
                                            const meetingIndex =
                                                meeting.sourceIndex ??
                                                schedule.meetings.indexOf(meeting);
                                            const top =
                                                ((minutes(meeting.startTime) - start * 60) / 60) *
                                                PX_PER_HOUR;
                                            const blockHeight = Math.max(
                                                ((minutes(meeting.endTime) -
                                                    minutes(meeting.startTime)) /
                                                    60) *
                                                    PX_PER_HOUR -
                                                    4,
                                                56,
                                            );
                                            const width = `calc(${100 / columnCount}% - 8px)`;
                                            const left = `calc(${(100 / columnCount) * column}% + 4px)`;

                                            return (
                                                <Box
                                                    key={`${meeting.courseCode}-${meeting.sessionType}-${meeting.groupNumber}-${meeting.day}-${meeting.startTime}`}
                                                    pos="absolute"
                                                    top={top + 2}
                                                    h={blockHeight}
                                                    style={{
                                                        left,
                                                        width,
                                                        background: style.bg,
                                                        borderLeft: `3px solid ${style.border}`,
                                                        borderRadius: 10,
                                                        padding: "6px 8px",
                                                        overflow: "hidden",
                                                    }}
                                                >
                                                    <Group
                                                        justify="space-between"
                                                        wrap="nowrap"
                                                        gap={4}
                                                    >
                                                        <Text fz={12} fw={600} lh={1.25}>
                                                            {meeting.courseCode}
                                                        </Text>
                                                        {schedule.canEdit && onEditMeeting && (
                                                            <ActionIcon
                                                                size="xs"
                                                                variant="subtle"
                                                                color="gray"
                                                                aria-label={`Edit ${meeting.courseCode} ${meeting.sessionType}`}
                                                                onClick={() =>
                                                                    onEditMeeting(
                                                                        meetingIndex,
                                                                        meeting,
                                                                    )
                                                                }
                                                            >
                                                                <IconPencil size={12} />
                                                            </ActionIcon>
                                                        )}
                                                    </Group>
                                                    <Text fz={11} lh={1.3} lineClamp={2}>
                                                        {meeting.courseName}
                                                    </Text>
                                                    <Text fz={11} c="dimmed" lh={1.3}>
                                                        {style.label} · G{meeting.groupNumber}
                                                    </Text>
                                                    <Text fz={11} lh={1.3}>
                                                        {meeting.startTime}–{meeting.endTime}
                                                    </Text>
                                                    <Text fz={11} fw={500} lh={1.3}>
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
                </>
            )}
        </Stack>
    );
}
