import { useEffect, useState } from "react";
import { Alert, Badge, Center, Group, Loader, Pagination, Paper, Stack, Table, Text } from "@mantine/core";
import "./extraHoursRequests.css";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getFinancialRecords,
    type FinancialRecordsPage as RecordsPage,
    type FinancialRecordStatus,
} from "../api/financialRecords.ts";

const money = (cents: number) =>
    `EGP ${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatDate = (value: string) =>
    new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const STATUS_COLORS: Record<FinancialRecordStatus, string> = {
    Paid: "green",
    Deferred: "blue",
    Pending: "orange",
    Failed: "red",
    Cancelled: "red",
    Refunded: "grape",
    "Deferred Charge Cancelled": "gray",
};

// Req 98: Coordinator / Administrator view a list of extra-hours financial records.
export function FinancialRecordsPage() {
    const { user } = useAuth();
    const allowed = ["Coordinator", "Administrator"].includes(user?.role ?? "");
    const [data, setData] = useState<RecordsPage | null>(null);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        setLoading(true);
        setError(null);
        getFinancialRecords(page)
            .then((result) => {
                if (!cancelled) setData(result);
            })
            .catch((err: unknown) => {
                if (!cancelled)
                    setError(err instanceof Error ? err.message : "Unable to load financial records.");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [allowed, page]);

    if (!allowed) {
        return <Alert color="red">Only coordinators and administrators can view financial records.</Alert>;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }} className="extra-hours-requests-page">
            <AppHeader
                title="Financial records"
                subtitle="Extra-hours payments, deferred charges and reversals"
            />

            {error && <Alert color="red">{error}</Alert>}

            <Paper radius="xl" p="lg">
                <Stack gap="md">
                    <Group justify="space-between">
                        <Text fw={600}>Extra-hours financial records</Text>
                        {data && <Badge variant="light">{data.pagination.total} records</Badge>}
                    </Group>

                    {loading ? (
                        <Center p="xl">
                            <Loader />
                        </Center>
                    ) : !data || data.records.length === 0 ? (
                        <Text c="dimmed" ta="center" py="xl">
                            No financial records found.
                        </Text>
                    ) : (
                        <>
                            <Table.ScrollContainer minWidth={900}>
                                <Table highlightOnHover verticalSpacing={16} horizontalSpacing={14}>
                                    <Table.Thead>
                                        <Table.Tr>
                                            <Table.Th>Student</Table.Th>
                                            <Table.Th>Request</Table.Th>
                                            <Table.Th ta="right">Amount</Table.Th>
                                            <Table.Th>Settlement option</Table.Th>
                                            <Table.Th>Reference</Table.Th>
                                            <Table.Th>Date</Table.Th>
                                            <Table.Th>Status</Table.Th>
                                        </Table.Tr>
                                    </Table.Thead>
                                    <Table.Tbody>
                                        {data.records.map((record) => (
                                            <Table.Tr key={record._id}>
                                                <Table.Td>
                                                    <Text size="sm">
                                                        {record.student?.fullName ?? "Unavailable"}
                                                    </Text>
                                                    <Text size="xs" c="dimmed">
                                                        {record.student?.studentId ?? "No student ID"}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td>
                                                    <Text size="sm" ff="monospace" title={record.requestId}>
                                                        …{record.requestId.slice(-8)}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td ta="right">
                                                    <Text size="sm" fw={600}>
                                                        {money(record.amountCents)}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td>{record.settlementOption}</Table.Td>
                                                <Table.Td>
                                                    <Text size="xs" c="dimmed">
                                                        {record.referenceKind}
                                                    </Text>
                                                    <Text size="sm" style={{ overflowWrap: "anywhere" }}>
                                                        {record.reference}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td>{formatDate(record.relevantDate)}</Table.Td>
                                                <Table.Td>
                                                    <Badge
                                                        color={STATUS_COLORS[record.status]}
                                                        variant="light"
                                                        tt="none"
                                                    >
                                                        {record.status}
                                                    </Badge>
                                                </Table.Td>
                                            </Table.Tr>
                                        ))}
                                    </Table.Tbody>
                                </Table>
                            </Table.ScrollContainer>
                            <Group justify="space-between">
                                <Text size="xs" c="dimmed">
                                    Page {data.pagination.page} of {data.pagination.totalPages}
                                </Text>
                                <Pagination
                                    total={data.pagination.totalPages}
                                    value={data.pagination.page}
                                    onChange={setPage}
                                    radius="md"
                                    size="sm"
                                />
                            </Group>
                        </>
                    )}
                </Stack>
            </Paper>
        </Stack>
    );
}