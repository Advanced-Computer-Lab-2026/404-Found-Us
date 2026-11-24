import { Fragment, type CSSProperties } from "react";
import { Box, Text, Tooltip } from "@mantine/core";
import type { ScheduleHistoryMeeting } from "../../api/scheduleHistory.ts";
import { ADVISING_SCHEDULE_SLOTS, findAdvisingScheduleSlot } from "../advisingScheduleSlots.ts";
import { SCHEDULE_SESSION_STYLES } from "../scheduleSessionStyles.ts";
import { formatGroup, weekOf } from "./scheduleWeek.ts";

/** A past week, to look at only: every class fills its cell of a plain grid. */
export function HistoryTimetable({ meetings }: { meetings: ScheduleHistoryMeeting[] }) {
    const days = weekOf(meetings).map((day) => day.day);
    const inGrid = meetings.filter(
        (meeting) =>
            days.includes(meeting.day) &&
            findAdvisingScheduleSlot(meeting.startTime, meeting.endTime),
    );
    const outsideGrid = meetings.filter((meeting) => !inGrid.includes(meeting));

    return (
        <>
            <div className="history-timetable">
                <div
                    className="history-timetable-grid"
                    style={{ "--history-days": days.length } as CSSProperties}
                >
                    <div className="history-timetable-head">Slot</div>
                    {days.map((day) => (
                        <div key={day} className="history-timetable-head">
                            <span className="history-timetable-wide">{day}</span>
                            <span className="history-timetable-narrow">{day.slice(0, 3)}</span>
                        </div>
                    ))}
                    {ADVISING_SCHEDULE_SLOTS.map((slot, index) => (
                        <Fragment key={slot.label}>
                            <div className="history-timetable-slot">
                                <Text fz="md" fw={700} lh={1.1}>
                                    {index + 1}
                                </Text>
                                <Text
                                    className="history-timetable-wide"
                                    fz={11}
                                    c="dimmed"
                                    style={{ whiteSpace: "nowrap" }}
                                >
                                    {slot.startTime}–{slot.endTime}
                                </Text>
                            </div>
                            {days.map((day) => (
                                <div key={day} className="history-timetable-cell">
                                    {inGrid
                                        .filter(
                                            (meeting) =>
                                                meeting.day === day &&
                                                meeting.startTime === slot.startTime,
                                        )
                                        .map((meeting) => (
                                            <HistoryClass
                                                key={`${meeting.courseCode}-${meeting.sessionType}-${meeting.groupNumber}`}
                                                meeting={meeting}
                                            />
                                        ))}
                                </div>
                            ))}
                        </Fragment>
                    ))}
                </div>
            </div>
            {outsideGrid.length > 0 && (
                <Text fz="xs" c="dimmed" mt={6}>
                    Outside the standard slots:{" "}
                    {outsideGrid
                        .map(
                            (meeting) =>
                                `${meeting.courseCode} ${SCHEDULE_SESSION_STYLES[meeting.sessionType].label} ${formatGroup(meeting.groupNumber)} (${meeting.day} ${meeting.startTime}–${meeting.endTime}, ${meeting.location})`,
                        )
                        .join(", ")}
                </Text>
            )}
        </>
    );
}

function HistoryClass({ meeting }: { meeting: ScheduleHistoryMeeting }) {
    const style = SCHEDULE_SESSION_STYLES[meeting.sessionType];
    return (
        <Tooltip
            label={`${meeting.courseName} · ${style.label} ${formatGroup(meeting.groupNumber)} · ${meeting.location}`}
            withArrow
        >
            <Box
                className="history-timetable-class"
                style={
                    {
                        "--history-class-line": style.border,
                        "--history-class-bg": style.bg,
                    } as CSSProperties
                }
            >
                <Text fz="xs" fw={700} lh={1.25} truncate c={style.text}>
                    {meeting.courseCode}
                </Text>
                <Text fz="xxs" lh={1.25} truncate>
                    {style.label} · {formatGroup(meeting.groupNumber)}
                </Text>
                <Text fz="xxs" lh={1.25} c="dimmed" truncate>
                    {meeting.location}
                </Text>
            </Box>
        </Tooltip>
    );
}
