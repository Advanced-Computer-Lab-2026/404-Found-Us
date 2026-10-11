import { useEffect, useState } from "react";
import { Alert, Badge, Box, Center, Loader, Paper, Stack, Table, Text } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { ApiError } from "../api/client.ts";
import {
    getSwapRequests,
    type MonitoredSwapRequest,
    type SwapRequestStatus,
} from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";

const STATUS_COLOR: Record<SwapRequestStatus, string> = {
    open: "brand",
    completed: "green",
    withdrawn: "gray",
    expired: "red",
};

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

function formatDate(value: string | null): string {
    return value ? new Date(value).toLocaleDateString() : "—";
}

/**
 * Req 122: coordinators follow whole-schedule swaps. Swaps are completed
 * between students, so there is nothing here to approve or reject.
 */
export function SwapRequestsPage() {
    const { user } = useAuth();
    const isCoordinator = user?.role === "Coordinator";
    const [requests, setRequests] = useState<MonitoredSwapRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!isCoordinator) return;
        let cancelled = false;
        getSwapRequests()
            .then((result) => {
                if (!cancelled) setRequests(result.requests);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [isCoordinator]);

    if (!isCoordinator) {
        return <Alert color="red">Only coordinators can view whole-schedule swap activity.</Alert>;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Swap requests"
                subtitle="Whole-schedule swaps between normal students (view only)"
            />
            <Alert color="brand" radius="lg">
                Students complete swaps with each other. Advisors and coordinators do not approve
                or reject them.
            </Alert>
            {error && <Alert color="red">{error}</Alert>}
            {!requests && !error && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}
            {requests && requests.length === 0 && (
                <Paper radius="xl" p={32}>
                    <Text c="dimmed">No whole-schedule swap requests yet.</Text>
                </Paper>
            )}
            {requests && requests.length > 0 && (
                <Paper radius="xl" p={24}>
                    <Box style={{ overflowX: "auto" }}>
                        <Table miw={760}>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Student</Table.Th>
                                    <Table.Th>From</Table.Th>
                                    <Table.Th>Desired</Table.Th>
                                    <Table.Th>Status</Table.Th>
                                    <Table.Th>Swapped with</Table.Th>
                                    <Table.Th>Submitted</Table.Th>
                                    <Table.Th>Closed</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {requests.map((request) => (
                                    <Table.Tr key={request.id}>
                                        <Table.Td>
                                            <Text fw={600}>
                                                {request.student?.fullName ?? "Student"}
                                            </Text>
                                            <Text fz={13} c="dimmed">
                                                {request.student?.studentId ??
                                                    request.student?.email}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>{request.fromGroup}</Table.Td>
                                        <Table.Td>{request.desiredGroups.join(", ")}</Table.Td>
                                        <Table.Td>
                                            <Badge
                                                variant="light"
                                                color={STATUS_COLOR[request.status]}
                                                tt="capitalize"
                                            >
                                                {request.status}
                                            </Badge>
                                        </Table.Td>
                                        <Table.Td>
                                            {request.completedBy
                                                ? `${request.completedBy.fullName} (now in ${request.fromGroup}); requester moved to ${request.toGroup}`
                                                : "—"}
                                        </Table.Td>
                                        <Table.Td>{formatDate(request.createdAt)}</Table.Td>
                                        <Table.Td>{formatDate(request.closedAt)}</Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </Box>
                </Paper>
            )}
        </Stack>
    );
}
