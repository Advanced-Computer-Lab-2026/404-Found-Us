import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Center,
    Group,
    Loader,
    Paper,
    Stack,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import { useNavigate } from "react-router";
import { IconSearch } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ApiError } from "../api/client.ts";
import { getSwapRequests, type StaffSwapRequest } from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

export function SwapRequestsPage() {
    const { user } = useAuth();
    const [requests, setRequests] = useState<StaffSwapRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const navigate = useNavigate();
    const visible = requests?.filter((request) =>
        `${request.student?.fullName ?? ""} ${request.student?.studentId ?? ""} ${request.fromGroup} ${request.toGroup} ${request.desiredGroups?.join(" ") ?? ""} ${request.courseCodes.join(" ")}`
            .toLowerCase()
            .includes(search.toLowerCase()),
    );

    useEffect(() => {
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
    }, []);

    if (user?.role !== "Advisor" && user?.role !== "Coordinator") {
        return <Alert color="red">Only advisors and coordinators can review swap requests.</Alert>;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Swap requests"
                subtitle="Normal students asking to move into another standard group"
            />
            <Paper p="lg" radius="lg" withBorder>
                <Group justify="space-between" mb={16}>
                    <Text fw={700}>Open swap requests</Text>
                    <Badge variant="light">{visible?.length ?? 0} requests</Badge>
                </Group>
                <TextInput
                    aria-label="Search swap requests"
                    placeholder="Search by student, group, or course"
                    leftSection={<IconSearch size={17} />}
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                />
            </Paper>
            {error && <Alert color="red">{error}</Alert>}
            {!requests && !error && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}
            {requests && requests.length === 0 && (
                <Paper radius="xl" p={32}>
                    <Text c="dimmed">No open whole-schedule swap requests.</Text>
                </Paper>
            )}
            {requests && requests.length > 0 && (
                <Paper radius="xl" p={24}>
                    {visible?.length === 0 && (
                        <Text c="dimmed" ta="center" py={24}>
                            No requests match your search.
                        </Text>
                    )}
                    <Table.ScrollContainer minWidth={700}>
                        <Table>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Student</Table.Th>
                                    <Table.Th>From</Table.Th>
                                    <Table.Th>Requested groups</Table.Th>
                                    <Table.Th>Courses</Table.Th>
                                    <Table.Th>Actions</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {visible?.map((request) => (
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
                                        <Table.Td>
                                            {(request.desiredGroups?.length
                                                ? request.desiredGroups
                                                : [request.toGroup]
                                            ).map((group) => (
                                                <Badge
                                                    key={group}
                                                    variant="light"
                                                    color="brand"
                                                    mr={6}
                                                >
                                                    {group}
                                                </Badge>
                                            ))}
                                        </Table.Td>
                                        <Table.Td>
                                            {request.courseCodes.map((code) => (
                                                <Badge key={code} variant="light" mr={6}>
                                                    {code}
                                                </Badge>
                                            ))}
                                        </Table.Td>
                                        <Table.Td>
                                            <Button
                                                variant="light"
                                                size="xs"
                                                disabled={!request.student?.studentId}
                                                onClick={() =>
                                                    navigate(
                                                        `/students/${encodeURIComponent(request.student!.studentId!)}`,
                                                    )
                                                }
                                            >
                                                View student
                                            </Button>
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </Table.ScrollContainer>
                </Paper>
            )}
        </Stack>
    );
}
