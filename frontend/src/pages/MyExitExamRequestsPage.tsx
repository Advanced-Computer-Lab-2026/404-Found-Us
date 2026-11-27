import { useState } from "react";
import { Box, Group, Modal, Paper, SimpleGrid, Stack, Stepper, Tabs, Text, UnstyledButton } from "@mantine/core";
import { IconCertificate } from "@tabler/icons-react";
import { getMyExitExamRequests, type MyExitExamRequest } from "../api/exitExams.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { EmptyState, ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDateTime } from "../utils/format.ts";
import { statusColor } from "../utils/status.ts";
import { Paged } from "../components/ui/Paged.tsx";

/**
 * The coordinator's decision as plain text: who decided and when (grey), then the note.
 * Used inside the full details card.
 */
function CoordinatorResponse({ request }: { request: MyExitExamRequest }) {
    const { response, status } = request;
    const decision = status === "approved" ? "Approved" : "Rejected";
    const by = response?.coordinatorName ? ` by ${response.coordinatorName}` : "";

    if (!response) {
        return (
            <Text fz="sm" c="dimmed">
                The coordinator has not responded yet.
            </Text>
        );
    }

    return (
        <Box>
            <Text fz="sm" c="dimmed">
                {decision}
                {by} · {formatDateTime(response.decidedAt)}
            </Text>
            <Text fz="sm" mt={4} style={{ whiteSpace: "pre-wrap" }}>
                {response.note || "No note was added."}
            </Text>
        </Box>
    );
}

/**
 * Full details card: course, status, submission details and the coordinator's response.
 * Shown directly in the Current tab (pending/approved) and inside the popup for past requests.
 * Progress steps appear only for pending and approved requests, not for rejected ones.
 */
function CurrentRequestCard({ request }: { request: MyExitExamRequest }) {
    const { course, advisor, status } = request;
    const pending = status === "pending";
    const showProgress = pending || status === "approved";

    // Stepper index: 1 = "Coordinator review" in progress; 3 = all three steps completed (approved).
    const activeStep = pending ? 1 : 3;

    return (
        <Paper p={24}>
            <Stack gap={24}>
                {/* Header: course code and name on one line, status badge on the right */}
                <Group justify="space-between" align="flex-start" gap={12}>
                    <Text fw={700} fz="xl">
                        {course.courseCode} · {course.courseName}
                    </Text>
                    <StatusBadge
                        status={status}
                        label={pending ? "Awaiting the coordinator" : undefined}
                        size="lg"
                    />
                </Group>

                {/* Progress: Submitted -> Coordinator review -> Decision (pending/approved only) */}
                {showProgress && (
                    <Stepper active={activeStep} size="sm" color={statusColor(status)}>
                        <Stepper.Step label="Submitted" />
                        <Stepper.Step label="Coordinator review" />
                        <Stepper.Step label="Decision" />
                    </Stepper>
                )}

                {/* Submission details */}
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={12}>
                    <Paper p="sm" radius="md" bg="var(--mantine-color-gray-0)">
                        <Text fz="xs" c="dimmed">
                            Submitted by
                        </Text>
                        <Text fw={600} fz="sm">
                            {advisor.fullName}
                        </Text>
                    </Paper>
                    <Paper p="sm" radius="md" bg="var(--mantine-color-gray-0)">
                        <Text fz="xs" c="dimmed">
                            Submitted on
                        </Text>
                        <Text fw={600} fz="sm">
                            {formatDateTime(request.submittedAt)}
                        </Text>
                    </Paper>
                </SimpleGrid>

                {/* Coordinator response (plain text, no coloured box) */}
                <Stack gap={6}>
                    <Text fz="xs" c="dimmed">
                        Coordinator response
                    </Text>
                    <CoordinatorResponse request={request} />
                </Stack>
            </Stack>
        </Paper>
    );
}

/**
 * Card for a past (rejected) request (Past tab).
 * On hover it turns light grey and grows slightly; clicking it opens the full details popup.
 */
function RequestCard({ request, onOpen }: { request: MyExitExamRequest; onOpen: () => void }) {
    const { course, advisor, status } = request;
    const [hovered, setHovered] = useState(false);

    return (
        <UnstyledButton
            onClick={onOpen}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            w="100%"
        >
            <Paper
                p={24}
                style={{
                    background: hovered ? "var(--mantine-color-gray-0)" : undefined,
                    transform: hovered ? "scale(1.01)" : "none",
                    transition: "transform 150ms ease, background 150ms ease",
                }}
            >
                <Group justify="space-between" align="flex-start" gap={12}>
                    <Box>
                        <Text fw={700} fz="lg">
                            {course.courseCode} · {course.courseName}
                        </Text>
                        <Text fz="sm" c="dimmed">
                            Submitted by {advisor.fullName} on {formatDateTime(request.submittedAt)}
                        </Text>
                    </Box>
                    <StatusBadge status={status} size="lg" />
                </Group>
            </Paper>
        </UnstyledButton>
    );
}

/**
 * Req 115: an Advising Student sees the status and the Coordinator's response
 * for the exit-exam requests their Advisor submitted for them.
 * Current tab: pending or approved requests. Past tab: everything else (rejected).
 */
export function MyExitExamRequestsPage() {
    const { user } = useAuth();
    const allowed = user?.role === "Advising Student";
    const { data, error, reload } = useLoad(getMyExitExamRequests, "", {
        enabled: allowed,
        fallback: "Could not load your exit-exam requests.",
    });

    // The past request open in the details popup (null = popup closed).
    // Must stay above the early return below: hooks cannot come after a return.
    const [selected, setSelected] = useState<MyExitExamRequest | null>(null);

    if (!allowed) {
        return <NoAccess text="Only advising students can view their exit-exam requests." />;
    }

    // Split the requests into the two tabs.
    const items = data?.items ?? [];
    const current = items.filter((r) => r.status === "pending" || r.status === "approved");
    const past = items.filter((r) => r.status !== "pending" && r.status !== "approved");

    return (
        <Stack gap={24}>
            <AppHeader
                title="Exit-exam requests"
                subtitle="Requests your advisor submitted for you, and the coordinator's response"
            />

            {error && <ErrorState message={error} onRetry={reload} />}
            {!data && !error && <LoadingState />}
            {data?.items.length === 0 && (
                <EmptyState
                    framed
                    icon={<IconCertificate size={24} />}
                    title="No exit-exam requests"
                    text="No exit-exam request has been submitted for you. If your advisor submits one, you can follow it here."
                />
            )}

            {/* Tabs only appear once there is at least one request.
                mt pulls the tabs closer to the header; styles make the tabs smaller. */}
            {items.length > 0 && (
                <Tabs
                    defaultValue="current"
                    mt={-12}
                    styles={{
                        tab: {
                            paddingTop: 4,
                            paddingBottom: 8,
                            fontSize: "var(--mantine-font-size-sm)",
                        },
                    }}
                >
                    <Tabs.List>
                        <Tabs.Tab value="current">Current</Tabs.Tab>
                        <Tabs.Tab value="past">Past</Tabs.Tab>
                    </Tabs.List>

                    <Tabs.Panel value="current" pt={24}>
                        {current.length === 0 ? (
                            <Text c="dimmed">No active request.</Text>
                        ) : (
                            <Stack gap={24}>
                                {current.map((request) => (
                                    <CurrentRequestCard key={request.id} request={request} />
                                ))}
                            </Stack>
                        )}
                    </Tabs.Panel>

                    <Tabs.Panel value="past" pt={24}>
                        {past.length === 0 ? (
                            <Text c="dimmed">No past requests.</Text>
                        ) : (
                            <Paged items={past} noun="request">
                                {(shown) => (
                                    <Stack gap={24}>
                                        {shown.map((request) => (
                                            <RequestCard
                                                key={request.id}
                                                request={request}
                                                onOpen={() => setSelected(request)}
                                            />
                                        ))}
                                    </Stack>
                                )}
                            </Paged>
                        )}
                    </Tabs.Panel>
                </Tabs>
            )}

            {/* Popup with the full details of the clicked past request (same card as Current) */}
            <Modal
                opened={selected !== null}
                onClose={() => setSelected(null)}
                title="Request details"
                size="lg"
                centered
            >
                {selected && <CurrentRequestCard request={selected} />}
            </Modal>
        </Stack>
    );
}