import { Stack, Text } from "@mantine/core";
import { useParams } from "react-router";
import { getMySchedule, type WeeklySchedule } from "../api/schedules.ts";
import { getEligibleSwapGroups, getOpenSwapRequests } from "../api/swaps.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { ScheduleComparison } from "../components/ScheduleComparison.tsx";
import type { ScheduleCalendarMeeting } from "../components/WeeklySchedule.tsx";
import { EmptyState, ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";

interface Comparison {
    mySchedule: WeeklySchedule;
    myGroup: string | null;
    /** Missing when it can no longer be swapped with. */
    other?: { group: string; meetings: ScheduleCalendarMeeting[] };
    /** Req 36: for an open request, the groups its student would accept. */
    desiredGroups?: string[];
}

/** "4", "4 or 6", "4, 1 or 6": the groups as a choice. */
function groupChoice(groups: string[]): string {
    if (groups.length <= 1) return groups[0] ?? "—";
    return `${groups.slice(0, -1).join(", ")} or ${groups[groups.length - 1]}`;
}

/** Req 34: an eligible group's complete week. */
async function loadGroup(studyGroup: string): Promise<Comparison> {
    const [swaps, mySchedule] = await Promise.all([getEligibleSwapGroups(), getMySchedule()]);
    const group = swaps.groups.find((item) => item.studyGroup === studyGroup);
    return {
        mySchedule,
        myGroup: swaps.currentStudyGroup,
        other: group && {
            group: group.studyGroup,
            meetings: group.week.flatMap((day) => day.sessions),
        },
    };
}

/** Req 36: the complete schedule of the student behind an open request. */
async function loadRequest(id: string): Promise<Comparison> {
    const [{ requests }, mySchedule] = await Promise.all([getOpenSwapRequests(), getMySchedule()]);
    const request = requests.find((item) => item.id === id);
    return {
        mySchedule,
        myGroup: null,
        other: request && { group: request.currentGroup, meetings: request.schedule.meetings },
        desiredGroups: request?.desiredGroups,
    };
}

/** A student's schedule beside the one they could swap to. */
export function SwapComparisonPage({ of }: { of: "group" | "request" }) {
    const { user } = useAuth();
    const { id = "" } = useParams();
    const { data, error, reload } = useLoad(
        () => (of === "group" ? loadGroup(id) : loadRequest(id)),
        `${of}:${id}`,
        { fallback: "The schedules could not be loaded." },
    );

    if (user?.role !== "Normal Student") {
        return <NoAccess text="Only normal students can compare schedules for a swap." />;
    }

    return (
        <Stack gap={16} style={{ flex: 1 }}>
            <AppHeader title="Compare schedules" />
            {error && <ErrorState message={error} onRetry={reload} />}
            {!data && !error && <LoadingState variant="schedule" />}
            {data &&
                (data.other ? (
                    <>
                        {/* Req 36: the requester's desired group options, shown here
                            with their complete schedule rather than on the list's card. */}
                        {data.desiredGroups && data.desiredGroups.length > 0 && (
                            <Text fz="sm" c="dimmed">
                                The student in Group {data.other.group} wants Group{" "}
                                {groupChoice(data.desiredGroups)}.
                            </Text>
                        )}
                        <ScheduleComparison
                            mySchedule={data.mySchedule}
                            myGroup={data.myGroup}
                            group={data.other.group}
                            meetings={data.other.meetings}
                        />
                    </>
                ) : (
                    <EmptyState
                        framed
                        title="This schedule can't be compared any more"
                        text="It is no longer available for a swap."
                    />
                ))}
        </Stack>
    );
}
