import { useEffect, useState, type ReactNode } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Checkbox,
    Group,
    Modal,
    Paper,
    Radio,
    SimpleGrid,
    Stack,
    Table,
    Tabs,
    Text,
    TextInput,
} from "@mantine/core";
import { IconCalendarDollar, IconDownload, IconReceiptOff, IconRefresh } from "@tabler/icons-react";
import {
    getPayments,
    downloadPaymentDocument,
    reconcilePayments,
    settleExtraHours,
    retryPaymentActivation,
    type ApprovedPaymentRequest,
    type PaymentsPage,
} from "../api/payments.ts";
import { CenteredLoader, FILL_COLUMN, PagedList, WALLET_PAGE_SIZE } from "./PagedList.tsx";
import { EmptyList, ListFrame, LIST_TABLE_PROPS } from "./ListFrame.tsx";
import { ExtraHoursHistory } from "./ExtraHoursHistory.tsx";

const money = (amount: number) =>
    `EGP ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (value: string) =>
    new Date(value).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
const color = (status: string) =>
    status === "Paid"
        ? "green"
        : status === "Deferred"
          ? "blue"
          : status === "Failed" || status === "Cancelled"
            ? "red"
            : "orange";

interface ExtraHoursPaymentsPanelProps {
    /** Called after a payment, deferral or refresh so the page reloads its own data. */
    onSettled: () => void;
    /** The wallet balance card, shown first in the summary row. */
    balanceCard: ReactNode;
    /** Changes when the page wants the request history loaded again. */
    historyKey: number;
    /** Content of the "Wallet transactions" tab. */
    walletTab: ReactNode;
}

/**
 * The body of the Wallet & payments page: a summary row (balance and next
 * installment) and tabs for the requests (each paid from its own row),
 * payment records and wallet transactions.
 */
export function ExtraHoursPaymentsPanel({
    onSettled,
    balanceCard,
    historyKey,
    walletTab,
}: ExtraHoursPaymentsPanelProps) {
    const [data, setData] = useState<PaymentsPage | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [refresh, setRefresh] = useState(0);
    const [page, setPage] = useState(1);
    // The page the shown payments belong to; differs from `page` while a newly
    // chosen page is still loading. Reloads of the same page do not count.
    const [loadedPage, setLoadedPage] = useState(1);
    const [selected, setSelected] = useState<ApprovedPaymentRequest | null>(null);
    const [method, setMethod] = useState("Wallet");
    const [phone, setPhone] = useState("");
    const [confirmed, setConfirmed] = useState(false);
    const [saving, setSaving] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [activating, setActivating] = useState<string | null>(null);
    const [downloading, setDownloading] = useState<string | null>(null);
    async function download(id: string, deferred: boolean) {
        setDownloading(id);
        try {
            await downloadPaymentDocument(id, deferred);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to download payment document.");
        } finally {
            setDownloading(null);
        }
    }
    const pending = Boolean(
        data?.requests.some((request) => request.settlementStatus === "Pending"),
    );

    useEffect(() => {
        let cancelled = false;
        const shouldReconcile =
            pending || new URLSearchParams(window.location.search).has("paymentReturn");
        (shouldReconcile ? reconcilePayments().catch(() => null) : Promise.resolve(null))
            .then(() => getPayments(page, WALLET_PAGE_SIZE))
            .then((result) => {
                if (!cancelled) {
                    setData(result);
                    setLoadedPage(page);
                    setError(null);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setLoadedPage(page);
                    setError(err instanceof Error ? err.message : "Unable to load payments.");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [page, refresh, pending]);
    useEffect(() => {
        const reload = () => {
            if (!document.hidden) setRefresh((value) => value + 1);
        };
        window.addEventListener("focus", reload);
        const timer = pending ? window.setInterval(reload, 5000) : undefined;
        return () => {
            window.removeEventListener("focus", reload);
            window.clearInterval(timer);
        };
    }, [pending]);

    function open(request: ApprovedPaymentRequest) {
        setSelected(request);
        setActionError(null);
        setPhone("");
        setConfirmed(false);
        setMethod(
            data?.openGatewayRequestIds.includes(request._id)
                ? "Paymob"
                : (data?.walletBalance ?? 0) >= request.totalCost
                  ? "Wallet"
                  : "Paymob",
        );
    }
    async function submit() {
        if (!selected) return;
        setSaving(true);
        setActionError(null);
        try {
            const result = await settleExtraHours(
                selected._id,
                method as "Wallet" | "Paymob" | "Deferred",
                phone,
            );
            if (result.checkoutUrl) {
                window.location.assign(result.checkoutUrl);
                return;
            }
            setMessage(result.message ?? "Settlement completed.");
            setSelected(null);
            setRefresh((value) => value + 1);
            onSettled();
        } catch (err) {
            setActionError(
                err instanceof Error
                    ? err.message
                    : "Settlement failed. Refresh the status before retrying.",
            );
            setRefresh((value) => value + 1);
        } finally {
            setSaving(false);
        }
    }
    async function retryActivation(requestId: string) {
        setActivating(requestId);
        try {
            const result = await retryPaymentActivation(requestId);
            setMessage(result.message);
            onSettled();
            setRefresh((value) => value + 1);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Activation still requires review.");
        } finally {
            setActivating(null);
        }
    }
    const actionable = data?.requests.filter((request) => !request.activatedAt) ?? [];
    const gatewayLocked = Boolean(selected && data?.openGatewayRequestIds.includes(selected._id));
    return (
        <Stack gap={20} style={{ flex: 1 }}>
            {new URLSearchParams(window.location.search).get("paymentReturn") && (
                <Alert color="blue">
                    You have returned from Paymob. Payment is confirmed only after its verified
                    server callback or backend payment inquiry confirms it. This page refreshes
                    while confirmation is pending.
                </Alert>
            )}
            {message && (
                <Alert color="green" role="status">
                    {message}
                </Alert>
            )}
            {error && (
                <Alert color="red" title="Payments unavailable">
                    {error}
                </Alert>
            )}
            <SimpleGrid cols={{ base: 1, md: 2 }} spacing={20}>
                {balanceCard}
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
                            <IconCalendarDollar size={22} color="var(--mantine-color-brand-6)" />
                        </Box>
                        <Box>
                            <Text fz={13} c="dimmed">
                                Deferred to next installment
                            </Text>
                            <Text fz={32} fw={700} lh={1.2}>
                                {money(
                                    (data?.nextInstallment?.outstandingExtraHoursCents ?? 0) / 100,
                                )}
                            </Text>
                            <Text fz={12} c="dimmed">
                                {!data
                                    ? "Loading…"
                                    : data.nextInstallment
                                      ? `${data.nextInstallment.label} · due ${date(data.nextInstallment.dueAt)} · unpaid until the installment is paid`
                                      : "No upcoming installment is configured, so charges cannot be deferred."}
                            </Text>
                        </Box>
                    </Group>
                </Paper>
            </SimpleGrid>
            {/* This card takes the height left on the page, so it ends level with the sidebar. */}
            <Paper radius="xl" p={24} style={FILL_COLUMN}>
                <Tabs defaultValue="requests" color="brand" keepMounted={false} style={FILL_COLUMN}>
                    <Tabs.List mb={20}>
                        <Tabs.Tab value="requests">Requests</Tabs.Tab>
                        <Tabs.Tab value="payments">Payments</Tabs.Tab>
                        <Tabs.Tab value="wallet">Wallet transactions</Tabs.Tab>
                        <Button
                            ml="auto"
                            variant="subtle"
                            size="compact-sm"
                            leftSection={<IconRefresh size={15} />}
                            onClick={() => {
                                setRefresh((value) => value + 1);
                                onSettled();
                            }}
                        >
                            Refresh
                        </Button>
                    </Tabs.List>
                    <Tabs.Panel value="requests" style={FILL_COLUMN}>
                        {/* A request waiting for payment is paid from its own row. */}
                        <ExtraHoursHistory
                            bare
                            height="fill"
                            refreshKey={`${historyKey}-${refresh}`}
                            priorityIds={actionable.map((request) => request._id)}
                            renderAction={(id) => {
                                const request = actionable.find((item) => item._id === id);
                                if (!request || request.activationIssue) return null;
                                const status = request.settlementStatus;
                                return (
                                    <Button
                                        radius="xl"
                                        size="sm"
                                        style={{ flexShrink: 0 }}
                                        onClick={() => open(request)}
                                    >
                                        {status === "Pending"
                                            ? "Resume checkout"
                                            : status === "Failed" || status === "Cancelled"
                                              ? "Retry payment"
                                              : "Pay now"}
                                    </Button>
                                );
                            }}
                            renderExtra={(id) => {
                                // Only an error needs more than the history: a payment that
                                // arrived but could not activate the courses.
                                const request = actionable.find((item) => item._id === id);
                                if (!request?.activationIssue) return null;
                                return (
                                    <Alert
                                        color="orange"
                                        title="Payment received; activation needs review"
                                    >
                                        {request.activationIssue} Contact your advisor. Do not pay
                                        again.
                                        <Button
                                            mt="sm"
                                            variant="light"
                                            size="compact-sm"
                                            loading={activating === request._id}
                                            disabled={Boolean(activating)}
                                            onClick={() => void retryActivation(request._id)}
                                        >
                                            Retry course activation
                                        </Button>
                                    </Alert>
                                );
                            }}
                        />
                    </Tabs.Panel>
                    <Tabs.Panel value="payments" style={FILL_COLUMN}>
                        {!data && !error ? <CenteredLoader /> : null}
                        {!data ? null : (
                            <PagedList
                                height="fill"
                                page={page}
                                loading={loadedPage !== page}
                                totalPages={data.pagination.totalPages}
                                total={data.pagination.total}
                                noun="payment"
                                onPageChange={setPage}
                            >
                                {data.records.length === 0 ? (
                                    <EmptyList
                                        icon={
                                            <IconReceiptOff
                                                size={28}
                                                color="var(--mantine-color-gray-5)"
                                            />
                                        }
                                        title="No payments yet"
                                        text="Your payment attempts and confirmed deferred charges will appear here."
                                    />
                                ) : (
                                    <ListFrame>
                                        <Table.ScrollContainer minWidth={760}>
                                            <Table {...LIST_TABLE_PROPS}>
                                                <Table.Thead>
                                                    <Table.Tr>
                                                        <Table.Th>Date / reference</Table.Th>
                                                        <Table.Th>Settlement option</Table.Th>
                                                        <Table.Th>Method</Table.Th>
                                                        <Table.Th ta="right">Amount</Table.Th>
                                                        <Table.Th>Status</Table.Th>
                                                        <Table.Th>Document</Table.Th>
                                                    </Table.Tr>
                                                </Table.Thead>
                                                <Table.Tbody>
                                                    {data.records.map((record) => (
                                                        <Table.Tr key={record._id}>
                                                            <Table.Td>
                                                                <Text size="sm">
                                                                    {date(record.createdAt)}
                                                                </Text>
                                                                <Text size="xs" c="dimmed" mt={3}>
                                                                    {record.reference}
                                                                </Text>
                                                                {record.gatewayTransactionId && (
                                                                    <Text size="xs" c="dimmed">
                                                                        Paymob transaction{" "}
                                                                        {
                                                                            record.gatewayTransactionId
                                                                        }
                                                                    </Text>
                                                                )}
                                                                {record.reviewIssue && (
                                                                    <Text
                                                                        size="xs"
                                                                        c="orange.8"
                                                                        mt={5}
                                                                    >
                                                                        {record.reviewIssue}
                                                                    </Text>
                                                                )}
                                                            </Table.Td>
                                                            <Table.Td>
                                                                <Text size="sm">
                                                                    {record.method === "Deferred"
                                                                        ? "Next university installment"
                                                                        : "Pay now"}
                                                                </Text>
                                                                {record.installment && (
                                                                    <Text
                                                                        size="xs"
                                                                        c="dimmed"
                                                                        mt={3}
                                                                    >
                                                                        {record.installment.label} ·
                                                                        Due{" "}
                                                                        {date(
                                                                            record.installment
                                                                                .dueAt,
                                                                        )}
                                                                    </Text>
                                                                )}
                                                            </Table.Td>
                                                            <Table.Td>
                                                                {record.method === "Deferred"
                                                                    ? "Deferred charge"
                                                                    : record.method}
                                                            </Table.Td>
                                                            <Table.Td ta="right">
                                                                <Text fw={600} size="sm">
                                                                    {money(
                                                                        record.amountCents / 100,
                                                                    )}
                                                                </Text>
                                                            </Table.Td>
                                                            <Table.Td>
                                                                <Badge
                                                                    color={color(record.status)}
                                                                    variant="light"
                                                                    tt="none"
                                                                >
                                                                    {record.reversal?.reversedAt
                                                                        ? record.reversal.kind
                                                                        : record.status ===
                                                                            "Deferred"
                                                                          ? "Deferral confirmed"
                                                                          : record.status}
                                                                </Badge>
                                                                {record.reversal?.reversedAt && (
                                                                    <Text size="xs" c="dimmed">
                                                                        {money(
                                                                            record.reversal
                                                                                .amountCents / 100,
                                                                        )}{" "}
                                                                        ·{" "}
                                                                        {date(
                                                                            record.reversal
                                                                                .reversedAt,
                                                                        )}
                                                                        <br />
                                                                        {record.reversal.reason}
                                                                    </Text>
                                                                )}
                                                                {record.status === "Deferred" &&
                                                                    !record.reversal
                                                                        ?.reversedAt && (
                                                                        <Text
                                                                            size="xs"
                                                                            c="dimmed"
                                                                            mt={5}
                                                                        >
                                                                            Outstanding · not paid
                                                                            {record.settledAt &&
                                                                                ` · Confirmed ${date(record.settledAt)}`}
                                                                        </Text>
                                                                    )}
                                                            </Table.Td>
                                                            <Table.Td>
                                                                {record.status === "Paid" ||
                                                                (record.status === "Deferred" &&
                                                                    !record.reversal
                                                                        ?.reversedAt) ? (
                                                                    <Button
                                                                        variant="light"
                                                                        size="compact-sm"
                                                                        leftSection={
                                                                            <IconDownload
                                                                                size={14}
                                                                            />
                                                                        }
                                                                        loading={
                                                                            downloading ===
                                                                            record._id
                                                                        }
                                                                        disabled={
                                                                            Boolean(downloading) &&
                                                                            downloading !==
                                                                                record._id
                                                                        }
                                                                        onClick={() =>
                                                                            void download(
                                                                                record._id,
                                                                                record.status ===
                                                                                    "Deferred",
                                                                            )
                                                                        }
                                                                    >
                                                                        {record.status === "Paid"
                                                                            ? "Download receipt"
                                                                            : "Download confirmation"}
                                                                    </Button>
                                                                ) : (
                                                                    <Text size="xs" c="dimmed">
                                                                        Available after settlement
                                                                    </Text>
                                                                )}
                                                            </Table.Td>
                                                        </Table.Tr>
                                                    ))}
                                                </Table.Tbody>
                                            </Table>
                                        </Table.ScrollContainer>
                                    </ListFrame>
                                )}
                            </PagedList>
                        )}
                    </Tabs.Panel>
                    <Tabs.Panel value="wallet" style={FILL_COLUMN}>
                        {walletTab}
                    </Tabs.Panel>
                </Tabs>
            </Paper>
            <Modal
                opened={Boolean(selected)}
                onClose={() => {
                    if (!saving) setSelected(null);
                }}
                title="Settle approved extra hours"
                size="md"
                radius="xl"
                centered
                closeOnClickOutside={!saving}
                closeOnEscape={!saving}
            >
                {selected && (
                    <Stack gap={20}>
                        <Paper p={18} radius="md" bg="brand.0">
                            <Text size="sm" c="dimmed">
                                Approved amount · {selected.totalHours} extra hours
                            </Text>
                            <Text fz={28} fw={700}>
                                {money(selected.totalCost)}
                            </Text>
                        </Paper>
                        {actionError && <Alert color="red">{actionError}</Alert>}
                        {gatewayLocked && (
                            <Alert color="blue">
                                This request has an open Paymob order. Resume or retry that
                                checkout; choosing another method could cause a duplicate payment.
                            </Alert>
                        )}
                        <Radio.Group
                            label="Settlement method"
                            value={method}
                            onChange={(value) => {
                                setMethod(value);
                                setConfirmed(false);
                            }}
                        >
                            <Stack gap={14} mt={12}>
                                <Radio
                                    value="Wallet"
                                    label={`Wallet · ${money(data?.walletBalance ?? 0)} available`}
                                    disabled={
                                        saving ||
                                        gatewayLocked ||
                                        (data?.walletBalance ?? 0) < selected.totalCost
                                    }
                                />
                                <Radio
                                    value="Paymob"
                                    label="Paymob sandbox checkout"
                                    disabled={saving || !data?.paymobAvailable}
                                />
                                <Radio
                                    value="Deferred"
                                    label={
                                        data?.nextInstallment
                                            ? `Next installment · ${data.nextInstallment.label}`
                                            : "Next installment · not configured"
                                    }
                                    disabled={saving || gatewayLocked || !data?.nextInstallment}
                                />
                            </Stack>
                        </Radio.Group>
                        {!data?.paymobAvailable && (
                            <Text size="xs" c="dimmed">
                                Paymob checkout is awaiting sandbox credential configuration.
                            </Text>
                        )}
                        {method === "Paymob" && (
                            <TextInput
                                label="Billing phone number"
                                description="Card details are entered only on Paymob’s hosted checkout."
                                placeholder="+201XXXXXXXXX"
                                value={phone}
                                onChange={(event) => setPhone(event.currentTarget.value)}
                                disabled={saving}
                                required
                                radius="md"
                            />
                        )}
                        {method === "Deferred" && (
                            <Alert color="blue">
                                Add {money(selected.totalCost)} to{" "}
                                {data?.nextInstallment?.label ?? "your next installment"}.
                                {data?.nextInstallment &&
                                    ` Extra-hours charges on that installment will total ${money(data.nextInstallment.outstandingExtraHoursCents / 100 + selected.totalCost)}.`}
                            </Alert>
                        )}
                        {method === "Deferred" && (
                            <Checkbox
                                label={`I confirm ${money(selected.totalCost)} will be outstanding on my next installment. This is not a paid receipt.`}
                                checked={confirmed}
                                onChange={(event) => setConfirmed(event.currentTarget.checked)}
                                disabled={saving}
                            />
                        )}
                        <Button
                            fullWidth
                            radius="md"
                            loading={saving}
                            disabled={
                                method === "Deferred"
                                    ? !confirmed || !data?.nextInstallment
                                    : method === "Paymob"
                                      ? !data?.paymobAvailable || !/^\+?[0-9]{10,15}$/.test(phone)
                                      : (data?.walletBalance ?? 0) < selected.totalCost ||
                                        gatewayLocked
                            }
                            onClick={() => void submit()}
                        >
                            {method === "Deferred"
                                ? "Confirm deferred charge"
                                : method === "Paymob"
                                  ? "Continue to Paymob"
                                  : `Pay ${money(selected.totalCost)} from wallet`}
                        </Button>
                    </Stack>
                )}
            </Modal>
        </Stack>
    );
}
