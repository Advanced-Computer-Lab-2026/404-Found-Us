import { Group, Paper, Text } from "@mantine/core";
import type { WeeklySchedule } from "../api/schedules.ts";
import { WeeklyScheduleGrid, type ScheduleCalendarMeeting } from "./WeeklySchedule.tsx";
import { weekOf } from "./schedule/scheduleWeek.ts";

function Week({ title, meetings }: { title: string; meetings: ScheduleCalendarMeeting[] }) {
    return (
        <Paper p={20} style={{ flex: "1 1 520px", minWidth: 0 }}>
            <Text fw={600} mb="sm">
                {title}
            </Text>
            <WeeklyScheduleGrid
                week={weekOf(meetings)}
                meetings={meetings}
                cardState={() => ({ brief: true })}
            />
        </Paper>
    );
}

/** The student's own week next to the one they could swap to. */
export function ScheduleComparison({
    mySchedule,
    myGroup,
    group,
    meetings,
}: {
    mySchedule: WeeklySchedule;
    myGroup: string | null;
    group: string;
    meetings: ScheduleCalendarMeeting[];
}) {
    return (
        <Group align="stretch" gap="lg" wrap="wrap">
            <Week
                title={`My schedule${myGroup ? ` · Group ${myGroup}` : ""}`}
                meetings={mySchedule.meetings}
            />
            <Week title={`Group ${group}`} meetings={meetings} />
        </Group>
    );
}
