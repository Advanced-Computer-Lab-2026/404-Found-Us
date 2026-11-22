import { Accordion, Badge, Box, Button, Group, Paper, Stack, Text } from "@mantine/core";
import { IconMapPin, IconUser } from "@tabler/icons-react";
import type { EligibleGroup, GroupSession, GroupWeekDay } from "../api/swaps.ts";
import type { WeeklySchedule } from "../api/schedules.ts";
import { WeeklyScheduleGrid, type ScheduleCalendarMeeting } from "./WeeklySchedule.tsx";
import { SCHEDULE_SESSION_STYLES } from "./scheduleSessionStyles.ts";

function SessionBlock({ session }: { session: GroupSession }) {
    const style = SCHEDULE_SESSION_STYLES[session.sessionType];

    return (
        <Box
            style={{
                background: style.bg,
                borderLeft: `3px solid ${style.border}`,
                borderRadius: 8,
                padding: "8px 10px",
            }}
        >
            <Text fz={12} fw={700} lh={1.3}>
                {session.courseCode}
            </Text>
            <Text fz={11} c="dimmed" lh={1.3} lineClamp={2}>
                {session.courseName}
            </Text>
            <Text fz={11} fw={600} lh={1.4} mt={2}>
                {style.label}
                {session.tutorialNumber
                    ? ` · Tutorial ${session.tutorialNumber} (Lecture Group ${session.lectureGroupNumber})`
                    : session.lectureGroupNumber
                      ? ` · Lecture Group ${session.lectureGroupNumber}`
                      : session.groupNumber && session.groupNumber !== "shared"
                        ? ` · Group ${session.groupNumber}`
                        : ""}
            </Text>
            <Text fz={11} lh={1.4}>
                {session.startTime} – {session.endTime}
            </Text>
            <Group gap={4} wrap="nowrap">
                <IconMapPin size={11} color="var(--mantine-color-gray-6)" />
                <Text fz={11} lh={1.4}>
                    {session.location}
                </Text>
            </Group>
            {session.instructor && (
                <Group gap={4} wrap="nowrap">
                    <IconUser size={11} color="var(--mantine-color-gray-6)" />
                    <Text fz={11} c="dimmed" lh={1.4} lineClamp={1}>
                        {session.instructor}
                    </Text>
                </Group>
            )}
        </Box>
    );
}

function DayColumn({ day }: { day: GroupWeekDay }) {
    return (
        <Stack gap={8} style={{ minWidth: 0 }}>
            <Box
                style={{
                    borderBottom: "1px solid var(--mantine-color-gray-2)",
                    paddingBottom: 6,
                }}
            >
                <Text fz={13} fw={600} ta="center">
                    {day.day}
                </Text>
            </Box>

            {day.isDayOff ? (
                <Box
                    style={{
                        background: "var(--mantine-color-gray-0)",
                        borderRadius: 8,
                        padding: "12px 8px",
                    }}
                >
                    <Text fz={11} c="dimmed" ta="center">
                        Day off
                    </Text>
                </Box>
            ) : (
                day.sessions.map((session) => (
                    <SessionBlock
                        key={`${session.courseCode}-${session.sessionType}-${session.startTime}`}
                        session={session}
                    />
                ))
            )}
        </Stack>
    );
}

function plural(count: number, noun: string): string {
    return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** One eligible destination group: its identity, capacity, and full week. */
export function SwapGroupCard({
    group,
    currentSchedule,
    currentStudyGroup,
    selected,
    selecting,
    deadlinePassed = false,
    onToggle,
}: {
    group: EligibleGroup;
    currentSchedule: WeeklySchedule;
    currentStudyGroup: string | null;
    selected: boolean;
    selecting?: boolean;
    deadlinePassed?: boolean;
    onToggle: () => void;
}) {
    const { lecture, tutorial, lab } = group.sessionCounts;
    const currentMeetings: ScheduleCalendarMeeting[] = currentSchedule.meetings.map((meeting) => ({
        courseCode: meeting.courseCode,
        courseName: meeting.courseName,
        sessionType: meeting.sessionType,
        groupNumber: meeting.groupNumber,
        day: meeting.day,
        startTime: meeting.startTime,
        endTime: meeting.endTime,
        location: meeting.location,
    }));
    const destinationMeetings: ScheduleCalendarMeeting[] = group.week.flatMap((day) =>
        day.sessions.map((session) => ({
            courseCode: session.courseCode,
            courseName: session.courseName,
            sessionType: session.sessionType,
            groupNumber: session.groupNumber,
            day: session.day,
            startTime: session.startTime,
            endTime: session.endTime,
            location: session.location,
        })),
    );

    return (
        <Paper radius="xl" p={24} withBorder>
            <Stack gap={18}>
                <Group justify="space-between" align="flex-start" wrap="wrap" gap={12}>
                    <Box>
                        <Group gap={10} align="center">
                            <Text fz={20} fw={700}>
                                Group {group.studyGroup}
                            </Text>
                            <Badge variant="light" color="gray">
                                {group.major} · Semester {group.semester}
                            </Badge>
                        </Group>
                        <Text fz={13} c="dimmed" mt={4}>
                            {plural(lecture, "lecture")} · {plural(tutorial, "tutorial")} ·{" "}
                            {plural(lab, "lab")}
                            {group.daysOff.length > 0 && ` · Days off: ${group.daysOff.join(", ")}`}
                        </Text>
                    </Box>

                    <Group gap={10}>
                        <Badge
                            size="lg"
                            variant="light"
                            color={group.seatsAvailable > 5 ? "green" : "orange"}
                        >
                            {plural(group.seatsAvailable, "seat")} left
                        </Badge>
                        <Button
                            color="brand"
                            variant={selected ? "light" : "filled"}
                            loading={selecting}
                            disabled={!group.hasSpace || deadlinePassed}
                            onClick={onToggle}
                        >
                            {selected
                                ? "Selected"
                                : deadlinePassed
                                  ? "Swap deadline passed"
                                  : "Select group"}
                        </Button>
                    </Group>
                </Group>

                <Group gap={6}>
                    {group.courseCodes.map((courseCode) => (
                        <Badge key={courseCode} variant="outline" color="brand" radius="sm">
                            {courseCode}
                        </Badge>
                    ))}
                </Group>

                {selected ? (
                    <Group align="flex-start" gap="lg" wrap="wrap">
                        <Box style={{ flex: "1 1 520px", minWidth: 0 }}>
                            <Text fw={600} fz={14} mb="sm">
                                Your current schedule · Group {currentStudyGroup ?? "—"}
                            </Text>
                            <WeeklyScheduleGrid
                                week={currentSchedule.week}
                                meetings={currentMeetings}
                            />
                        </Box>
                        <Box style={{ flex: "1 1 520px", minWidth: 0 }}>
                            <Text fw={600} fz={14} mb="sm">
                                Destination schedule · Group {group.studyGroup}
                            </Text>
                            <WeeklyScheduleGrid
                                week={group.week.map(({ day, isDayOff }) => ({ day, isDayOff }))}
                                meetings={destinationMeetings}
                            />
                        </Box>
                    </Group>
                ) : (
                    <Accordion variant="contained" radius="md">
                        <Accordion.Item value={group.studyGroup}>
                            <Accordion.Control>
                                Preview destination timetable
                            </Accordion.Control>
                            <Accordion.Panel>
                                <Box style={{ overflowX: "auto" }}>
                                    <Box
                                        style={{
                                            display: "grid",
                                            gridTemplateColumns: `repeat(${group.week.length}, minmax(150px, 1fr))`,
                                            gap: 12,
                                            minWidth: group.week.length * 150,
                                        }}
                                    >
                                        {group.week.map((day) => (
                                            <DayColumn key={day.day} day={day} />
                                        ))}
                                    </Box>
                                </Box>
                            </Accordion.Panel>
                        </Accordion.Item>
                    </Accordion>
                )}
            </Stack>
        </Paper>
    );
}
