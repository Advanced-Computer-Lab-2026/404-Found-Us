import { useEffect, useState } from "react";
import { Badge, Table, Text } from "@mantine/core";
import { IconInbox } from "@tabler/icons-react";
import {
    EmptyState,
    ErrorState,
    LoadingState,
    PageStack,
    Panel,
    TableFrame,
} from "../components/ui/index.tsx";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";
import { StudentProfileLink } from "../components/StudentProfileLink.tsx";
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
    const pagination = useListPagination(requests ?? []);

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
        return (
            <PageStack>
                <ErrorState message="Only advisors and coordinators can review swap requests." />
            </PageStack>
        );
    }

    return (
        <PageStack>
            <Panel
                flush
                title="Open swap requests"
                description={`Normal students asking to move into another standard group${
                    requests
                        ? ` · ${requests.length} ${requests.length === 1 ? "request" : "requests"}`
                        : ""
                }`}
            >
                {error && <ErrorState message={error} />}
                {!requests && !error && <LoadingState label="Loading swap requests…" />}
                {requests && requests.length === 0 && (
                    <EmptyState
                        icon={IconInbox}
                        title="No open whole-schedule swap requests"
                        description="Normal students asking to move into another standard group will appear here."
                    />
                )}
                {requests && requests.length > 0 && (
                    <>
                    <TableFrame>
                        <Table className="ui-table" highlightOnHover miw={640}>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th pl={20}>Student</Table.Th>
                                    <Table.Th>From</Table.Th>
                                    <Table.Th>Requested groups</Table.Th>
                                    <Table.Th>Courses</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {pagination.items.map((request) => (
                                    <Table.Tr key={request.id}>
                                        <Table.Td pl={20}>
                                            {request.student?.studentId ? (
                                            <StudentProfileLink
                                                studentId={request.student.studentId}
                                                directory="students"
                                            >
                                            <Text fw={600} fz={14}>
                                                {request.student?.fullName ?? "Student"}
                                            </Text>
                                            <Text fz={13} c="dimmed" className="ui-nowrap">
                                                {request.student?.studentId ??
                                                    request.student?.email}
                                            </Text>
                                            </StudentProfileLink>
                                            ) : (
                                                <Text fw={600} fz={14}>Student</Text>
                                            )}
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
                                                    color="gray"
                                                    mr={6}
                                                >
                                                    {group}
                                                </Badge>
                                            ))}
                                        </Table.Td>
                                        <Table.Td>
                                            {request.courseCodes.map((code) => (
                                                <Badge
                                                    key={code}
                                                    variant="light"
                                                    color="gray"
                                                    mr={6}
                                                >
                                                    {code}
                                                </Badge>
                                            ))}
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </TableFrame>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                    </>
                )}
            </Panel>
        </PageStack>
    );
}
