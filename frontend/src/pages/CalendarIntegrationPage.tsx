import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import {
    Alert,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Modal,
    Paper,
    Stack,
    Text,
    ThemeIcon,
} from "@mantine/core";
import { IconAlertTriangle, IconBrandGoogle, IconCheck } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ApiError } from "../api/client.ts";
import {
    disconnectCalendar,
    getCalendarStatus,
    startCalendarConnection,
    syncCalendar,
    type CalendarConnectionStatus,
    type CalendarIntegrationStatus,
} from "../api/calendar.ts";
import { useAuth } from "../context/AuthContext.tsx";

const PROVIDER = "google";
const MODAL_STYLES = { title: { fontWeight: 600 } };

type Feedback = { color: "green" | "red" | "orange"; message: string };

// Short codes the server's OAuth callback sends the browser back with.
const CALLBACK_ERRORS: Record<string, string> = {
    denied: "Connection cancelled.",
    scope: "Calendar access is required. Please connect again and allow it.",
    state: "That attempt expired. Please try again.",
    session: "Please sign in again, then connect.",
    failed: "Could not connect. Please try again.",
};

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

function formatDateTime(value: string): string {
    return new Date(value).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
    });
}

/** The one line that says where the sync stands, most important problem first. */
function syncStatus(
    connection: CalendarConnectionStatus,
    syncing: boolean,
    scheduleMessage: string | null,
): { text: string; color: string } {
    if (syncing) return { text: "Syncing...", color: "dimmed" };
    if (connection.needsReconnect) {
        return { text: "Google access expired.", color: "red" };
    }
    if (scheduleMessage) return { text: scheduleMessage, color: "dimmed" };
    if (connection.lastSyncStatus === "failed") {
        return { text: connection.lastSyncError ?? "Sync failed.", color: "red" };
    }
    if (!connection.lastSyncedAt) return { text: "Not synced yet", color: "dimmed" };
    if (connection.upToDate === false) {
        return { text: "Your schedule changed. Sync to update.", color: "orange.8" };
    }
    return { text: `Last synced ${formatDateTime(connection.lastSyncedAt)}`, color: "dimmed" };
}

function NotConnectedCard({ available, onConnect }: { available: boolean; onConnect: () => void }) {
    return (
        <Stack align="center" gap={16} py={16}>
            <ThemeIcon variant="light" color="brand" size={56} radius="xl">
                <IconBrandGoogle size={28} />
            </ThemeIcon>
            <Text fz={15} ta="center">
                Add your classes to Google Calendar.
            </Text>
            <Button color="brand" size="md" disabled={!available} onClick={onConnect}>
                Connect Google Calendar
            </Button>
            {!available && (
                <Text fz={13} c="dimmed">
                    Not available yet.
                </Text>
            )}
        </Stack>
    );
}

function ConnectedCard({
    connection,
    canSync,
    syncing,
    scheduleMessage,
    onSync,
    onReconnect,
    onDisconnect,
}: {
    connection: CalendarConnectionStatus;
    canSync: boolean;
    syncing: boolean;
    scheduleMessage: string | null;
    onSync: () => void;
    onReconnect: () => void;
    onDisconnect: () => void;
}) {
    const hasProblem = connection.needsReconnect || connection.lastSyncStatus === "failed";
    const status = syncStatus(connection, syncing, scheduleMessage);

    return (
        <Stack gap={20}>
            <Group gap={14} wrap="nowrap" align="flex-start">
                <ThemeIcon
                    variant="light"
                    color={hasProblem ? "red" : "green"}
                    size={44}
                    radius="xl"
                    style={{ flexShrink: 0 }}
                >
                    {hasProblem ? <IconAlertTriangle size={22} /> : <IconCheck size={22} />}
                </ThemeIcon>
                <Box style={{ minWidth: 0 }}>
                    <Text fz={16} fw={600} lh={1.3}>
                        Google Calendar connected
                    </Text>
                    {connection.accountEmail && (
                        <Text fz={13} c="dimmed" style={{ overflowWrap: "anywhere" }}>
                            {connection.accountEmail}
                        </Text>
                    )}
                    <Text fz={13} c={status.color} mt={4} role="status">
                        {status.text}
                    </Text>
                </Box>
            </Group>

            <Group gap={10}>
                {connection.needsReconnect ? (
                    <Button color="brand" onClick={onReconnect}>
                        Reconnect
                    </Button>
                ) : (
                    <Button color="brand" disabled={!canSync} loading={syncing} onClick={onSync}>
                        Sync Now
                    </Button>
                )}
                <Button variant="subtle" color="gray" disabled={syncing} onClick={onDisconnect}>
                    Disconnect
                </Button>
            </Group>
        </Stack>
    );
}

/** Req 116: connect Google Calendar and sync the processed schedule to it. */
export function CalendarIntegrationPage() {
    const { user } = useAuth();
    const allowed = user?.role === "Normal Student" || user?.role === "Advising Student";
    const [params, setParams] = useSearchParams();

    const [status, setStatus] = useState<CalendarIntegrationStatus | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<Feedback | null>(() => {
        const failed = params.get("calendarError");
        return failed
            ? { color: "red", message: CALLBACK_ERRORS[failed] ?? CALLBACK_ERRORS.failed! }
            : null;
    });
    const [privacyOpen, setPrivacyOpen] = useState(false);
    const [redirecting, setRedirecting] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [disconnectOpen, setDisconnectOpen] = useState(false);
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

    async function handleContinueWithGoogle() {
        setRedirecting(true);
        setFeedback(null);
        try {
            const { authorizationUrl } = await startCalendarConnection(PROVIDER);
            // Leaves for Google's own sign-in page, so the button keeps loading.
            window.location.assign(authorizationUrl);
        } catch (err) {
            setRedirecting(false);
            setPrivacyOpen(false);
            setFeedback({ color: "red", message: errorMessage(err) });
        }
    }

    async function handleSync() {
        setSyncing(true);
        setFeedback(null);
        try {
            await syncCalendar(PROVIDER);
            setFeedback({ color: "green", message: "Schedule synced to Google Calendar." });
        } catch (err) {
            // 502 means the sync itself failed, which the card already explains.
            if (!(err instanceof ApiError && err.status === 502)) {
                setFeedback({ color: "red", message: errorMessage(err) });
            }
        } finally {
            await refresh().catch(() => undefined);
            setSyncing(false);
        }
    }

    async function handleDisconnect() {
        setRemoving(true);
        try {
            const result = await disconnectCalendar(PROVIDER);
            setFeedback(
                result.calendarRemoved
                    ? { color: "green", message: "Google Calendar disconnected." }
                    : {
                          color: "orange",
                          message:
                              'Disconnected, but the "University schedule" calendar is still in your Google account. You can delete it there.',
                      },
            );
            await refresh();
        } catch (err) {
            setFeedback({ color: "red", message: errorMessage(err) });
        } finally {
            setRemoving(false);
            setDisconnectOpen(false);
        }
    }

    const google = status?.providers.find((provider) => provider.id === PROVIDER);
    const connection = google?.connection;

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader title="Google Calendar" subtitle="Sync your schedule to your calendar" />

            <Stack gap={16} w="100%" maw={520} mx="auto">
                {loadError && <Alert color="red">{loadError}</Alert>}
                {feedback && (
                    <Alert
                        color={feedback.color}
                        radius="lg"
                        withCloseButton
                        closeButtonLabel="Dismiss"
                        onClose={() => setFeedback(null)}
                    >
                        {feedback.message}
                    </Alert>
                )}

                {!allowed && (
                    <Paper radius="xl" p={32}>
                        <Text ta="center" c="dimmed">
                            Available to students only.
                        </Text>
                    </Paper>
                )}

                {allowed && !status && !loadError && (
                    <Center py={40}>
                        <Loader color="brand" />
                    </Center>
                )}

                {google && (
                    <Paper radius="xl" p={{ base: 20, sm: 28 }}>
                        {connection ? (
                            <ConnectedCard
                                connection={connection}
                                canSync={Boolean(status?.schedule.syncable) && google.available}
                                syncing={syncing}
                                scheduleMessage={status?.schedule.message ?? null}
                                onSync={() => void handleSync()}
                                onReconnect={() => setPrivacyOpen(true)}
                                onDisconnect={() => setDisconnectOpen(true)}
                            />
                        ) : (
                            <NotConnectedCard
                                available={google.available}
                                onConnect={() => setPrivacyOpen(true)}
                            />
                        )}
                    </Paper>
                )}
            </Stack>

            <Modal
                opened={privacyOpen}
                onClose={() => setPrivacyOpen(false)}
                title="Your account stays private."
                centered
                radius="lg"
                size="sm"
                styles={MODAL_STYLES}
                closeButtonProps={{ "aria-label": "Close" }}
                closeOnClickOutside={!redirecting}
                closeOnEscape={!redirecting}
                withCloseButton={!redirecting}
            >
                <Stack gap={20}>
                    <Text fz={14}>
                        Connect securely using Google. We never ask for or store your Google
                        password.
                    </Text>
                    <Group justify="flex-end" gap={10}>
                        <Button
                            variant="default"
                            disabled={redirecting}
                            onClick={() => setPrivacyOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            color="brand"
                            loading={redirecting}
                            onClick={() => void handleContinueWithGoogle()}
                        >
                            Continue with Google
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            <Modal
                opened={disconnectOpen}
                onClose={() => setDisconnectOpen(false)}
                title="Disconnect Google Calendar?"
                centered
                radius="lg"
                size="sm"
                styles={MODAL_STYLES}
                closeButtonProps={{ "aria-label": "Close" }}
            >
                <Stack gap={20}>
                    <Text fz={14}>
                        This removes the "University schedule" calendar from your Google account.
                    </Text>
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => setDisconnectOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            color="red"
                            loading={removing}
                            onClick={() => void handleDisconnect()}
                        >
                            Disconnect
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
