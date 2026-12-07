import { useEffect, useState } from "react";
import { Avatar, Group, Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import {
    getPoints,
    getRedemptions,
    type LedgerEntry,
    type Pagination,
    type Redemption,
} from "../../api/rewards.ts";
import { DataTable } from "../ui/DataTable.tsx";
import { ErrorState, LoadingState } from "../ui/PageStates.tsx";
import { SectionLabel } from "../ui/index.tsx";
import { errorMessage } from "../../utils/errors.ts";
import { formatDate, formatDateTime } from "../../utils/format.ts";
import { VoucherCode } from "./VoucherCode.tsx";

const PAGE_SIZE = 10;

/** Codes the student has redeemed, newest first. */
function MyVouchers() {
    const [redemptions, setRedemptions] = useState<Redemption[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let cancelled = false;
        getRedemptions()
            .then((list) => {
                if (cancelled) return;
                setRedemptions(list);
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [reload]);

    if (error) {
        return (
            <ErrorState
                message={error}
                onRetry={() => {
                    setError(null);
                    setRedemptions(null);
                    setReload((count) => count + 1);
                }}
            />
        );
    }
    if (!redemptions) return <LoadingState variant="list" rows={2} />;
    if (redemptions.length === 0) {
        return (
            <Text fz="sm" c="dimmed">
                You haven't redeemed a voucher yet. Codes you redeem stay here.
            </Text>
        );
    }

    return (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
            {redemptions.map((entry) => (
                <Paper key={entry.id} withBorder radius="lg" p="md">
                    <Stack gap="sm">
                        <Group justify="space-between" wrap="nowrap" align="flex-start">
                            <Group gap="sm" wrap="nowrap" miw={0}>
                                <Avatar src={entry.sponsor?.logoUrl} radius="md" size={32}>
                                    {entry.sponsor?.name.slice(0, 2).toUpperCase()}
                                </Avatar>
                                <div style={{ minWidth: 0 }}>
                                    <Text fz="sm" fw={600} truncate>
                                        {entry.voucherTitle}
                                    </Text>
                                    <Text fz="xs" c="dimmed" truncate>
                                        {entry.sponsor?.name ?? "Sponsor"} · {entry.costPoints} pts
                                    </Text>
                                </div>
                            </Group>
                            <Text fz="xs" c="dimmed" style={{ flexShrink: 0 }}>
                                {formatDate(entry.redeemedAt)}
                            </Text>
                        </Group>
                        <VoucherCode code={entry.code} />
                    </Stack>
                </Paper>
            ))}
        </SimpleGrid>
    );
}

/** Every points change, newest first, paged by the server. */
function PointsActivity() {
    const [page, setPage] = useState(1);
    const [entries, setEntries] = useState<LedgerEntry[] | null>(null);
    const [pagination, setPagination] = useState<Pagination | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let cancelled = false;
        getPoints(page, PAGE_SIZE)
            .then((result) => {
                if (cancelled) return;
                setEntries(result.entries);
                setPagination(result.pagination);
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [page, reload]);

    return (
        <DataTable<LedgerEntry>
            rows={entries}
            rowKey={(entry) => entry.id}
            error={error}
            onRetry={() => {
                setError(null);
                setEntries(null);
                setReload((count) => count + 1);
            }}
            noun="change"
            minWidth={520}
            pagination={
                pagination
                    ? {
                          page,
                          totalPages: pagination.totalPages,
                          total: pagination.total,
                          onChange: setPage,
                      }
                    : undefined
            }
            empty={{
                title: "No points yet",
                text: "Points you earn from tasks and spend on vouchers will appear here.",
            }}
            columns={[
                {
                    key: "delta",
                    header: "Points",
                    width: 110,
                    nowrap: true,
                    render: (entry) => (
                        <Text fz="sm" fw={650} c={entry.delta > 0 ? "green.8" : "orange.8"}>
                            {entry.delta > 0 ? "+" : "−"}
                            {Math.abs(entry.delta)}
                        </Text>
                    ),
                },
                {
                    key: "reason",
                    header: "For",
                    align: "left",
                    render: (entry) => <Text fz="sm">{entry.reason}</Text>,
                },
                {
                    key: "date",
                    header: "Date",
                    width: 190,
                    nowrap: true,
                    render: (entry) => (
                        <Text fz="sm" c="dimmed">
                            {formatDateTime(entry.date)}
                        </Text>
                    ),
                },
            ]}
        />
    );
}

export function HistoryTab() {
    return (
        <Stack gap="xl">
            <Stack gap="sm">
                <SectionLabel>My vouchers</SectionLabel>
                <MyVouchers />
            </Stack>
            <Stack gap="sm">
                <SectionLabel>Points activity</SectionLabel>
                <PointsActivity />
            </Stack>
        </Stack>
    );
}
