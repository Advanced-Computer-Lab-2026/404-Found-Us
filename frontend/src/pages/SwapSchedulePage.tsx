import { useEffect, useState } from "react";
import { Alert, Badge, Box, Center, Group, Loader, Paper, Stack, Text } from "@mantine/core";
import { IconCalendarOff, IconInfoCircle } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { SwapGroupCard } from "../components/SwapGroupCard.tsx";
import { ApiError } from "../api/client.ts";
import {
    getEligibleSwapGroups,
    requestScheduleSwap,
    type EligibleGroupsResponse,
    type SwapRequest,
} from "../api/swaps.ts";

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
                        A whole-schedule swap is only possible into a group that teaches exactly
                        these courses — no extra subjects and none missing.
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
    const [data, setData] = useState<EligibleGroupsResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [unavailable, setUnavailable] = useState<string | null>(null);
    const [pending, setPending] = useState<SwapRequest | null>(null);
    const [requestingGroup, setRequestingGroup] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        getEligibleSwapGroups()
            .then((result) => {
                if (cancelled) return;
                setData(result);
                setPending(result.pendingRequest);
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
    }, []);

    async function handleRequest(studyGroup: string) {
        if (data?.swapDeadlinePassed) {
            setError("The schedule swap deadline has passed for normal students");
            return;
        }
        setRequestingGroup(studyGroup);
        setError(null);
        try {
            const result = await requestScheduleSwap(studyGroup);
            setPending(result.request);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setRequestingGroup(null);
        }
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Whole-schedule swap"
                subtitle="Groups you could move your entire weekly schedule into"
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

            {data && (
                <>
                    <CurrentRegistration data={data} />

                    {data.groups.length === 0 ? (
                        <EmptyState reason={data.emptyReason} />
                    ) : (
                        <Stack gap={20}>
                            {pending && (
                                <Alert color="brand">
                                    Your request to move from group {pending.fromGroup} to group{" "}
                                    {pending.toGroup} was sent to your advisor and the coordinator.
                                </Alert>
                            )}
                            {data.groups.map((group) => (
                                <SwapGroupCard
                                    key={`${group.major}-${group.semester}-${group.studyGroup}`}
                                    group={group}
                                    requested={pending?.toGroup === group.studyGroup}
                                    requesting={requestingGroup === group.studyGroup}
                                    deadlinePassed={data.swapDeadlinePassed}
                                    onRequest={() => void handleRequest(group.studyGroup)}
                                />
                            ))}
                        </Stack>
                    )}
                </>
            )}
        </Stack>
    );
}
