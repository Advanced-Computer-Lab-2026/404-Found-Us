import type { CSSProperties, ReactNode } from "react";
import { Group, Text, VisuallyHidden } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import type { SessionType } from "../../api/schedules.ts";
import { SCHEDULE_SESSION_STYLES } from "../scheduleSessionStyles.ts";
import { ClassDetails } from "./ClassDetails.tsx";
import { classDetailLines } from "./classDetailLines.ts";
import { findAdvisingScheduleSlot } from "../advisingScheduleSlots.ts";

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
    /** Only the course name and its instructor, as when comparing two weeks. */
    brief?: boolean;
}

/**
 * One class on a timetable, the same for every role and screen (Req 31): the course
 * name and code, the kind of session and where it is. The rest shows on hover, and on paper.
 */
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
    brief,
}: { meeting: ScheduleCardMeeting } & ScheduleCardState) {
    const style = SCHEDULE_SESSION_STYLES[meeting.sessionType];
    const group = classDetailLines({ groupNumber: meeting.groupNumber }).join("");
    /** What the card leaves out, for its hover and for screen readers. */
    const hidden = brief
        ? [`${meeting.courseCode} · ${style.label}`, meeting.location, group].filter(Boolean)
        : classDetailLines(meeting);
    const shell = {
        className: "schedule-card",
        style: {
            "--schedule-card-bg": style.bg,
            "--schedule-card-border": style.border,
        } as CSSProperties,
        "data-selected": selected || undefined,
        "data-dimmed": dimmed || undefined,
        "data-option": option || undefined,
    };

    const content = (
        <>
            <Group
                component="span"
                justify="space-between"
                align="flex-start"
                wrap="nowrap"
                gap={4}
            >
                <Text
                    component="span"
                    className="schedule-card-line schedule-card-name"
                    fz="var(--schedule-title)"
                    fw={700}
                >
                    {meeting.courseName}
                </Text>
                {selected && <IconCheck size={14} stroke={3} color={style.text} aria-hidden />}
                {action}
            </Group>
            {brief ? (
                <Text
                    component="span"
                    className="schedule-card-line schedule-card-name"
                    fz="var(--schedule-text)"
                    c="dimmed"
                >
                    {meeting.instructor ?? "Instructor not assigned"}
                </Text>
            ) : (
                <>
                    <Text
                        component="span"
                        className="schedule-card-line"
                        fz="var(--schedule-text)"
                        c="dimmed"
                    >
                        {meeting.courseCode} · {style.label}
                    </Text>
                    <Text
                        component="span"
                        className="schedule-card-line"
                        fz="var(--schedule-text)"
                        fw={600}
                    >
                        {meeting.location}
                    </Text>
                </>
            )}
            <Text
                component="span"
                className="schedule-card-line schedule-print-only"
                fz="var(--schedule-text)"
                c="dimmed"
                aria-hidden
            >
                {hidden.join(" · ")}
            </Text>
            <VisuallyHidden>{hidden.join(", ")}</VisuallyHidden>
            {/* The column already says when, unless this class keeps other hours. */}
            {!findAdvisingScheduleSlot(meeting.startTime, meeting.endTime) && (
                <Text component="span" className="schedule-card-line" fz="var(--schedule-text)">
                    {meeting.startTime}–{meeting.endTime}
                </Text>
            )}
            {note && (
                <Text
                    component="span"
                    className="schedule-card-line"
                    fz="var(--schedule-text)"
                    fw={700}
                    c={note.color}
                >
                    {note.text}
                </Text>
            )}
        </>
    );

    const card = onClick ? (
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
    ) : (
        <div {...shell}>{content}</div>
    );

    return (
        <ClassDetails meeting={meeting} lines={hidden} disabled={ariaExpanded}>
            {card}
        </ClassDetails>
    );
}
