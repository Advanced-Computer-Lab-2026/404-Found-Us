import { useCallback, useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Modal,
    Paper,
    Stack,
    Table,
    Tabs,
    Text,
} from "@mantine/core";
import { IconCalendarOff, IconInfoCircle } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { SwapGroupCard, WeekGrid } from "../components/SwapGroupCard.tsx";
import { ApiError } from "../api/client.ts";
import {
    completeSwapRequest,
    getAvailableSwapRequests,
    getEligibleSwapGroups,
    getMySwapRequests,
    requestScheduleSwap,
    withdrawSwapRequest,
    type AvailableSwapRequest,
    type EligibleGroupsResponse,
    type SwapRequest,
    type SwapRequestStatus,
} from "../api/swaps.ts";

const STATUS_LABEL: Record<SwapRequestStatus, { label: string; color: string }> = {
    open: { label: "Open", color: "brand" },
    completed: { label: "Completed", color: "green" },
    withdrawn: { label: "Withdrawn", color: "gray" },
    expired: { label: "Expired", color: "red" },
};

type SwapData = [
    EligibleGroupsResponse,
    Awaited<ReturnType<typeof getAvailableSwapRequests>>,
    Awaited<ReturnType<typeof getMySwapRequests>>,
];

function fetchSwapData(): Promise<SwapData> {
    return Promise.all([getEligibleSwapGroups(), getAvailableSwapRequests(), getMySwapRequests()]);
}

function plural(count: number, noun: string): string {
    return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

function formatDate(value: string | null): string {
    if (!value) return "—";
    return new Date(value).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

function StatusBadge({ status }: { status: SwapRequestStatus }) {
    const { label, color } = STATUS_LABEL[status];
    return (
        <Badge variant="light" color={color}>
            {label}
        </Badge>
    );
}

// Req 35: the current group and timetable come from the processed record and
// are shown read-only.
function CurrentRegistration({ data }: { data: EligibleGroupsResponse }) {
    const { currentSchedule } = data;

    return (
        <Paper radius="xl" p={24}>
            <Stack gap={14}>
                <Group justify="space-between" align="flex-end" wrap="wrap" gap={16}>
                    <Box>
                        <Text fz={18} fw={600}>
                            Your current schedule
                        </Text>
                        <Text fz={13} c="dimmed">
                            {data.term?.name ?? "Current term"}
                            {data.currentStudyGroup && ` · Group ${data.currentStudyGroup}`}
                            {data.swapDeadline &&
                                ` · Swap deadline ${formatDate(data.swapDeadline)}`}
                        </Text>
                    </Box>
                    <Badge size="lg" variant="light" color="brand">
                        {plural(data.groups.length, "eligible group")}
                    </Badge>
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

                <WeekGrid week={currentSchedule.week} />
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
                        "No published standard group this term includes every course you are registered for."}
                </Text>
                <Text fz={13} c="dimmed" ta="center" maw={520}>
                    A group is only eligible when it is published and includes every course you
                    are registered for. If you need a different timetable, ask your academic
                    advisor about a single-session swap instead.
                </Text>
            </Stack>
        </Paper>
    );
}

function RequestTab({
    data,
    busy,
    onSubmit,
    onWithdraw,
}: {
    data: EligibleGroupsResponse;
    busy: boolean;
    onSubmit: (groups: string[]) => void;
    onWithdraw: (request: SwapRequest) => void;
}) {
    const [selected, setSelected] = useState<string[]>([]);
    const active = data.activeRequest;
    const locked = Boolean(active) || !data.swapWindowOpen;

    function toggle(studyGroup: string) {
        setSelected((current) =>
            current.includes(studyGroup)
                ? current.filter((group) => group !== studyGroup)
                : [...current, studyGroup],
        );
    }

    return (
        <Stack gap={20}>
            <CurrentRegistration data={data} />

            {!data.swapWindowOpen && (
                <Alert color="red" icon={<IconCalendarOff size={18} />} radius="lg">
                    The swap deadline has passed, so new requests can no longer be submitted.
                </Alert>
            )}

            {active ? (
                <Alert color="brand" icon={<IconInfoCircle size={18} />} radius="lg">
                    <Group justify="space-between" wrap="wrap" gap={12}>
                        <Text fz={14}>
                            Your open request offers group {active.fromGroup} for{" "}
                            {active.desiredGroups.length === 1 ? "group" : "any of groups"}{" "}
                            <b>{active.desiredGroups.join(", ")}</b>. A student in one of those
                            groups with the same courses can accept it.
                        </Text>
                        <Button
                            variant="light"
                            color="red"
                            loading={busy}
                            onClick={() => onWithdraw(active)}
                        >
                            Withdraw request
                        </Button>
                    </Group>
                </Alert>
            ) : (
                data.swapWindowOpen && (
                    <Alert color="brand" icon={<IconInfoCircle size={18} />} radius="lg">
                        Select one or more groups you would move into. Your request is shown,
                        without your name, to students in those groups who have exactly your
                        courses. The first one to accept swaps whole schedules with you. Advisors
                        and coordinators do not approve swaps.
                    </Alert>
                )
            )}

            {data.groups.length === 0 ? (
                <EmptyState reason={data.emptyReason} />
            ) : (
                <>
                    {!locked && (
                        <Paper radius="xl" p={16} withBorder>
                            <Group justify="space-between" wrap="wrap" gap={12}>
                                <Text fz={14}>
                                    {selected.length === 0
                                        ? "No groups selected yet."
                                        : `Selected: ${selected.join(", ")}`}
                                </Text>
                                <Button
                                    color="brand"
                                    disabled={selected.length === 0}
                                    loading={busy}
                                    onClick={() => onSubmit(selected)}
                                >
                                    Submit swap request
                                </Button>
                            </Group>
                        </Paper>
                    )}
                    {data.groups.map((group) => (
                        <SwapGroupCard
                            key={group.studyGroup}
                            group={group}
                            selected={
                                active
                                    ? active.desiredGroups.includes(group.studyGroup)
                                    : selected.includes(group.studyGroup)
                            }
                            disabled={locked || busy}
                            onToggle={() => toggle(group.studyGroup)}
                        />
                    ))}
                </>
            )}
        </Stack>
    );
}

// Req 36/37: anonymous offers from students who want to move into my group.
function AvailableTab({
    currentStudyGroup,
    requests,
    busy,
    onAccept,
}: {
    currentStudyGroup: string | null;
    requests: AvailableSwapRequest[];
    busy: boolean;
    onAccept: (request: AvailableSwapRequest) => void;
}) {
    if (requests.length === 0) {
        return (
            <Paper radius="xl" p={32}>
                <Stack align="center" gap={8}>
                    <IconCalendarOff size={28} color="var(--mantine-color-gray-5)" />
                    <Text fw={600}>No swap requests for you right now</Text>
                    <Text fz={14} c="dimmed" ta="center" maw={520}>
                        Requests appear here when another student with exactly your courses asks
                        to move into your group
                        {currentStudyGroup ? ` (group ${currentStudyGroup})` : ""}.
                    </Text>
                </Stack>
            </Paper>
        );
    }

    return (
        <Stack gap={20}>
            {requests.map((request) => (
                <Paper key={request.id} radius="xl" p={24} withBorder>
                    <Stack gap={16}>
                        <Group justify="space-between" align="flex-start" wrap="wrap" gap={12}>
                            <Box>
                                <Text fz={18} fw={700}>
                                    A student in group {request.fromGroup} wants your group
                                </Text>
                                <Text fz={13} c="dimmed" mt={4}>
                                    Would move into: {request.desiredGroups.join(", ")} · Posted{" "}
                                    {formatDate(request.createdAt)}
                                </Text>
                            </Box>
                            <Button color="brand" loading={busy} onClick={() => onAccept(request)}>
                                Swap into group {request.fromGroup}
                            </Button>
                        </Group>
                        <Group gap={6}>
                            {request.courseCodes.map((courseCode) => (
                                <Badge key={courseCode} variant="outline" color="brand" radius="sm">
                                    {courseCode}
                                </Badge>
                            ))}
                        </Group>
                        <Text fz={13} fw={600}>
                            The schedule you would get (group {request.fromGroup})
                        </Text>
                        <WeekGrid week={request.schedule.week} />
                    </Stack>
                </Paper>
            ))}
        </Stack>
    );
}

// Req 38: my submitted and closed requests.
function MyRequestsTab({
    requests,
    busy,
    onWithdraw,
}: {
    requests: SwapRequest[];
    busy: boolean;
    onWithdraw: (request: SwapRequest) => void;
}) {
    if (requests.length === 0) {
        return (
            <Paper radius="xl" p={32}>
                <Text c="dimmed">You have not submitted any whole-schedule swap requests.</Text>
            </Paper>
        );
    }

    return (
        <Paper radius="xl" p={24}>
            <Box style={{ overflowX: "auto" }}>
                <Table miw={640}>
                    <Table.Thead>
                        <Table.Tr>
                            <Table.Th>Submitted</Table.Th>
                            <Table.Th>From group</Table.Th>
                            <Table.Th>Desired groups</Table.Th>
                            <Table.Th>Status</Table.Th>
                            <Table.Th>Moved to</Table.Th>
                            <Table.Th />
                        </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                        {requests.map((request) => (
                            <Table.Tr key={request.id}>
                                <Table.Td>{formatDate(request.createdAt)}</Table.Td>
                                <Table.Td>{request.fromGroup}</Table.Td>
                                <Table.Td>{request.desiredGroups.join(", ")}</Table.Td>
                                <Table.Td>
                                    <StatusBadge status={request.status} />
                                </Table.Td>
                                <Table.Td>{request.toGroup ?? "—"}</Table.Td>
                                <Table.Td>
                                    {request.status === "open" && (
                                        <Button
                                            size="xs"
                                            variant="light"
                                            color="red"
                                            loading={busy}
                                            onClick={() => onWithdraw(request)}
                                        >
                                            Withdraw
                                        </Button>
                                    )}
                                </Table.Td>
                            </Table.Tr>
                        ))}
                    </Table.Tbody>
                </Table>
            </Box>
        </Paper>
    );
}

export function SwapSchedulePage() {
    const [data, setData] = useState<EligibleGroupsResponse | null>(null);
    const [available, setAvailable] = useState<AvailableSwapRequest[]>([]);
    const [mine, setMine] = useState<SwapRequest[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [unavailable, setUnavailable] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState<AvailableSwapRequest | null>(null);
    const [tab, setTab] = useState<string | null>("request");

    const applyData = useCallback(([groups, offers, own]: SwapData) => {
        setData(groups);
        setAvailable(offers.requests);
        setMine(own.requests);
    }, []);

    const applyError = useCallback((err: unknown) => {
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
            setUnavailable(err.message);
        } else {
            setError(errorMessage(err));
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        fetchSwapData()
            .then((result) => {
                if (!cancelled) applyData(result);
            })
            .catch((err: unknown) => {
                if (!cancelled) applyError(err);
            });
        return () => {
            cancelled = true;
        };
    }, [applyData, applyError]);

    async function load() {
        try {
            applyData(await fetchSwapData());
        } catch (err) {
            applyError(err);
        }
    }

    async function run(action: () => Promise<string>) {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            setNotice(await action());
            await load();
        } catch (err) {
            setError(errorMessage(err));
            await load();
        } finally {
            setBusy(false);
        }
    }

    function handleSubmit(groups: string[]) {
        void run(async () => {
            await requestScheduleSwap(groups);
            return `Your swap request for ${groups.length === 1 ? "group" : "groups"} ${groups.join(", ")} is open.`;
        });
    }

    function handleWithdraw(request: SwapRequest) {
        void run(async () => {
            await withdrawSwapRequest(request.id);
            return "Your swap request was withdrawn.";
        });
    }

    function handleAccept(request: AvailableSwapRequest) {
        setConfirming(null);
        void run(async () => {
            const result = await completeSwapRequest(request.id);
            setTab("request");
            return `Swap complete. You are now in group ${result.newStudyGroup}.`;
        });
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Whole-schedule swap"
                subtitle="Trade your entire weekly schedule with another student"
            />

            {error && (
                <Alert color="red" withCloseButton onClose={() => setError(null)}>
                    {error}
                </Alert>
            )}
            {notice && (
                <Alert color="green" withCloseButton onClose={() => setNotice(null)}>
                    {notice}
                </Alert>
            )}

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
                <Tabs value={tab} onChange={setTab} keepMounted={false}>
                    <Tabs.List mb={20}>
                        <Tabs.Tab value="request">Request a swap</Tabs.Tab>
                        <Tabs.Tab
                            value="available"
                            rightSection={
                                available.length > 0 ? (
                                    <Badge size="sm" circle color="brand">
                                        {available.length}
                                    </Badge>
                                ) : undefined
                            }
                        >
                            Requests you can take
                        </Tabs.Tab>
                        <Tabs.Tab value="mine">My requests</Tabs.Tab>
                    </Tabs.List>

                    <Tabs.Panel value="request">
                        <RequestTab
                            key={data.activeRequest?.id ?? "none"}
                            data={data}
                            busy={busy}
                            onSubmit={handleSubmit}
                            onWithdraw={handleWithdraw}
                        />
                    </Tabs.Panel>
                    <Tabs.Panel value="available">
                        <AvailableTab
                            currentStudyGroup={data.currentStudyGroup}
                            requests={available}
                            busy={busy}
                            onAccept={setConfirming}
                        />
                    </Tabs.Panel>
                    <Tabs.Panel value="mine">
                        <MyRequestsTab requests={mine} busy={busy} onWithdraw={handleWithdraw} />
                    </Tabs.Panel>
                </Tabs>
            )}

            <Modal
                opened={confirming !== null}
                onClose={() => setConfirming(null)}
                title="Confirm whole-schedule swap"
                centered
            >
                {confirming && (
                    <Stack gap={16}>
                        <Text fz={14}>
                            You will move from group {data?.currentStudyGroup} into group{" "}
                            {confirming.fromGroup}, and the other student takes your place. Every
                            lecture, tutorial and lab is exchanged. Your registered courses stay
                            the same. This cannot be undone.
                        </Text>
                        <Group justify="flex-end">
                            <Button variant="default" onClick={() => setConfirming(null)}>
                                Cancel
                            </Button>
                            <Button color="brand" onClick={() => handleAccept(confirming)}>
                                Swap schedules
                            </Button>
                        </Group>
                    </Stack>
                )}
            </Modal>
        </Stack>
    );
}
