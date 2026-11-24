import { useState, type ReactNode } from "react";
import { Box, Group, Paper, Text, ThemeIcon } from "@mantine/core";
import { useInterval } from "@mantine/hooks";
import { IconCalendarEvent } from "@tabler/icons-react";
import { getActiveTerm } from "../../api/terms.ts";
import type { WeeklySchedule } from "../../api/schedules.ts";
import { useLoad } from "../../hooks/useLoad.ts";
import { formatDate, startOfDay } from "../../utils/format.ts";
import { SCHEDULE_SESSION_STYLES } from "../scheduleSessionStyles.ts";
import { classesOn, nextClass } from "./nextClass.ts";
import { formatGroup } from "./scheduleWeek.ts";

function whenLabel(daysAway: number, day: string, running: boolean): string {
    if (running) return "Now";
    if (daysAway === 0) return "Today";
    if (daysAway === 1) return "Tomorrow";
    return daysAway === 7 ? `Next ${day}` : day;
}

/**
 * The first thing on a student's final schedule: their next class and where it
 * is. Outside the teaching period it says when classes start or that they ended.
 */
export function NextClassCard({
    schedule,
    aside,
}: {
    schedule: WeeklySchedule;
    /** Shown on the right, such as the swap deadline and its button. */
    aside?: ReactNode;
}) {
    const [now, setNow] = useState(() => new Date());
    useInterval(() => setNow(new Date()), 60_000, { autoInvoke: true });

    // Only says when teaching starts and ends, so nothing waits for it.
    const { data: activeTerm } = useLoad(getActiveTerm);
    const term = activeTerm?._id === schedule.term.id ? activeTerm : null;
    const notStarted = term && now < startOfDay(term.teachingStart);
    const ended = term && startOfDay(now) > startOfDay(term.teachingEnd);

    const next = nextClass(schedule.meetings, now);
    if (!next && !aside) return null;

    const today = classesOn(schedule.meetings, now);
    let label = "Next class";
    let title = "No classes on your timetable";
    let detail: string | null = null;

    if (notStarted) {
        label = schedule.term.name;
        title = `Classes start on ${formatDate(term.teachingStart)}`;
    } else if (ended) {
        label = schedule.term.name;
        title = "Teaching has ended for this term";
    } else if (next) {
        const { meeting, daysAway, running } = next;
        label = `${running ? "Happening now" : "Next class"} · ${
            today === 0 ? "no classes today" : `${today} today`
        }`;
        title = `${meeting.courseCode} ${meeting.courseName}`;
        detail = [
            `${whenLabel(daysAway, meeting.day, running)} ${meeting.startTime}–${meeting.endTime}`,
            meeting.location,
            `${SCHEDULE_SESSION_STYLES[meeting.sessionType].label} ${formatGroup(meeting.groupNumber)}`,
        ].join(" · ");
    }

    return (
        <Paper px={20} py={10} className="print-hidden">
            <Group justify="space-between" gap={24}>
                <Group gap={16} wrap="nowrap">
                    <ThemeIcon size={40} radius="md" variant="light" aria-hidden>
                        <IconCalendarEvent size={20} />
                    </ThemeIcon>
                    <Box>
                        <Text fz="xs" c="dimmed">
                            {label}
                        </Text>
                        <Group gap={12} align="baseline">
                            <Text fz="md" fw={700} lh={1.3}>
                                {title}
                            </Text>
                            {detail && <Text fz="sm">{detail}</Text>}
                        </Group>
                    </Box>
                </Group>
                {aside}
            </Group>
        </Paper>
    );
}
