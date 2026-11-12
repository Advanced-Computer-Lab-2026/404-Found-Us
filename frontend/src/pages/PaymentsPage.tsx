import { useEffect, useState } from "react";
import { Alert, Badge, Box, Center, Flex, Loader, Pagination, Paper, Stack, Text } from "@mantine/core";
import { IconReceiptOff } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import { getPayments, type PaymentsPage, type PaymentStatus } from "../api/payments.ts";

const PAGE_SIZE = 8;
const COLUMNS = "minmax(120px, 1fr) minmax(170px, 1.4fr) 110px 130px 130px";

const STATUS_COLOR: Record<PaymentStatus, string> = {
    succeeded: "green",
    pending: "yellow",
    failed: "red",
    cancelled: "gray",
};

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

export function PaymentsPage() {
    const { user } = useAuth();
    const allowed = user?.role === "Advising Student";
    const [page, setPage] = useState(1);
    const [data, setData] = useState<PaymentsPage | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        getPayments(page, PAGE_SIZE)
            .then((result) => {
                if (!cancelled) setData(result);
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
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Payments"
                subtitle="Your extra-hours payments, with their method and status"
            />

            {error && <Alert color="red">{error}</Alert>}

            {!allowed && (
                <Paper radius="xl" p={32}>
                    <Text fw={600}>Payments are for advising students</Text>
                </Paper>
            )}

            {allowed && !error && !data && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}

            {allowed && data && (
                <Paper radius="xl" p={24}>
                    <Stack gap={16}>
                        <Flex justify="space-between" align="center" wrap="wrap" gap={8}>
                            <Text fz={16} fw={600}>
                                Payment history
                            </Text>
                            <Text fz={13} c="dimmed">
                                {data.pagination.total}{" "}
                                {data.pagination.total === 1 ? "record" : "records"}
                            </Text>
                        </Flex>

                        <Box
                            style={{
                                border: "1px solid var(--mantine-color-gray-2)",
                                borderRadius: 18,
                                overflow: "hidden",
                            }}
                        >
                            {data.payments.length === 0 ? (
                                <Stack align="center" gap={8} py={48}>
                                    <IconReceiptOff size={28} color="var(--mantine-color-gray-5)" />
                                    <Text fw={600}>No payments yet</Text>
                                    <Text fz={14} c="dimmed">
                                        Payments for approved extra hours will appear here.
                                    </Text>
                                </Stack>
                            ) : (
                                <>
                                    <Box
                                        px="lg"
                                        py={14}
                                        bg="gray.0"
                                        style={{
                                            borderBottom: "1px solid var(--mantine-color-gray-2)",
                                            display: "grid",
                                            gridTemplateColumns: COLUMNS,
                                            columnGap: 12,
                                        }}
                                    >
                                        <HeaderCell label="Date" />
                                        <HeaderCell label="Reference" />
                                        <HeaderCell label="Method" />
                                        <HeaderCell label="Amount" />
                                        <HeaderCell label="Status" />
                                    </Box>
                                    {data.payments.map((p, index) => (
                                        <Box
                                            key={p.id}
                                            px="lg"
                                            py={16}
                                            style={{
                                                display: "grid",
                                                gridTemplateColumns: COLUMNS,
                                                alignItems: "center",
                                                columnGap: 12,
                                                borderBottom:
                                                    index === data.payments.length - 1
                                                        ? undefined
                                                        : "1px solid var(--mantine-color-gray-2)",
                                            }}
                                        >
                                            <Text fz={14} fw={500}>
                                                {formatDate(p.paidAt ?? p.createdAt)}
                                            </Text>
                                            <Text fz={14} fw={500}>
                                                {p.transactionReference}
                                            </Text>
                                            <Text fz={14}>
                                                {p.method === "wallet" ? "Wallet" : "Gateway"}
                                            </Text>
                                            <Text fz={14} fw={600}>
                                                {p.currency} {p.amount.toFixed(2)}
                                            </Text>
                                            <Badge
                                                color={STATUS_COLOR[p.status]}
                                                variant="light"
                                                w="fit-content"
                                                tt="capitalize"
                                            >
                                                {p.status}
                                            </Badge>
                                        </Box>
                                    ))}
                                </>
                            )}
                        </Box>

                        {data.pagination.totalPages > 1 && (
                            <Flex justify="flex-end">
                                <Pagination
                                    value={data.pagination.page}
                                    onChange={setPage}
                                    total={data.pagination.totalPages}
                                    radius="md"
                                    color="brand"
                                />
                            </Flex>
                        )}
                    </Stack>
                </Paper>
            )}
        </Stack>
    );
}
