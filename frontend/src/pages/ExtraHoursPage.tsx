import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Alert, Badge, Box, Center, Group, Loader, Paper, Stack, Text, UnstyledButton } from "@mantine/core";
import { IconChevronRight, IconClockPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ExtraHoursWalletBanner } from "../components/ExtraHoursWalletBanner.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import {
    extraHoursStatusColor,
    formatDate,
    formatMoney,
    listMyExtraHours,
    type MyExtraHoursRequest,
} from "../api/myExtraHours.ts";

function RequestRow({ request, onOpen }: { request: MyExtraHoursRequest; onOpen: () => void }) {
    const codes = request.courses.map((c) => c.courseCode).join(", ");
    return (
        <UnstyledButton onClick={onOpen} w="100%">
            <Paper radius="xl" p={20} withBorder>
                <Group justify="space-between" wrap="nowrap" gap={16}>
                    <Box style={{ minWidth: 0 }}>
                        <Group gap={10} mb={4}>
                            <Text fz={15} fw={600}>
                                {codes || "Extra hours request"}
                            </Text>
                            <Badge color={extraHoursStatusColor(request.status)} variant="light">
                                {request.status}
                            </Badge>
                        </Group>
                        <Text fz={13} c="dimmed">
                            Submitted {formatDate(request.submittedAt)}
                            {request.advisorName ? ` by ${request.advisorName}` : ""}
                        </Text>
                    </Box>
                    <Group gap={20} wrap="nowrap">
                        <Box ta="right">
                            <Text fz={13} c="dimmed">
                                {request.totalHours} {request.totalHours === 1 ? "hour" : "hours"}
                            </Text>
                            <Text fz={15} fw={600}>
                                {formatMoney(request.totalCost, request.currency)}
                            </Text>
                        </Box>
                        <IconChevronRight size={18} color="var(--mantine-color-gray-5)" />
                    </Group>
                </Group>
            </Paper>
        </UnstyledButton>
    );
}

export function ExtraHoursPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const allowed = user?.role === "Advising Student";
    const [requests, setRequests] = useState<MyExtraHoursRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        listMyExtraHours()
            .then((result) => {
                if (!cancelled) setRequests(result.requests);
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof ApiError ? err.message : "Something went wrong");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [allowed]);

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Extra hours"
                subtitle="Extra-hours requests your Advisor submitted for you, and how you settle them"
            />

            {error && <Alert color="red">{error}</Alert>}

            {!allowed && (
                <Paper radius="xl" p={32}>
                    <Text fw={600}>Extra hours are for advising students</Text>
                    <Text fz={14} c="dimmed">
                        Extra-hours requests are only available on advising accounts.
                    </Text>
                </Paper>
            )}

            {allowed && <ExtraHoursWalletBanner />}

            {allowed && !error && !requests && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}

            {allowed && requests && requests.length === 0 && (
                <Paper radius="xl" p={24}>
                    <Stack align="center" gap={8} py={48}>
                        <IconClockPlus size={28} color="var(--mantine-color-gray-5)" />
                        <Text fw={600}>No extra-hours requests yet</Text>
                        <Text fz={14} c="dimmed" ta="center">
                            When your Advisor requests extra hours and the Coordinator approves them,
                            the request will appear here for you to settle.
                        </Text>
                    </Stack>
                </Paper>
            )}

            {allowed && requests && requests.length > 0 && (
                <Stack gap={12}>
                    {requests.map((request) => (
                        <RequestRow
                            key={request.id}
                            request={request}
                            onOpen={() => navigate(`/extra-hours/${request.id}`)}
                        />
                    ))}
                </Stack>
            )}
        </Stack>
    );
}
