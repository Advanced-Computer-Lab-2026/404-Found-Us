import { Fragment, type CSSProperties } from "react";
import { Box, Text } from "@mantine/core";
import type { ScheduleHistoryMeeting } from "../../api/scheduleHistory.ts";
import { ADVISING_SCHEDULE_SLOTS, findAdvisingScheduleSlot } from "../advisingScheduleSlots.ts";
import { SCHEDULE_SESSION_STYLES } from "../scheduleSessionStyles.ts";
import { ClassDetails } from "./ClassDetails.tsx";
import { formatGroup, weekOf } from "./scheduleWeek.ts";

/** A past week, to look at only: every class fills its cell of a plain grid. */
export function HistoryTimetable({
    meetings,
    highlight,
    preview,
    previous,
    fresh,
    compact = false,
}: {
    meetings: ScheduleHistoryMeeting[];
    /** A class to outline, such as the slot a student asks to leave. */
    highlight?: Pick<ScheduleHistoryMeeting, "courseCode" | "sessionType" | "day" | "startTime">;
    /** A slot that is proposed but not on the schedule yet. It is drawn hatched. */
    preview?: ScheduleHistoryMeeting;
    /** A slot the student was moved away from. It is no longer on the schedule; drawn faded. */
    previous?: ScheduleHistoryMeeting;
    /** A class the student was just moved to, marked as new. */
    fresh?: Pick<ScheduleHistoryMeeting, "courseCode" | "sessionType" | "day" | "startTime">;
    /** Two lines per class (code · type, room); the full name stays in the details on hover. */
    compact?: boolean;
}) {
    // const days = weekOf(preview ? [...meetings, preview] : meetings).map((day) => day.day);
    const extra = [preview, previous].filter((meeting) => meeting !== undefined);
    const days = weekOf([...meetings, ...extra]).map((day) => day.day);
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
                    <div className="history-timetable-head">Day</div>
                    {ADVISING_SCHEDULE_SLOTS.map((slot, index) => (
                        <div key={slot.label} className="history-timetable-head">
                            <Text fz="sm" fw={700} lh={1.1}>
                                {index + 1}
                            </Text>
                            <Text fz={11} c="dimmed" lh={1.2}>
                                {slot.startTime}–{slot.endTime}
                            </Text>
                        </div>
                    ))}
                    {days.map((day) => (
                        <Fragment key={day}>
                            <div className="history-timetable-day">
                                <span className="history-timetable-wide">{day}</span>
                                <span className="history-timetable-narrow">{day.slice(0, 3)}</span>
                            </div>
                            {ADVISING_SCHEDULE_SLOTS.map((slot) => (
                                <div key={slot.label} className="history-timetable-cell">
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
                                                compact={compact}
                                                // mark={
                                                //     highlight &&
                                                //     meeting.courseCode === highlight.courseCode &&
                                                //     meeting.sessionType === highlight.sessionType &&
                                                //     meeting.day === highlight.day &&
                                                //     meeting.startTime === highlight.startTime
                                                //         ? "highlight"
                                                //         : undefined
                                                // }
                                                mark={
                                                    matches(meeting, highlight)
                                                        ? "highlight"
                                                        : matches(meeting, fresh)
                                                          ? "new"
                                                          : undefined
                                                }
                                            />
                                        ))}
                                    {previous &&
                                        previous.day === day &&
                                        previous.startTime === slot.startTime && (
                                            <HistoryClass
                                                meeting={previous}
                                                mark="previous"
                                                compact={compact}
                                            />
                                        )}
                                    {preview &&
                                        preview.day === day &&
                                        preview.startTime === slot.startTime && (
                                            <HistoryClass
                                                meeting={preview}
                                                mark="preview"
                                                compact={compact}
                                            />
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

/** Whether a class is the one a mark points at. */
function matches(
    meeting: ScheduleHistoryMeeting,
    target?: Pick<ScheduleHistoryMeeting, "courseCode" | "sessionType" | "day" | "startTime">,
): boolean {
    return Boolean(
        target &&
            meeting.courseCode === target.courseCode &&
            meeting.sessionType === target.sessionType &&
            meeting.day === target.day &&
            meeting.startTime === target.startTime,
    );
}

const MARK_PREFIX = {
    preview: "Proposed",
    highlight: "Moving from",
    previous: "Previous slot",
    new: "New slot",
} as const;

function HistoryClass({
    meeting,
    mark,
    compact = false,
}: {
    meeting: ScheduleHistoryMeeting;
    // mark?: "highlight" | "preview";
    mark?: keyof typeof MARK_PREFIX;
    compact?: boolean;
}) {
    const style = SCHEDULE_SESSION_STYLES[meeting.sessionType];
    // const prefix =
    //     mark === "preview" ? "Proposed" : mark === "highlight" ? "Moving from" : undefined;
    const prefix = mark ? MARK_PREFIX[mark] : undefined;
    return (
        <ClassDetails meeting={meeting} prefix={prefix}>
            <Box
                className={`history-timetable-class${mark ? ` is-${mark}` : ""}`}
                style={
                    {
                        "--history-class-line": style.border,
                        "--history-class-bg": style.bg,
                    } as CSSProperties
                }
            >
                {/* <Text fz="xs" fw={700} lh={1.2} lineClamp={2} c={style.text}>
                    {meeting.courseName}
                </Text>
                <Text fz="xxs" lh={1.25} truncate>
                    {meeting.courseCode} · {style.label}
                </Text> */}
                {compact ? (
                    <Text fz="xs" fw={700} lh={1.2} truncate c={style.text}>
                        {meeting.courseCode} · {style.label}
                    </Text>
                ) : (
                    <>
                        <Text fz="xs" fw={700} lh={1.2} lineClamp={2} c={style.text}>
                            {meeting.courseName}
                        </Text>
                        <Text fz="xxs" lh={1.25} truncate>
                            {meeting.courseCode} · {style.label}
                        </Text>
                    </>
                )}
                <Text fz="xxs" lh={1.25} c="dimmed" truncate>
                    {meeting.location}
                </Text>
            </Box>
        </ClassDetails>
    );
}
