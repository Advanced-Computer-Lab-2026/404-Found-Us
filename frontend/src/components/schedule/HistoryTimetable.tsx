import { Fragment, type CSSProperties } from "react";
import { Box, Text, Tooltip } from "@mantine/core";
import type { ScheduleHistoryMeeting } from "../../api/scheduleHistory.ts";
import { ADVISING_SCHEDULE_SLOTS, findAdvisingScheduleSlot } from "../advisingScheduleSlots.ts";
import { SCHEDULE_SESSION_STYLES } from "../scheduleSessionStyles.ts";
import { formatGroup, weekOf } from "./scheduleWeek.ts";

/** A past week, to look at only: every class fills its cell of a plain grid. */
export function HistoryTimetable({
    meetings,
    highlight,
    preview,
}: {
    meetings: ScheduleHistoryMeeting[];
    /** A class to outline, such as the slot a student asks to leave. */
    highlight?: Pick<ScheduleHistoryMeeting, "courseCode" | "sessionType" | "day" | "startTime">;
    /** A slot that is proposed but not on the schedule yet. It is drawn hatched. */
    preview?: ScheduleHistoryMeeting;
}) {
    const days = weekOf(preview ? [...meetings, preview] : meetings).map((day) => day.day);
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
                                                mark={
                                                    highlight &&
                                                    meeting.courseCode === highlight.courseCode &&
                                                    meeting.sessionType === highlight.sessionType &&
                                                    meeting.day === highlight.day &&
                                                    meeting.startTime === highlight.startTime
                                                        ? "highlight"
                                                        : undefined
                                                }
                                            />
                                        ))}
                                    {preview &&
                                        preview.day === day &&
                                        preview.startTime === slot.startTime && (
                                            <HistoryClass meeting={preview} mark="preview" />
                                        )}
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

function HistoryClass({
    meeting,
    mark,
}: {
    meeting: ScheduleHistoryMeeting;
    mark?: "highlight" | "preview";
}) {
    const style = SCHEDULE_SESSION_STYLES[meeting.sessionType];
    const prefix = mark === "preview" ? "Proposed: " : mark === "highlight" ? "Moving from: " : "";
    return (
        <Tooltip
            label={`${prefix}${meeting.courseName} · ${style.label} ${formatGroup(meeting.groupNumber)} · ${meeting.location}`}
            withArrow
        >
            <Box
                className={`history-timetable-class${mark ? ` is-${mark}` : ""}`}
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
