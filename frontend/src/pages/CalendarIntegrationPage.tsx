import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import {
    Alert,
    Anchor,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Modal,
    Paper,
    SimpleGrid,
    Stack,
    Text,
    ThemeIcon,
} from "@mantine/core";
import {
    IconBrandGoogle,
    IconBrandWindows,
    IconCalendar,
    IconCalendarOff,
    IconRefresh,
    IconShieldLock,
} from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ApiError } from "../api/client.ts";
import {
    disconnectCalendar,
    getCalendarStatus,
    startCalendarConnection,
    syncCalendar,
    type CalendarIntegrationStatus,
    type CalendarProviderStatus,
} from "../api/calendar.ts";
import { useAuth } from "../context/AuthContext.tsx";

type Feedback = { color: "green" | "red" | "orange"; message: string };

type ConnectionState =
    | "not_connected"
    | "connecting"
    | "connected"
    | "syncing"
    | "synced"
    | "failed";

const STATE_BADGES: Record<ConnectionState, { label: string; color: string }> = {
    not_connected: { label: "Not Connected", color: "gray" },
    connecting: { label: "Connecting", color: "brand" },
    connected: { label: "Connected", color: "brand" },
    syncing: { label: "Syncing", color: "brand" },
    synced: { label: "Successfully Synced", color: "green" },
    failed: { label: "Synchronization Failed", color: "red" },
};

const PROVIDER_ICONS: Record<string, ReactNode> = {
    google: <IconBrandGoogle size={22} />,
    microsoft: <IconBrandWindows size={22} />,
};

// Short codes the server's OAuth callback sends the browser back with.
const CALLBACK_ERRORS: Record<string, string> = {
    denied: "You cancelled the connection, so no calendar was connected.",
    scope: "Calendar access was not granted. Please connect again and leave the calendar permission ticked.",
    state: "That connection attempt expired or could not be verified. Please try again.",
    session: "Please sign in again, then connect your calendar.",
    failed: "We could not finish connecting your calendar. Please try again.",
};

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

function formatDate(value: string | null): string {
    if (!value) return "Not set";
    return new Date(value).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

function formatDateTime(value: string): string {
    return new Date(value).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
    });
}

function stateOf(
    provider: CalendarProviderStatus,
    connectingId: string | null,
    syncingId: string | null,
): ConnectionState {
    const { connection } = provider;
    if (connectingId === provider.id) return "connecting";
    if (!connection) return "not_connected";
    if (syncingId === provider.id || connection.syncing) return "syncing";
    if (connection.needsReconnect || connection.lastSyncStatus === "failed") return "failed";
    if (connection.lastSyncStatus === "success") return "synced";
    return "connected";
}

function ScheduleSummary({ status }: { status: CalendarIntegrationStatus }) {
    const { schedule, timeZone } = status;

    if (!schedule.syncable) {
        return (
            <Alert color="orange" radius="lg" icon={<IconCalendarOff size={18} />} title="Nothing to sync yet">
                {schedule.message}{" "}
                <Anchor component={Link} to="/schedule" fw={600}>
                    View my schedule
                </Anchor>
            </Alert>
        );
    }

    const facts = [
        { label: "Term", value: schedule.termName ?? "Current term" },
        { label: "Weekly sessions", value: String(schedule.sessionCount) },
        {
            label: "Repeats during",
            value: `${formatDate(schedule.teachingStart)} to ${formatDate(schedule.teachingEnd)}`,
        },
        { label: "Time zone", value: timeZone },
    ];

    return (
        <Paper radius="xl" p={24}>
            <Stack gap={14}>
                <Text fz={16} fw={600}>
                    Your processed schedule
                </Text>
                <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing={16}>
                    {facts.map((fact) => (
                        <Box key={fact.label}>
                            <Text fz={12} c="dimmed">
                                {fact.label}
                            </Text>
                            <Text fz={14} fw={500}>
                                {fact.value}
                            </Text>
                        </Box>
                    ))}
                </SimpleGrid>
            </Stack>
        </Paper>
    );
}

function ProviderDetails({ provider }: { provider: CalendarProviderStatus }) {
    const { connection } = provider;

    if (provider.comingSoon) {
        return (
            <Text fz={14} c="dimmed">
                Support for this calendar is planned.
            </Text>
        );
    }
    if (!provider.available && !connection) {
        return (
            <Text fz={14} c="dimmed">
                This calendar has not been set up by the university yet.
            </Text>
        );
    }
    if (!connection) {
        return (
            <Text fz={14} c="dimmed">
                Connect your account to add your lectures, tutorials and labs to a dedicated
                calendar.
            </Text>
        );
    }

    return (
        <Stack gap={4}>
            <Text fz={14}>
                Connected as <b>{connection.accountEmail ?? "your account"}</b>
            </Text>
            <Text fz={13} c="dimmed">
                {connection.lastSyncedAt
                    ? `Last successful sync: ${formatDateTime(connection.lastSyncedAt)}`
                    : "Not synced yet"}
                {connection.eventCount > 0 &&
                    ` · ${connection.eventCount} recurring ${connection.eventCount === 1 ? "event" : "events"}`}
            </Text>
        </Stack>
    );
}

function ProviderCard({
    provider,
    state,
    canSync,
    busy,
    onConnect,
    onSync,
    onDisconnect,
}: {
    provider: CalendarProviderStatus;
    state: ConnectionState;
    canSync: boolean;
    busy: boolean;
    onConnect: () => void;
    onSync: () => void;
    onDisconnect: () => void;
}) {
    const { connection } = provider;
    const badge = STATE_BADGES[state];

    return (
        <Paper radius="xl" p={24} withBorder={Boolean(connection)}>
            <Stack gap={16} h="100%">
                <Group justify="space-between" align="flex-start" gap={12}>
                    <Group gap={12} wrap="nowrap">
                        <ThemeIcon variant="light" color={connection ? "brand" : "gray"} size={44} radius="md">
                            {PROVIDER_ICONS[provider.id] ?? <IconCalendar size={22} />}
                        </ThemeIcon>
                        <Text fz={16} fw={600} lh={1.3}>
                            {provider.label}
                        </Text>
                    </Group>
                    {provider.comingSoon ? (
                        <Badge variant="light" color="gray" style={{ flexShrink: 0 }}>
                            Coming soon
                        </Badge>
                    ) : (
                        <Badge variant="light" color={badge.color} style={{ flexShrink: 0 }}>
                            {badge.label}
                        </Badge>
                    )}
                </Group>

                <ProviderDetails provider={provider} />

                {connection?.needsReconnect && (
                    <Alert color="red" radius="lg" p="sm">
                        {connection.lastSyncError ??
                            "Your calendar permission has expired or was revoked. Please reconnect."}
                    </Alert>
                )}
                {connection && !connection.needsReconnect && state === "failed" && (
                    <Alert color="red" radius="lg" p="sm">
                        {connection.lastSyncError ?? "The last sync did not finish."} Your calendar
                        may be out of date. Please try again.
                    </Alert>
                )}
                {state === "synced" && connection?.upToDate === false && (
                    <Alert color="orange" radius="lg" p="sm">
                        Your schedule has changed since the last sync. Sync again to update your
                        calendar.
                    </Alert>
                )}
                {state === "synced" && connection?.upToDate === true && (
                    <Text fz={13} c="green.8" fw={500}>
                        Your calendar matches your latest schedule.
                    </Text>
                )}

                {!provider.comingSoon && (
                    <Group gap={10} mt="auto">
                        {(!connection || connection.needsReconnect) && (
                            <Button
                                color="brand"
                                disabled={!provider.available || busy}
                                loading={state === "connecting"}
                                onClick={onConnect}
                            >
                                {connection ? "Reconnect" : "Connect"}
                            </Button>
                        )}
                        {connection && !connection.needsReconnect && (
                            <Button
                                color="brand"
                                leftSection={<IconRefresh size={16} />}
                                disabled={!canSync || busy}
                                loading={state === "syncing"}
                                onClick={onSync}
                            >
                                {connection.lastSyncStatus === "never" ? "Sync schedule" : "Sync again"}
                            </Button>
                        )}
                        {connection && (
                            <Button variant="default" disabled={busy} onClick={onDisconnect}>
                                Disconnect
                            </Button>
                        )}
                    </Group>
                )}
            </Stack>
        </Paper>
    );
}

/** Req 116: connect a calendar account and sync the processed schedule to it. */
export function CalendarIntegrationPage() {
    const { user } = useAuth();
    const allowed = user?.role === "Normal Student" || user?.role === "Advising Student";
    const [params, setParams] = useSearchParams();

    const [status, setStatus] = useState<CalendarIntegrationStatus | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<Feedback | null>(() => {
        const failed = params.get("calendarError");
        if (failed) {
            return { color: "red", message: CALLBACK_ERRORS[failed] ?? CALLBACK_ERRORS.failed! };
        }
        if (params.get("calendarConnected")) {
            return {
                color: "green",
                message: "Your calendar is connected. Sync your schedule to add your classes to it.",
            };
        }
        return null;
    });
    const [connectingId, setConnectingId] = useState<string | null>(null);
    const [syncingId, setSyncingId] = useState<string | null>(null);
    const [disconnecting, setDisconnecting] = useState<CalendarProviderStatus | null>(null);
    const [removing, setRemoving] = useState(false);

    const refresh = useCallback(async () => {
        setStatus(await getCalendarStatus());
    }, []);

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        getCalendarStatus()
            .then((result) => {
                if (!cancelled) setStatus(result);
            })
            .catch((err: unknown) => {
                if (!cancelled) setLoadError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [allowed]);

    // The OAuth result only matters once; a reload should not show it again.
    useEffect(() => {
        if (params.has("calendarError") || params.has("calendarConnected")) {
            setParams({}, { replace: true });
        }
    }, [params, setParams]);

    async function handleConnect(provider: CalendarProviderStatus) {
        setConnectingId(provider.id);
        setFeedback(null);
        try {
            const { authorizationUrl } = await startCalendarConnection(provider.id);
            // Leaves for the provider's own sign-in page, so "Connecting" stays on.
            window.location.assign(authorizationUrl);
        } catch (err) {
            setConnectingId(null);
            setFeedback({ color: "red", message: errorMessage(err) });
        }
    }

    async function handleSync(provider: CalendarProviderStatus) {
        setSyncingId(provider.id);
        setFeedback(null);
        try {
            const { connection } = await syncCalendar(provider.id);
            setFeedback({
                color: "green",
                message: `Your schedule is on ${provider.label}: ${connection.eventCount} recurring ${connection.eventCount === 1 ? "event" : "events"} in the "University schedule" calendar.`,
            });
        } catch (err) {
            setFeedback({ color: "red", message: errorMessage(err) });
        } finally {
            await refresh().catch(() => undefined);
            setSyncingId(null);
        }
    }

    async function handleDisconnect() {
        if (!disconnecting) return;
        const provider = disconnecting;
        setRemoving(true);
        try {
            const result = await disconnectCalendar(provider.id);
            setFeedback(
                result.calendarRemoved
                    ? { color: "green", message: `${provider.label} was disconnected and the "University schedule" calendar was removed.` }
                    : {
                          color: "orange",
                          message: `${provider.label} was disconnected, but we could not remove the "University schedule" calendar. You can delete it from your calendar settings.`,
                      },
            );
            await refresh();
        } catch (err) {
            setFeedback({ color: "red", message: errorMessage(err) });
        } finally {
            setRemoving(false);
            setDisconnecting(null);
        }
    }

    const busy = connectingId !== null || syncingId !== null;

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Calendar integration"
                subtitle="Keep your lectures, tutorials and labs in your own calendar"
            />

            {!allowed && (
                <Paper radius="xl" p={32}>
                    <Text fw={600}>Calendar integration is for students</Text>
                    <Text fz={14} c="dimmed">
                        Only normal and advising students can sync a processed schedule.
                    </Text>
                </Paper>
            )}

            {loadError && <Alert color="red">{loadError}</Alert>}
            {feedback && (
                <Alert color={feedback.color} withCloseButton onClose={() => setFeedback(null)} radius="lg">
                    {feedback.message}
                </Alert>
            )}

            {allowed && !status && !loadError && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}

            {status && (
                <>
                    <ScheduleSummary status={status} />

                    <SimpleGrid cols={{ base: 1, md: 2 }} spacing={20}>
                        {status.providers.map((provider) => (
                            <ProviderCard
                                key={provider.id}
                                provider={provider}
                                state={stateOf(provider, connectingId, syncingId)}
                                canSync={status.schedule.syncable && provider.available}
                                busy={busy}
                                onConnect={() => void handleConnect(provider)}
                                onSync={() => void handleSync(provider)}
                                onDisconnect={() => setDisconnecting(provider)}
                            />
                        ))}
                    </SimpleGrid>

                    <Paper radius="xl" p={24}>
                        <Group gap={14} align="flex-start" wrap="nowrap">
                            <ThemeIcon variant="light" color="brand" size={40} radius="md">
                                <IconShieldLock size={20} />
                            </ThemeIcon>
                            <Stack gap={4}>
                                <Text fz={14} fw={600}>
                                    Your account stays private
                                </Text>
                                <Text fz={13} c="dimmed">
                                    You sign in on the provider's own page, so we never see or store
                                    your calendar password. We add your classes to a separate
                                    "University schedule" calendar and cannot read your personal
                                    events. Disconnecting removes that calendar and our access.
                                </Text>
                            </Stack>
                        </Group>
                    </Paper>
                </>
            )}

            <Modal
                opened={disconnecting !== null}
                onClose={() => setDisconnecting(null)}
                title={`Disconnect ${disconnecting?.label ?? "calendar"}?`}
                centered
            >
                <Stack gap={16}>
                    <Text fz={14}>
                        This removes the "University schedule" calendar and all of its events from
                        your account, and ends our access. Your personal events are not affected. You
                        can connect again at any time.
                    </Text>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setDisconnecting(null)}>
                            Cancel
                        </Button>
                        <Button color="red" loading={removing} onClick={() => void handleDisconnect()}>
                            Disconnect
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
