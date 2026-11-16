import { useEffect, useState } from "react";
import { Alert, Badge, Button, Group, Stack, Text } from "@mantine/core";
import { IconCalendarOff, IconInfoCircle, IconSend } from "@tabler/icons-react";
import { SwapGroupCard } from "../components/SwapGroupCard.tsx";
import { WeeklyScheduleCalendar } from "../components/WeeklySchedule.tsx";
import {
    EmptyState,
    ErrorState,
    Field,
    LoadingState,
    PageStack,
    Panel,
} from "../components/ui/index.tsx";
import { ApiError } from "../api/client.ts";
import { getMySchedule, type WeeklySchedule } from "../api/schedules.ts";
import {
    getEligibleSwapGroups,
    requestScheduleSwap,
    type EligibleGroupsResponse,
    type SwapRequest,
} from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

function formatDeadline(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

function CurrentRegistration({ data }: { data: EligibleGroupsResponse }) {
    const deadline = data.swapDeadline ?? data.term?.swapDeadline ?? null;

    return (
        <Panel
            title="Your current registration"
            description={`${data.term?.name ?? "Current term"}${
                data.currentStudyGroup ? ` · Group ${data.currentStudyGroup}` : ""
            }`}
            actions={
                <Group gap={8}>
                    {deadline && (
                        <Badge
                            size="lg"
                            variant="light"
                            color={data.swapDeadlinePassed ? "red" : "green"}
                        >
                            Swap deadline: {formatDeadline(deadline)}
                        </Badge>
                    )}
                    <Badge size="lg" variant="light" color="brand">
                        {data.groups.length} eligible{" "}
                        {data.groups.length === 1 ? "group" : "groups"}
                    </Badge>
                </Group>
            }
        >
            <Stack gap={14}>
                <Field label="Your registered courses">
                    <Group gap={6}>
                        {data.registeredCourseCodes.map((courseCode) => (
                            <Badge key={courseCode} variant="light" color="gray">
                                {courseCode}
                            </Badge>
                        ))}
                    </Group>
                </Field>

                {data.swapDeadlinePassed && (
                    <Alert color="red" icon={<IconInfoCircle size={18} />}>
                        The whole-schedule swap deadline
                        {deadline ? ` (${formatDeadline(deadline)})` : ""} has passed for this
                        academic term. You can still view eligible destination schedules, but swap
                        requests are now closed.
                    </Alert>
                )}
            </Stack>
        </Panel>
    );
}

export function SwapSchedulePage() {
    const { user } = useAuth();
    const [data, setData] = useState<EligibleGroupsResponse | null>(null);
    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [unavailable, setUnavailable] = useState<string | null>(null);
    const [openRequest, setOpenRequest] = useState<SwapRequest | null>(null);
    const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (user?.role !== "Normal Student") return;
        let cancelled = false;

        Promise.all([getEligibleSwapGroups(), getMySchedule()])
            .then(([groupsResult, scheduleResult]) => {
                if (cancelled) return;
                if (scheduleResult.kind !== "standard" || scheduleResult.status !== "processed") {
                    setUnavailable(
                        "A processed standard schedule is required before requesting a swap.",
                    );
                    return;
                }
                setData(groupsResult);
                setSchedule(scheduleResult);
                setOpenRequest(groupsResult.openRequest);
                setSelectedGroups(
                    groupsResult.openRequest?.desiredGroups ??
                        (groupsResult.openRequest?.toGroup
                            ? [groupsResult.openRequest.toGroup]
                            : []),
                );
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
                    setUnavailable(err.message);
                } else {
                    setError(errorMessage(err));
                }
            });

        return () => {
            cancelled = true;
        };
    }, [user?.role]);

    function toggleGroup(studyGroup: string) {
        setSelectedGroups((current) =>
            current.includes(studyGroup)
                ? current.filter((group) => group !== studyGroup)
                : [...current, studyGroup],
        );
    }

    async function handleSubmit() {
        if (!data || selectedGroups.length === 0) return;
        if (data.swapDeadlinePassed) {
            setError("The schedule swap deadline has passed for normal students");
            return;
        }

        setSubmitting(true);
        setError(null);
        try {
            const result = await requestScheduleSwap(selectedGroups);
            setOpenRequest(result.request);
            setSelectedGroups(result.request.desiredGroups);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSubmitting(false);
        }
    }

    if (user?.role !== "Normal Student") {
        return (
            <PageStack>
                <ErrorState message="Only authenticated normal students can submit swap requests." />
            </PageStack>
        );
    }

    return (
        <PageStack>
            {error && <ErrorState message={error} />}

            {unavailable && (
                <EmptyState
                    icon={IconCalendarOff}
                    title="Swap unavailable"
                    description={unavailable}
                />
            )}

            {!data && !error && !unavailable && <LoadingState />}

            {data && schedule && (
                <>
                    <CurrentRegistration data={data} />

                    <Panel title="Your schedule">
                        <WeeklyScheduleCalendar schedule={schedule} showScheduleMetadata={false} />
                    </Panel>

                    {openRequest && (
                        <Alert color="brand">
                            You already have an open request from group {openRequest.fromGroup} for{" "}
                            {openRequest.desiredGroups?.join(", ") || openRequest.toGroup}. Change
                            the selection below and submit to update that request.
                        </Alert>
                    )}

                    {data.groups.length === 0 ? (
                        <EmptyState
                            icon={IconCalendarOff}
                            title="No eligible groups for a whole-schedule swap"
                            description={`${
                                data.emptyReason ??
                                "No standard group this term is registered for exactly your set of courses."
                            } A group is only eligible when its courses match yours exactly. If you need a different timetable, ask your academic advisor about a single-session swap instead.`}
                        />
                    ) : (
                        <Stack gap={16}>
                            <Text fz={14} c="dimmed">
                                Select one or more destination groups. Every option is checked
                                against the existing swap eligibility rules.
                            </Text>
                            {data.groups.map((group) => (
                                <SwapGroupCard
                                    key={`${group.major}-${group.semester}-${group.studyGroup}`}
                                    group={group}
                                    selected={selectedGroups.includes(group.studyGroup)}
                                    deadlinePassed={data.swapDeadlinePassed}
                                    onToggle={() => toggleGroup(group.studyGroup)}
                                />
                            ))}
                            <Group justify="space-between" align="center" wrap="wrap">
                                <Text fz={14} c="dimmed">
                                    {selectedGroups.length} destination{" "}
                                    {selectedGroups.length === 1 ? "group" : "groups"} selected
                                </Text>
                                <Button
                                    color="brand"
                                    leftSection={<IconSend size={16} />}
                                    loading={submitting}
                                    disabled={
                                        selectedGroups.length === 0 || data.swapDeadlinePassed
                                    }
                                    onClick={() => void handleSubmit()}
                                >
                                    {openRequest ? "Update swap request" : "Submit swap request"}
                                </Button>
                            </Group>
                        </Stack>
                    )}
                </>
            )}
        </PageStack>
    );
}
