import type { ReactElement } from "react";
import { Tooltip } from "@mantine/core";
import { classDetailLines, type ClassDetailsMeeting } from "./classDetailLines.ts";

/** Shows the rest of a class while it is hovered, focused or touched. */
export function ClassDetails({
    meeting,
    prefix,
    lines = classDetailLines(meeting),
    disabled,
    children,
}: {
    meeting: ClassDetailsMeeting;
    /** A line above the details, such as "Moving from". */
    prefix?: string;
    /** In place of the usual ones, when the card already shows those. */
    lines?: string[];
    disabled?: boolean;
    children: ReactElement;
}) {
    return (
        <Tooltip
            withArrow
            openDelay={150}
            disabled={disabled}
            events={{ hover: true, focus: true, touch: true }}
            label={[prefix, ...lines].filter(Boolean).map((line) => (
                <div key={line}>{line}</div>
            ))}
        >
            {children}
        </Tooltip>
    );
}
