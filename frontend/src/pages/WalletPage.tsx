import { useEffect, useState } from "react";
import { Alert, Badge, Box, Group, Paper, Stack, Table, Text } from "@mantine/core";
import { IconReceiptOff, IconWallet } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import { getWallet, type WalletPage } from "../api/wallet.ts";
import { ExtraHoursPaymentsPanel } from "../components/ExtraHoursPaymentsPanel.tsx";
import { CenteredLoader, PagedList, WALLET_PAGE_SIZE } from "../components/PagedList.tsx";
import { EmptyList, ListFrame, LIST_TABLE_PROPS } from "../components/ListFrame.tsx";

function formatMoney(amount: number, currency = "EGP"): string {
    return `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

/** The wallet balance, the first thing on the page. */
function BalanceCard({ balance, currency }: { balance: number; currency: string }) {
    return (
        <Paper radius="xl" p={24}>
            <Group gap={16} align="center" wrap="nowrap">
                <Box
                    w={48}
                    h={48}
                    bg="brand.0"
                    style={{
                        borderRadius: 14,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                    }}
                >
                    <IconWallet size={22} color="var(--mantine-color-brand-6)" />
                </Box>
                <Box>
                    <Text fz={13} c="dimmed">
                        Wallet balance
                    </Text>
                    <Text fz={32} fw={700} lh={1.2}>
                        {formatMoney(balance, currency)}
                    </Text>
                    <Text fz={12} c="dimmed">
                        Refunds are credited here and can pay for extra hours.
                    </Text>
                </Box>
            </Group>
        </Paper>
    );
}

/** Every refund credit and payment debit of the wallet. */
function WalletTransactions({
    wallet,
    page,
    loading,
    onPageChange,
}: {
    wallet: WalletPage;
    /** The page asked for, which may not have arrived yet. */
    page: number;
    loading: boolean;
    onPageChange: (page: number) => void;
}) {
    return (
        <PagedList
            height="fill"
            page={page}
            loading={loading}
            totalPages={wallet.pagination.totalPages}
            total={wallet.pagination.total}
            noun="transaction"
            onPageChange={onPageChange}
        >
            {wallet.transactions.length === 0 ? (
                <EmptyList
                    icon={<IconReceiptOff size={28} color="var(--mantine-color-gray-5)" />}
                    title="No wallet activity yet"
                    text="Refund credits and payment debits will appear here."
                />
            ) : (
                <ListFrame>
                    <Table.ScrollContainer minWidth={760}>
                        <Table {...LIST_TABLE_PROPS}>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Date / reference</Table.Th>
                                    <Table.Th>Transaction type</Table.Th>
                                    <Table.Th ta="right">Amount</Table.Th>
                                    <Table.Th ta="right">Resulting balance</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {wallet.transactions.map((entry) => {
                                    const credit = entry.type === "credit";
                                    return (
                                        <Table.Tr key={entry.id}>
                                            <Table.Td>
                                                <Text size="sm">{formatDate(entry.date)}</Text>
                                                <Text size="xs" c="dimmed" mt={3}>
                                                    {entry.reference} ·{" "}
                                                    {entry.referenceKind === "request"
                                                        ? "related request"
                                                        : "related payment"}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td>
                                                <Badge
                                                    color={credit ? "green" : "orange"}
                                                    variant="light"
                                                    tt="none"
                                                >
                                                    {credit ? "Refund credit" : "Payment debit"}
                                                </Badge>
                                            </Table.Td>
                                            <Table.Td ta="right">
                                                <Text
                                                    fw={600}
                                                    size="sm"
                                                    c={credit ? "green.8" : "orange.8"}
                                                >
                                                    {credit ? "+" : "−"}
                                                    {formatMoney(entry.amount, wallet.currency)}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td ta="right">
                                                <Text size="sm">
                                                    {formatMoney(
                                                        entry.balanceAfter,
                                                        wallet.currency,
                                                    )}
                                                </Text>
                                            </Table.Td>
                                        </Table.Tr>
                                    );
                                })}
                            </Table.Tbody>
                        </Table>
                    </Table.ScrollContainer>
                </ListFrame>
            )}
        </PagedList>
    );
}

export function WalletPage() {
    const { user } = useAuth();
    const allowed = user?.role === "Advising Student" || user?.role === "Normal Student";
    const [page, setPage] = useState(1);
    const [refresh, setRefresh] = useState(0);
    const [wallet, setWallet] = useState<WalletPage | null>(null);
    // The page the shown transactions belong to. It differs from `page` while
    // a newly chosen page is still loading.
    const [loadedPage, setLoadedPage] = useState(1);
    const [error, setError] = useState<string | null>(null);
    // A normal student only has a wallet once bachelor accompanying courses
    // were requested for them. Until then there is simply nothing to show.
    const [nothingToPay, setNothingToPay] = useState(false);

    useEffect(() => {
        if (!allowed) return;

        let cancelled = false;

        getWallet(page, WALLET_PAGE_SIZE)
            .then((result) => {
                if (cancelled) return;
                setWallet(result);
                setLoadedPage(page);
                setError(null);
                setNothingToPay(false);
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                setLoadedPage(page);
                if (
                    err instanceof ApiError &&
                    err.status === 403 &&
                    user?.role === "Normal Student"
                ) {
                    setNothingToPay(true);
                    return;
                }
                setError(err instanceof ApiError ? err.message : "Something went wrong");
            });

        return () => {
            cancelled = true;
        };
    }, [allowed, page, refresh, user?.role]);

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Wallet & payments"
                subtitle="Your balance, extra-hours requests and every payment"
            />

            {error && <Alert color="red">{error}</Alert>}

            {!allowed && (
                <Paper radius="xl" p={32}>
                    <Text fw={600}>Student wallet access required</Text>
                    <Text fz={14} c="dimmed">
                        Extra-hours payments are available for advising students and normal students
                        with bachelor-course charges.
                    </Text>
                </Paper>
            )}

            {allowed && nothingToPay && (
                <Paper radius="xl" p={48}>
                    <Stack align="center" gap={8}>
                        <IconWallet size={32} color="var(--mantine-color-gray-5)" />
                        <Text fw={600} fz={17}>
                            Nothing to pay
                        </Text>
                        <Text fz={14} c="dimmed" ta="center" maw={460}>
                            You have no charges. If bachelor accompanying courses are requested for
                            you, their cost, your payment options and your wallet appear here.
                        </Text>
                    </Stack>
                </Paper>
            )}

            {allowed && !error && !nothingToPay && !wallet && <CenteredLoader />}

            {allowed && wallet && (
                <ExtraHoursPaymentsPanel
                    onSettled={() => setRefresh((value) => value + 1)}
                    balanceCard={
                        <BalanceCard balance={wallet.balance} currency={wallet.currency} />
                    }
                    historyKey={refresh}
                    walletTab={
                        <WalletTransactions
                            wallet={wallet}
                            page={page}
                            loading={loadedPage !== page}
                            onPageChange={setPage}
                        />
                    }
                />
            )}
        </Stack>
    );
}
