import { useState } from "react";
import { Group, Text } from "@mantine/core";
import { useInterval } from "@mantine/hooks";
import { IconCalendarEvent } from "@tabler/icons-react";
import { getActiveTerm } from "../../api/terms.ts";
import type { WeeklySchedule } from "../../api/schedules.ts";
import { useLoad } from "../../hooks/useLoad.ts";
import { startOfDay } from "../../utils/format.ts";
import { classesOn, nextClass } from "./nextClass.ts";
import { SLOT_ORDINALS, slotIndexOf } from "./scheduleWeek.ts";

/** One line above a student's final schedule: today's next class, or that there is none. */
export function NextClassLine({ schedule }: { schedule: WeeklySchedule }) {
    const [now, setNow] = useState(() => new Date());
    useInterval(() => setNow(new Date()), 60_000, { autoInvoke: true });

    // Only says when teaching starts and ends, so nothing waits for it.
    const { data: activeTerm } = useLoad(getActiveTerm);
    const term = activeTerm?._id === schedule.term.id ? activeTerm : null;
    // Asked this way round, a term without these dates still counts as teaching.
    const notStarted = term && now < startOfDay(term.teachingStart);
    const ended = term && startOfDay(now) > startOfDay(term.teachingEnd);
    const teaching = !notStarted && !ended;

    const next = teaching ? nextClass(schedule.meetings, now) : null;
    const meeting = next?.daysAway === 0 ? next.meeting : null;
    const isDayOff = classesOn(schedule.meetings, now) === 0;

    return (
        <Group gap={8} wrap="nowrap" className="print-hidden">
            <IconCalendarEvent
                size={22}
                color="var(--mantine-color-brand-6)"
                style={{ flexShrink: 0 }}
                aria-hidden
            />
            <Text fz="md" fw={500}>
                {meeting ? (
                    <>
                        {next?.running ? "Class now: " : "Next class: "}
                        <Text span inherit fw={700} c="brand.7">
                            {meeting.courseName}
                        </Text>
                        {` · ${meeting.location} · ${SLOT_ORDINALS[slotIndexOf(meeting.startTime)]} slot · ${meeting.startTime}–${meeting.endTime}`}
                    </>
                ) : isDayOff ? (
                    "No classes today, enjoy!"
                ) : (
                    "No more classes today, enjoy!"
                )}
            </Text>
        </Group>
    );
}
