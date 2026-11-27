import { useEffect, useState } from "react";
import { Badge, Paper, Stack, Text } from "@mantine/core";
import { IconWallet } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import { getWallet, type WalletPage, type WalletTransaction } from "../api/wallet.ts";
import { ExtraHoursPaymentsPanel } from "../components/ExtraHoursPaymentsPanel.tsx";
import { CenteredLoader, WALLET_PAGE_SIZE } from "../components/PagedList.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { errorMessage } from "../utils/errors.ts";
import { formatDate } from "../utils/format.ts";
import { ErrorState } from "../components/ui/PageStates.tsx";

function formatMoney(amount: number, currency = "EGP"): string {
    return `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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
    // Req 89: amount first, then what it was for, its type, the date and the
    // resulting balance, all in the list itself; so there is no card here.
    return (
        <DataTable<WalletTransaction>
            rows={wallet.transactions}
            rowKey={(entry) => entry.id}
            loading={loading}
            noun="transaction"
            minWidth={600}
            pagination={{
                page,
                totalPages: wallet.pagination.totalPages,
                total: wallet.pagination.total,
                onChange: onPageChange,
            }}
            empty={{
                title: "No wallet activity yet",
                text: "Refund credits and payment debits will appear here.",
            }}
            columns={[
                {
                    key: "amount",
                    header: "Amount",
                    width: "17%",
                    nowrap: true,
                    render: (entry) => (
                        <Text fz="sm" fw={600} c={entry.type === "credit" ? "green.8" : "orange.8"}>
                            {entry.type === "credit" ? "+" : "−"}
                            {formatMoney(entry.amount, wallet.currency)}
                        </Text>
                    ),
                },
                {
                    // Req 89: what the money was for, in words, and its term.
                    key: "related",
                    header: "Related to",
                    width: "33%",
                    render: (entry) => (
                        <div>
                            <Text fz="sm" fw={500}>
                                {entry.description}
                            </Text>
                            {entry.termName && (
                                <Text fz="xs" c="dimmed">
                                    {entry.termName}
                                </Text>
                            )}
                        </div>
                    ),
                },
                {
                    key: "type",
                    header: "Type",
                    width: "13%",
                    nowrap: true,
                    render: (entry) => (
                        // Short labels, so the badge never cuts off.
                        <Badge
                            color={entry.type === "credit" ? "green" : "orange"}
                            variant="light"
                            tt="none"
                            // The label itself must not truncate ("Pay…").
                            styles={{ label: { overflow: "visible", textOverflow: "clip" } }}
                        >
                            {entry.type === "credit" ? "Refund" : "Payment"}
                        </Badge>
                    ),
                },
                {
                    key: "date",
                    header: "Date",
                    width: "17%",
                    nowrap: true,
                    render: (entry) => formatDate(entry.date),
                },
                {
                    key: "balance",
                    header: "Balance after",
                    width: "20%",
                    nowrap: true,
                    render: (entry) => formatMoney(entry.balanceAfter, wallet.currency),
                },
            ]}
        />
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
                setError(errorMessage(err));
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

            {error && <ErrorState message={error} />}

            {!allowed && (
                <Paper p={32}>
                    <Text fw={600}>Student wallet access required</Text>
                    <Text fz="sm" c="dimmed">
                        Extra-hours payments are available for advising students and normal students
                        with bachelor-course charges.
                    </Text>
                </Paper>
            )}

            {allowed && nothingToPay && (
                <Paper p={48}>
                    <Stack align="center" gap={8}>
                        <IconWallet size={32} color="var(--mantine-color-gray-5)" />
                        <Text fw={600} fz="md">
                            Nothing to pay
                        </Text>
                        <Text fz="sm" c="dimmed" ta="center" maw={460}>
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
                    // Req 89: the balance leads the page's summary.
                    balance={formatMoney(wallet.balance, wallet.currency)}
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
