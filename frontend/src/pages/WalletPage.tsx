import { useEffect, useState } from "react";
import { Badge, Group, Pagination, Table, Text } from "@mantine/core";
import { IconReceiptOff } from "@tabler/icons-react";
import { ExtraHoursWalletBanner } from "../components/ExtraHoursWalletBanner.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import { getWallet, type WalletPage, type WalletTransaction } from "../api/wallet.ts";
import {
    EmptyState,
    ErrorState,
    LoadingState,
    PageStack,
    Panel,
    StatStrip,
    TableFrame,
} from "../components/ui/index.tsx";

const PAGE_SIZE = 10;

function formatMoney(amount: number, currency = "EGP"): string {
    return `${currency} ${amount.toFixed(2)}`;
}

function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

function TransactionRow({ entry, currency }: { entry: WalletTransaction; currency: string }) {
    const credit = entry.type === "credit";

    return (
        <Table.Tr>
            <Table.Td pl={20} className="ui-nowrap" fw={500}>
                {formatDate(entry.date)}
            </Table.Td>
            <Table.Td>
                <Badge color={credit ? "green" : "orange"} variant="light">
                    {credit ? "Refund Credit" : "Payment Debit"}
                </Badge>
            </Table.Td>
            <Table.Td
                className="ui-nowrap"
                fw={600}
                c={credit ? "var(--mantine-color-green-text)" : "var(--mantine-color-orange-text)"}
            >
                {credit ? "+" : "−"}
                {formatMoney(entry.amount, currency)}
            </Table.Td>
            <Table.Td>
                <Text fz={14} fw={500}>
                    {entry.reference}
                </Text>
                <Text fz={12} c="dimmed">
                    {entry.referenceKind === "request" ? "Related request" : "Related payment"}
                </Text>
            </Table.Td>
            <Table.Td pr={20} ta="right" className="ui-nowrap" fw={500}>
                {formatMoney(entry.balanceAfter, currency)}
            </Table.Td>
        </Table.Tr>
    );
}

export function WalletPage() {
    const { user } = useAuth();
    const allowed = user?.role === "Advising Student";
    const [page, setPage] = useState(1);
    const [wallet, setWallet] = useState<WalletPage | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!allowed) return;

        let cancelled = false;

        getWallet(page, PAGE_SIZE)
            .then((result) => {
                if (!cancelled) setWallet(result);
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof ApiError ? err.message : "Something went wrong");
                }
            });

        return () => {
            cancelled = true;
        };
    }, [allowed, page]);

    return (
        <PageStack>
            {error && <ErrorState message={error} />}

            {allowed && <ExtraHoursWalletBanner />}

            {!allowed && (
                <EmptyState
                    title="Wallet is for advising students"
                    description="Extra-hours refunds and payments are only available on advising accounts."
                />
            )}

            {allowed && !error && !wallet && <LoadingState />}

            {allowed && wallet && (
                <>
                    <StatStrip
                        items={[
                            {
                                label: "Current balance",
                                value: formatMoney(wallet.balance, wallet.currency),
                                tone: "brand",
                            },
                        ]}
                    />

                    <Panel
                        flush
                        title="Transaction history"
                        description={`${wallet.pagination.total} ${wallet.pagination.total === 1 ? "record" : "records"}`}
                    >
                        {wallet.transactions.length === 0 ? (
                            <EmptyState
                                icon={IconReceiptOff}
                                title="No wallet activity yet"
                                description="Refund credits and payment debits will appear here."
                            />
                        ) : (
                            <TableFrame>
                                <Table className="ui-table" miw={720}>
                                    <Table.Thead>
                                        <Table.Tr>
                                            <Table.Th pl={20}>Date</Table.Th>
                                            <Table.Th>Transaction type</Table.Th>
                                            <Table.Th>Amount</Table.Th>
                                            <Table.Th>Related reference</Table.Th>
                                            <Table.Th pr={20} ta="right">
                                                Resulting balance
                                            </Table.Th>
                                        </Table.Tr>
                                    </Table.Thead>
                                    <Table.Tbody>
                                        {wallet.transactions.map((entry) => (
                                            <TransactionRow
                                                key={entry.id}
                                                entry={entry}
                                                currency={wallet.currency}
                                            />
                                        ))}
                                    </Table.Tbody>
                                </Table>
                            </TableFrame>
                        )}

                        {wallet.pagination.totalPages > 1 && (
                            <Group justify="flex-end" px={20} py={12}>
                                <Pagination
                                    value={wallet.pagination.page}
                                    onChange={setPage}
                                    total={wallet.pagination.totalPages}
                                />
                            </Group>
                        )}
                    </Panel>
                </>
            )}
        </PageStack>
    );
}
