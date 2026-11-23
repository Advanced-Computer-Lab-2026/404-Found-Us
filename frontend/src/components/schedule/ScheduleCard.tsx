import type { CSSProperties, ReactNode } from "react";
import { Group, Text } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import type { SessionType } from "../../api/schedules.ts";
import { SCHEDULE_SESSION_STYLES } from "../scheduleSessionStyles.ts";
import { formatGroup } from "./scheduleWeek.ts";

export interface ScheduleCardMeeting {
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    groupNumber: string | number;
    startTime: string;
    endTime: string;
    location: string;
    instructor?: string | null;
}

/** What a screen can add to a class on the timetable. None of it changes the card's shape. */
export interface ScheduleCardState {
    /** Makes the whole card a button. */
    onClick?: () => void;
    ariaLabel?: string;
    ariaPressed?: boolean;
    ariaExpanded?: boolean;
    disabled?: boolean;
    selected?: boolean;
    dimmed?: boolean;
    /** A choice that is not on the schedule yet. */
    option?: boolean;
    /** A short line at the bottom, such as "Change pending" or "4 seats left". */
    note?: { text: string; color: string };
    /** A small control in the top corner, such as Edit. Not for a card that is a button. */
    action?: ReactNode;
}

/** One class on a timetable, the same for every role and screen. */
export function ScheduleCard({
    meeting,
    onClick,
    ariaLabel,
    ariaPressed,
    ariaExpanded,
    disabled,
    selected,
    dimmed,
    option,
    note,
    action,
}: { meeting: ScheduleCardMeeting } & ScheduleCardState) {
    const style = SCHEDULE_SESSION_STYLES[meeting.sessionType];
    const shell = {
        className: "schedule-card",
        style: {
            "--schedule-card-bg": style.bg,
            "--schedule-card-border": style.border,
        } as CSSProperties,
        title: [meeting.courseName, meeting.location, meeting.instructor]
            .filter(Boolean)
            .join(" · "),
        "data-selected": selected || undefined,
        "data-dimmed": dimmed || undefined,
        "data-option": option || undefined,
    };

    const content = (
        <>
            <Group component="span" justify="space-between" wrap="nowrap" gap={4}>
                <Text component="span" className="schedule-card-line" fz={13} fw={700}>
                    {meeting.courseCode}
                </Text>
                {selected && <IconCheck size={14} stroke={3} color={style.text} aria-hidden />}
                {action}
            </Group>
            <Text component="span" className="schedule-card-line" fz={12} fw={600}>
                {meeting.courseName}
            </Text>
            <Text component="span" className="schedule-card-line" fz={12} c="dimmed">
                {style.label} · {formatGroup(meeting.groupNumber)}
            </Text>
            <Text component="span" className="schedule-card-line" fz={12}>
                {meeting.startTime}–{meeting.endTime}
            </Text>
            <Text component="span" className="schedule-card-line" fz={12} fw={500}>
                {meeting.location}
            </Text>
            {note && (
                <Text
                    component="span"
                    className="schedule-card-line"
                    fz={12}
                    fw={700}
                    c={note.color}
                >
                    {note.text}
                </Text>
            )}
        </>
    );

    if (!onClick) return <div {...shell}>{content}</div>;

    return (
        <button
            {...shell}
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={ariaLabel}
            aria-pressed={ariaPressed}
            aria-expanded={ariaExpanded}
        >
            {content}
        </button>
    );
}
