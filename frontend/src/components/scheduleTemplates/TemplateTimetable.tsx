import { WeeklyScheduleGrid } from "../WeeklySchedule.tsx";
import { weekOf } from "../schedule/scheduleWeek.ts";
import type { TemplateDetails } from "./templateDetails.ts";

/** The week a template gives its group, with clashing sessions marked. */
export function TemplateTimetable({
    details,
}: {
    details: Pick<TemplateDetails, "meetings" | "conflictSlotIds">;
}) {
    return (
        <WeeklyScheduleGrid
            week={weekOf(details.meetings)}
            meetings={details.meetings}
            cardState={(meeting) =>
                details.conflictSlotIds.has(meeting.slotId)
                    ? { note: { text: "Overlaps", color: "red" } }
                    : {}
            }
        />
    );
}
