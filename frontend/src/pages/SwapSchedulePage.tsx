import { useEffect, useState } from "react";
import { Alert, Badge, Box, Button, Group, Paper, Stack, Text } from "@mantine/core";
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
import { useAuth } from "../context/AuthContext.tsx";
import { showError, showSuccess } from "../utils/feedback.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDate } from "../utils/format.ts";
import { LoadingState, ErrorState, NoAccess } from "../components/ui/PageStates.tsx";
import { Paged } from "../components/ui/Paged.tsx";

function CurrentRegistration({ data }: { data: EligibleGroupsResponse }) {
    const deadline = data.swapDeadline ?? data.term?.swapDeadline ?? null;

    return (
        <Paper p={24}>
            <Stack gap={14}>
                <Group justify="space-between" align="flex-end" wrap="wrap" gap={16}>
                    <Box>
                        <Text fz="lg" fw={600}>
                            Your current registration
                        </Text>
                        <Text fz="xs" c="dimmed">
                            {data.term?.name ?? "Current term"}
                            {data.currentStudyGroup && ` · Group ${data.currentStudyGroup}`}
                        </Text>
                    </Box>
                    <Group gap={8}>
                        {deadline && (
                            <Badge
                                size="lg"
                                variant="light"
                                color={data.swapDeadlinePassed ? "red" : "green"}
                            >
                                Swap deadline: {formatDate(deadline)}
                            </Badge>
                        )}
                        <Badge size="lg" variant="light" color="brand">
                            {data.groups.length} eligible{" "}
                            {data.groups.length === 1 ? "group" : "groups"}
                        </Badge>
                    </Group>
                </Group>

                <Box>
                    <Text fz="xxs" fw={600} c="dimmed" tt="uppercase" mb={6}>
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

                {data.swapDeadlinePassed && (
                    <Alert color="red" icon={<IconInfoCircle size={18} />} radius="lg">
                        The whole-schedule swap deadline
                        {deadline ? ` (${formatDate(deadline)})` : ""} has passed for this
                        academic term. You can still view eligible destination schedules, but swap
                        requests are now closed.
                    </Alert>
                )}
            </Stack>
        </Paper>
    );
}

function EmptyState({ reason }: { reason: string | null }) {
    return (
        <Paper p={40}>
            <Stack align="center" gap={10}>
                <IconCalendarOff size={32} color="var(--mantine-color-gray-5)" />
                <Text fw={600} fz="md">
                    No eligible groups for a whole-schedule swap
                </Text>
                <Text fz="sm" c="dimmed" ta="center" maw={520}>
                    {reason ??
                        "No standard group this term is registered for exactly your set of courses."}
                </Text>
                <Text fz="xs" c="dimmed" ta="center" maw={520}>
                    A group is only eligible when its courses match yours exactly. If you need a
                    different timetable, ask your academic advisor about a single-session swap
                    instead.
                </Text>
            </Stack>
        </Paper>
    );
}

export function SwapSchedulePage({ embedded = false }: { embedded?: boolean } = {}) {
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
                    setUnavailable("A processed standard schedule is required before requesting a swap.");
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
            showSuccess(
                openRequest ? "Swap request updated" : "Swap request submitted",
                `Your whole-schedule swap request is active for groups: ${result.request.desiredGroups.join(", ")}.`,
            );
        } catch (err) {
            const msg = errorMessage(err);
            setError(msg);
            showError("Swap submission failed", msg);
        } finally {
            setSubmitting(false);
        }
    }

    if (user?.role !== "Normal Student") {
        return <NoAccess text="Only normal students can submit swap requests." />;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            {!embedded && (
                <>
                    <AppHeader
                        title="Whole-schedule swap"
                        subtitle="Request to move your complete processed schedule to an eligible group"
                    />
                </>
            )}

            {error && <ErrorState message={error} />}

            {unavailable && (
                <Paper p={32}>
                    <Stack align="center" gap={8}>
                        <IconCalendarOff size={28} color="var(--mantine-color-gray-5)" />
                        <Text fw={600}>Swap unavailable</Text>
                        <Text fz="sm" c="dimmed" ta="center">
                            {unavailable}
                        </Text>
                    </Stack>
                </Paper>
            )}

            {!data && !error && !unavailable && (
                <LoadingState variant="schedule" />
            )}

            {data && schedule && (
                <>
                    <CurrentRegistration data={data} />

                    <Box id="printable-schedule">
                        <Paper p={24} withBorder>
                            <Stack gap={12}>
                                <Box>
                                    <Text fz="lg" fw={600}>
                                        Your schedule
                                    </Text>
                                </Box>
                                <WeeklyScheduleCalendar
                                    schedule={schedule}
                                    showScheduleMetadata={false}
                                />
                            </Stack>
                        </Paper>
                    </Box>

                    {openRequest && (
                        <Alert color="brand">
                            You already have an open request from group {openRequest.fromGroup} for{" "}
                            {openRequest.desiredGroups?.join(", ") || openRequest.toGroup}. Change the
                            selection below and submit to update that request.
                        </Alert>
                    )}

                    {data.groups.length === 0 ? (
                        <EmptyState reason={data.emptyReason} />
                    ) : (
                        <Stack gap={20}>
                            <Text fz="sm" c="dimmed">
                                Select one or more destination groups. Every option is checked
                                against the existing swap eligibility rules.
                            </Text>
                            <Paged items={data.groups} noun="group">
                                {(shown) => (
                                    <Stack gap={20}>
                                        {shown.map((group) => (
                                            <SwapGroupCard
                                                key={`${group.major}-${group.semester}-${group.studyGroup}`}
                                                group={group}
                                                currentSchedule={schedule}
                                                currentStudyGroup={data.currentStudyGroup}
                                                selected={selectedGroups.includes(group.studyGroup)}
                                                deadlinePassed={data.swapDeadlinePassed}
                                                onToggle={() => toggleGroup(group.studyGroup)}
                                            />
                                        ))}
                                    </Stack>
                                )}
                            </Paged>
                            <Box
                                className="print-hidden"
                                style={{
                                    position: "sticky",
                                    bottom: 16,
                                    zIndex: 20,
                                    background: "white",
                                    border: "1px solid var(--mantine-color-gray-2)",
                                    borderRadius: 16,
                                    boxShadow: "0 10px 30px rgba(15, 23, 42, 0.12)",
                                    padding: 14,
                                }}
                            >
                                <Group justify="space-between" align="center" wrap="wrap">
                                    <Text fz="sm" c="dimmed">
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
                                        {openRequest
                                            ? "Update swap request"
                                            : "Submit swap request"}
                                    </Button>
                                </Group>
                            </Box>
                        </Stack>
                    )}
                </>
            )}
        </Stack>
    );
}
