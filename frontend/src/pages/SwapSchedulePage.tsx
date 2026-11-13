import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Paper,
    Stack,
    Text,
} from "@mantine/core";
import { IconCalendarOff, IconInfoCircle, IconSend } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { SwapGroupCard } from "../components/SwapGroupCard.tsx";
import { WeeklyScheduleCalendar } from "../components/WeeklySchedule.tsx";
import { ApiError } from "../api/client.ts";
import { getMySchedule, type WeeklySchedule } from "../api/schedules.ts";
import {
    getEligibleSwapGroups,
    requestScheduleSwap,
    type EligibleGroupsResponse,
    type SwapRequest,
} from "../api/swaps.ts";
import { BackNavigation } from "../components/BackNavigation.tsx";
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
        <Paper radius="xl" p={24}>
            <Stack gap={14}>
                <Group justify="space-between" align="flex-end" wrap="wrap" gap={16}>
                    <Box>
                        <Text fz={18} fw={600}>
                            Your current registration
                        </Text>
                        <Text fz={13} c="dimmed">
                            {data.term?.name ?? "Current term"}
                            {data.currentStudyGroup && ` · Group ${data.currentStudyGroup}`}
                        </Text>
                    </Box>
                    <Group gap={8}>
                        {deadline && (
                            <Badge
                                size="lg"
                                variant="light"
                                color={data.swapDeadlinePassed ? "red" : "teal"}
                            >
                                Swap deadline: {formatDeadline(deadline)}
                            </Badge>
                        )}
                        <Badge size="lg" variant="light" color="brand">
                            {data.groups.length} eligible{" "}
                            {data.groups.length === 1 ? "group" : "groups"}
                        </Badge>
                    </Group>
                </Group>

                <Box>
                    <Text fz={12} fw={600} c="dimmed" tt="uppercase" mb={6}>
                        Your registered courses
                    </Text>
                    <Group gap={6}>
                        {data.registeredCourseCodes.map((courseCode) => (
                            <Badge key={courseCode} variant="light" color="brand" radius="sm">
                                {courseCode}
                            </Badge>
                        ))}
                    </Group>
                </Box>

                {data.swapDeadlinePassed ? (
                    <Alert color="red" icon={<IconInfoCircle size={18} />} radius="lg">
                        The whole-schedule swap deadline
                        {deadline ? ` (${formatDeadline(deadline)})` : ""} has passed for this
                        academic term. You can still view eligible destination schedules, but swap
                        requests are now closed.
                    </Alert>
                ) : (
                    <Alert color="brand" icon={<IconInfoCircle size={18} />} radius="lg">
                        Your current group and processed schedule are shown below for reference and
                        cannot be changed here. Choose one or more eligible destination groups to
                        include in your request.
                    </Alert>
                )}
            </Stack>
        </Paper>
    );
}

function EmptyState({ reason }: { reason: string | null }) {
    return (
        <Paper radius="xl" p={40}>
            <Stack align="center" gap={10}>
                <IconCalendarOff size={32} color="var(--mantine-color-gray-5)" />
                <Text fw={600} fz={16}>
                    No eligible groups for a whole-schedule swap
                </Text>
                <Text fz={14} c="dimmed" ta="center" maw={520}>
                    {reason ??
                        "No standard group this term is registered for exactly your set of courses."}
                </Text>
                <Text fz={13} c="dimmed" ta="center" maw={520}>
                    A group is only eligible when its courses match yours exactly. If you need a
                    different timetable, ask your academic advisor about a single-session swap
                    instead.
                </Text>
            </Stack>
        </Paper>
    );
}

export function SwapSchedulePage() {
    const { user } = useAuth();
    const [data, setData] = useState<EligibleGroupsResponse | null>(null);
    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [unavailable, setUnavailable] = useState<string | null>(null);
    const [pending, setPending] = useState<SwapRequest | null>(null);
    const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (user?.role !== "Normal Student") return;
        let cancelled = false;

        Promise.all([getEligibleSwapGroups(), getMySchedule()])
            .then(([groupsResult, scheduleResult]) => {
                if (cancelled) return;
                if (scheduleResult.kind !== "standard" || scheduleResult.status !== "processed") {
                    setUnavailable("A processed standard schedule is required before requesting a swap.");
                    return;
                }
                setData(groupsResult);
                setSchedule(scheduleResult);
                setPending(groupsResult.pendingRequest);
                setSelectedGroups(
                    groupsResult.pendingRequest?.desiredGroups ??
                        (groupsResult.pendingRequest?.toGroup
                            ? [groupsResult.pendingRequest.toGroup]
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
            setPending(result.request);
            setSelectedGroups(result.request.desiredGroups);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSubmitting(false);
        }
    }

    if (user?.role !== "Normal Student") {
        return <Alert color="red">Only authenticated normal students can submit swap requests.</Alert>;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <BackNavigation label="My Schedule" to="/schedule" />
            <AppHeader
                title="Whole-schedule swap"
                subtitle="Request to move your complete processed schedule to an eligible group"
            />

            {error && <Alert color="red">{error}</Alert>}

            {unavailable && (
                <Paper radius="xl" p={32}>
                    <Stack align="center" gap={8}>
                        <IconCalendarOff size={28} color="var(--mantine-color-gray-5)" />
                        <Text fw={600}>Swap unavailable</Text>
                        <Text fz={14} c="dimmed" ta="center">
                            {unavailable}
                        </Text>
                    </Stack>
                </Paper>
            )}

            {!data && !error && !unavailable && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}

            {data && schedule && (
                <>
                    <CurrentRegistration data={data} />

                    <Paper radius="xl" p={24} withBorder>
                        <Stack gap={12}>
                            <Box>
                                <Text fz={18} fw={600}>
                                    Your processed schedule
                                </Text>
                                <Text fz={13} c="dimmed">
                                    This is the schedule that will be swapped. It is displayed
                                    read-only.
                                </Text>
                            </Box>
                            <WeeklyScheduleCalendar schedule={schedule} />
                        </Stack>
                    </Paper>

                    {pending && (
                        <Alert color="brand">
                            You already have one active request from group {pending.fromGroup} for{" "}
                            {pending.desiredGroups?.join(", ") || pending.toGroup}. Change the
                            selection below and submit to update that request.
                        </Alert>
                    )}

                    {data.groups.length === 0 ? (
                        <EmptyState reason={data.emptyReason} />
                    ) : (
                        <Stack gap={20}>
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
                                    {pending ? "Update swap request" : "Submit swap request"}
                                </Button>
                            </Group>
                        </Stack>
                    )}
                </>
            )}
        </Stack>
    );
}
