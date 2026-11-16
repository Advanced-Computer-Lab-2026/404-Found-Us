import { ActionIcon, Alert, Badge, Box, Button, Flex, Group, Stack, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconPencil, IconPlus } from "@tabler/icons-react";
import type {
    MissingSession,
    ScheduleMeeting,
    ScheduleWeekDay,
    SessionType,
    WeeklySchedule,
} from "../api/schedules.ts";
import { ADVISING_SCHEDULE_SLOTS } from "./advisingScheduleSlots.ts";

/*
 * Session tones come from tokens so blocks stay legible in light and dark:
 * a tinted fill mixed into the surface, a hairline edge, and a solid dot.
 */
const SESSION_STYLE: Record<SessionType, { bg: string; edge: string; dot: string; label: string }> = {
    lecture: {
        bg: "color-mix(in srgb, var(--accent-500) 12%, var(--app-surface))",
        edge: "color-mix(in srgb, var(--accent-500) 38%, var(--app-surface))",
        dot: "var(--accent-500)",
        label: "Lecture",
    },
    tutorial: {
        bg: "color-mix(in srgb, var(--mantine-color-orange-6) 12%, var(--app-surface))",
        edge: "color-mix(in srgb, var(--mantine-color-orange-6) 38%, var(--app-surface))",
        dot: "var(--mantine-color-orange-6)",
        label: "Tutorial",
    },
    lab: {
        bg: "color-mix(in srgb, var(--mantine-color-green-6) 12%, var(--app-surface))",
        edge: "color-mix(in srgb, var(--mantine-color-green-6) 38%, var(--app-surface))",
        dot: "var(--mantine-color-green-6)",
        label: "Lab",
    },
};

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

/** One timetable row: a university teaching slot, or an off-grid time a meeting uses. */
interface SlotRow {
    key: string;
    number: string | null;
    startTime: string;
    endTime: string;
}

function formatGroup(groupNumber: string | number): string {
    const group = String(groupNumber);
    return /^g/i.test(group) ? group : `G${group}`;
}

function rowKey(startTime: string, endTime: string) {
    return `${startTime}-${endTime}`;
}

/** The five teaching slots, plus a row for any meeting held outside them. */
function slotRows(meetings: ScheduleCalendarMeeting[]): SlotRow[] {
    const rows = new Map<string, SlotRow>();
    for (const slot of ADVISING_SCHEDULE_SLOTS) {
        rows.set(rowKey(slot.startTime, slot.endTime), {
            key: rowKey(slot.startTime, slot.endTime),
            number: slot.label.replace("Slot ", ""),
            startTime: slot.startTime,
            endTime: slot.endTime,
        });
    }
    for (const meeting of meetings) {
        const key = rowKey(meeting.startTime, meeting.endTime);
        if (!rows.has(key)) {
            rows.set(key, { key, number: null, startTime: meeting.startTime, endTime: meeting.endTime });
        }
    }
    return [...rows.values()].sort((a, b) => a.startTime.localeCompare(b.startTime));
}

function SessionCard({
    meeting,
    onEdit,
}: {
    meeting: ScheduleCalendarMeeting;
    onEdit?: () => void;
}) {
    const style = SESSION_STYLE[meeting.sessionType];
    return (
        <Box
            className="slot-session"
            style={{ background: style.bg, borderColor: style.edge }}
        >
            <Group justify="space-between" wrap="nowrap" gap={4} align="flex-start">
                <Text className="slot-session-code">{meeting.courseCode}</Text>
                {onEdit && (
                    <ActionIcon
                        size="xs"
                        variant="subtle"
                        color="gray"
                        aria-label={`Edit ${meeting.courseCode} ${meeting.sessionType}`}
                        onClick={onEdit}
                    >
                        <IconPencil size={12} />
                    </ActionIcon>
                )}
            </Group>
            <Text className="slot-session-name">{meeting.courseName}</Text>
            <Text className="slot-session-meta">
                {style.label} · {formatGroup(meeting.groupNumber)} · {meeting.location}
            </Text>
        </Box>
    );
}

function Legend() {
    return (
        <Group gap={16}>
            {(Object.keys(SESSION_STYLE) as SessionType[]).map((type) => (
                <Group key={type} gap={6}>
                    <Box w={10} h={10} style={{ borderRadius: 3, background: SESSION_STYLE[type].dot }} />
                    <Text fz={12} c="var(--app-text-muted)">
                        {SESSION_STYLE[type].label}
                    </Text>
                </Group>
            ))}
        </Group>
    );
}

/**
 * Weekly timetable laid out on the university's teaching slots: one row per
 * slot, one column per teaching day. The whole week fits the panel width, and
 * every session shows its full code, name, type, group, and room.
 */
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
    const compact = useMediaQuery("(max-width: 48em)");
    const rows = slotRows(meetings);
    const editFor = (meeting: ScheduleCalendarMeeting) =>
        canEdit && onEditMeeting ? () => onEditMeeting(meetings.indexOf(meeting)) : undefined;
    const sessionsAt = (day: string, row: SlotRow) =>
        meetings.filter(
            (meeting) =>
                meeting.day === day && rowKey(meeting.startTime, meeting.endTime) === row.key,
        );

    if (compact) {
        return (
            <Stack gap={16}>
                <Legend />
                {week.map((day) => {
                    const dayRows = rows
                        .map((row) => ({ row, sessions: sessionsAt(day.day, row) }))
                        .filter((entry) => entry.sessions.length > 0);
                    return (
                        <Box key={day.day}>
                            <Group gap={8} mb={6}>
                                <Text fz={14} fw={650}>
                                    {day.day}
                                </Text>
                                {day.isDayOff && (
                                    <Badge color="gray" variant="light" size="sm">
                                        Day off
                                    </Badge>
                                )}
                            </Group>
                            {dayRows.length === 0 ? (
                                <Text fz={13} c="var(--app-text-muted)">
                                    No sessions
                                </Text>
                            ) : (
                                <Stack gap={6}>
                                    {dayRows.map(({ row, sessions }) => (
                                        <Group key={row.key} gap={10} align="stretch" wrap="nowrap">
                                            <Box className="slot-rowhead is-inline">
                                                {row.number && <Text className="slot-number">{row.number}</Text>}
                                                <Text className="slot-time">
                                                    {row.startTime}–{row.endTime}
                                                </Text>
                                            </Box>
                                            <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
                                                {sessions.map((meeting) => (
                                                    <SessionCard
                                                        key={`${meeting.courseCode}-${meeting.sessionType}-${meeting.groupNumber}`}
                                                        meeting={meeting}
                                                        onEdit={editFor(meeting)}
                                                    />
                                                ))}
                                            </Stack>
                                        </Group>
                                    ))}
                                </Stack>
                            )}
                        </Box>
                    );
                })}
            </Stack>
        );
    }

    return (
        <Stack gap={16}>
            <Legend />
            <Box className="slot-grid-frame">
                <Box
                    className="slot-grid"
                    style={{ gridTemplateColumns: `84px repeat(${week.length}, minmax(0, 1fr))` }}
                >
                    <Box className="slot-head">
                        <Text className="slot-head-text">Slot</Text>
                    </Box>
                    {week.map((day) => (
                        <Box key={day.day} className="slot-head">
                            <Text className="slot-head-text">{day.day}</Text>
                            {day.isDayOff && (
                                <Badge color="gray" variant="light" size="xs" mt={2}>
                                    Day off
                                </Badge>
                            )}
                        </Box>
                    ))}

                    {rows.flatMap((row) => [
                        <Box key={`${row.key}-head`} className="slot-rowhead">
                            {row.number && <Text className="slot-number">{row.number}</Text>}
                            <Text className="slot-time">
                                {row.startTime} – {row.endTime}
                            </Text>
                        </Box>,
                        ...week.map((day) => (
                            <Box
                                key={`${row.key}-${day.day}`}
                                className="slot-cell"
                                data-day-off={day.isDayOff || undefined}
                            >
                                {sessionsAt(day.day, row).map((meeting) => (
                                    <SessionCard
                                        key={`${meeting.courseCode}-${meeting.sessionType}-${meeting.groupNumber}`}
                                        meeting={meeting}
                                        onEdit={editFor(meeting)}
                                    />
                                ))}
                            </Box>
                        )),
                    ])}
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
}: {
    schedule: WeeklySchedule;
    onEditMeeting?: (index: number, meeting: ScheduleMeeting) => void;
    onAssignSession?: (session: MissingSession) => void;
    showScheduleMetadata?: boolean;
}) {
    return (
        <Stack gap={16}>
            <Flex justify="space-between" align="flex-end" gap={16} wrap="wrap">
                <Box>
                    <Text fz={16} fw={650}>
                        {schedule.term.name}
                    </Text>
                    <Text fz={13} c="var(--app-text-muted)">
                        {schedule.student.fullName}
                        {schedule.student.studentId ? ` · ${schedule.student.studentId}` : ""}
                        {schedule.student.major ? ` · ${schedule.student.major}` : ""}
                    </Text>
                </Box>
                {(showScheduleMetadata || schedule.readOnly) && (
                    <Group gap={8}>
                        {showScheduleMetadata && (
                            <>
                                <Badge
                                    color={schedule.status === "processed" ? "green" : "brand"}
                                    variant="light"
                                >
                                    {schedule.statusLabel}
                                </Badge>
                                <Badge color="gray" variant="light">
                                    {schedule.kind === "standard"
                                        ? "Standard schedule"
                                        : "Advising schedule"}
                                </Badge>
                            </>
                        )}
                        {schedule.readOnly && (
                            <Badge color="orange" variant="light">
                                Read-only
                            </Badge>
                        )}
                    </Group>
                )}
            </Flex>

            {schedule.readOnly && (
                <Text fz={13} c="var(--app-text-muted)">
                    Administrators can view this schedule and cannot change it.
                </Text>
            )}

            {schedule.canEdit && (
                <Text fz={13} c="var(--app-text-muted)">
                    Move a timeslot or assign a missing session to clear conflicts, then mark the
                    draft ready for student review.
                </Text>
            )}

            {schedule.blockingIssues && schedule.blockingIssues.length > 0 && (
                <Alert color="orange" variant="light" title="Blocking issues">
                    <Stack gap={2}>
                        {schedule.blockingIssues.map((issue) => (
                            <Text key={issue} fz={13}>
                                {issue}
                            </Text>
                        ))}
                    </Stack>
                </Alert>
            )}

            {schedule.missingSessions && schedule.missingSessions.length > 0 && (
                <Alert color="red" variant="light" title="Missing slots">
                    <Stack gap={8}>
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
                </Alert>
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
        </Stack>
    );
}
