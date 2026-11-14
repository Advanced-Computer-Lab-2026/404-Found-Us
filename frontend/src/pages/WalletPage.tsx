import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Center,
    Flex,
    Group,
    Loader,
    Pagination,
    Paper,
    Stack,
    Text,
} from "@mantine/core";
import { IconReceiptOff, IconWallet } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ExtraHoursWalletBanner } from "../components/ExtraHoursWalletBanner.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import { getWallet, type WalletPage, type WalletTransaction } from "../api/wallet.ts";
import { ExtraHoursPaymentsPanel } from "../components/ExtraHoursPaymentsPanel.tsx";

const PAGE_SIZE = 8;
const COLUMNS = "minmax(140px, 1fr) minmax(150px, 1fr) 140px minmax(180px, 1.4fr) 150px";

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

function HeaderCell({ label }: { label: string }) {
    return (
        <Text fz={11} fw={500} c="dimmed" tt="uppercase" lts={0.6}>
            {label}
        </Text>
    );
}

function TransactionRow({
    entry,
    last,
    currency,
}: {
    entry: WalletTransaction;
    last: boolean;
    currency: string;
}) {
    const credit = entry.type === "credit";

    return (
        <Box
            px="lg"
            py={16}
            style={{
                display: "grid",
                gridTemplateColumns: COLUMNS,
                alignItems: "center",
                columnGap: 12,
                borderBottom: last ? undefined : "1px solid var(--mantine-color-gray-2)",
            }}
        >
            <Text fz={14} fw={500}>
                {formatDate(entry.date)}
            </Text>
            <Badge color={credit ? "green" : "orange"} variant="light" w="fit-content">
                {credit ? "Refund Credit" : "Payment Debit"}
            </Badge>
            <Text fz={14} fw={600} c={credit ? "green.8" : "orange.8"}>
                {credit ? "+" : "−"}
                {formatMoney(entry.amount, currency)}
            </Text>
            <Box>
                <Text fz={14} fw={500}>
                    {entry.reference}
                </Text>
                <Text fz={12} c="dimmed">
                    {entry.referenceKind === "request" ? "Related request" : "Related payment"}
                </Text>
            </Box>
            <Text fz={14} fw={500}>
                {formatMoney(entry.balanceAfter, currency)}
            </Text>
        </Box>
    );
}

export function WalletPage() {
    const { user } = useAuth();
    const allowed = user?.role === "Advising Student" || user?.role === "Normal Student";
    const [page, setPage] = useState(1);
    const [refresh, setRefresh] = useState(0);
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
    }, [allowed, page, refresh]);

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Wallet & payments"
                subtitle="Your current balance and every refund credit or payment debit"
            />

            {error && <Alert color="red">{error}</Alert>}

            {allowed && wallet && <ExtraHoursWalletBanner />}
            {allowed && wallet && <ExtraHoursPaymentsPanel onSettled={() => setRefresh((value) => value + 1)} />}

            {!allowed && (
                <Paper radius="xl" p={32}>
                    <Text fw={600}>Student wallet access required</Text>
                    <Text fz={14} c="dimmed">
                        Extra-hours payments are available for advising students and normal students with bachelor-course charges.
                    </Text>
                </Paper>
            )}

            {allowed && !error && !wallet && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}

            {allowed && wallet && (
                <Stack gap={24}>
                    <Paper radius="xl" p={24}>
                        <Group gap={16} align="flex-start">
                            <Box
                                w={48}
                                h={48}
                                bg="brand.0"
                                style={{
                                    borderRadius: 14,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                }}
                            >
                                <IconWallet size={22} color="var(--mantine-color-brand-6)" />
                            </Box>
                            <Box>
                                <Text fz={13} c="dimmed">
                                    Current balance
                                </Text>
                                <Text fz={32} fw={700} lh={1.2}>
                                    {formatMoney(wallet.balance, wallet.currency)}
                                </Text>
                            </Box>
                        </Group>
                    </Paper>

                    <Paper radius="xl" p={24}>
                        <Stack gap={16}>
                            <Flex justify="space-between" align="center" wrap="wrap" gap={8}>
                                <Text fz={16} fw={600}>
                                    Transaction history
                                </Text>
                                <Text fz={13} c="dimmed">
                                    {wallet.pagination.total}{" "}
                                    {wallet.pagination.total === 1 ? "record" : "records"}
                                </Text>
                            </Flex>

                            <Box
                                style={{
                                    border: "1px solid var(--mantine-color-gray-2)",
                                    borderRadius: 18,
                                    overflow: "hidden",
                                }}
                            >
                                {wallet.transactions.length === 0 ? (
                                    <Stack align="center" gap={8} py={48}>
                                        <IconReceiptOff
                                            size={28}
                                            color="var(--mantine-color-gray-5)"
                                        />
                                        <Text fw={600}>No wallet activity yet</Text>
                                        <Text fz={14} c="dimmed">
                                            Refund credits and payment debits will appear here.
                                        </Text>
                                    </Stack>
                                ) : (
                                    <>
                                        <Box
                                            px="lg"
                                            py={14}
                                            bg="gray.0"
                                            style={{
                                                borderBottom:
                                                    "1px solid var(--mantine-color-gray-2)",
                                                display: "grid",
                                                gridTemplateColumns: COLUMNS,
                                                columnGap: 12,
                                            }}
                                        >
                                            <HeaderCell label="Date" />
                                            <HeaderCell label="Transaction type" />
                                            <HeaderCell label="Amount" />
                                            <HeaderCell label="Related reference" />
                                            <HeaderCell label="Resulting balance" />
                                        </Box>
                                        {wallet.transactions.map((entry, index) => (
                                            <TransactionRow
                                                key={entry.id}
                                                entry={entry}
                                                last={index === wallet.transactions.length - 1}
                                                currency={wallet.currency}
                                            />
                                        ))}
                                    </>
                                )}
                            </Box>

                            {wallet.pagination.totalPages > 1 && (
                                <Flex justify="flex-end">
                                    <Pagination
                                        value={wallet.pagination.page}
                                        onChange={setPage}
                                        total={wallet.pagination.totalPages}
                                        radius="md"
                                        color="brand"
                                    />
                                </Flex>
                            )}
                        </Stack>
                    </Paper>
                </Stack>
            )}
        </Stack>
    );
}
