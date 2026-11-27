import { useEffect, useState, type ReactNode } from "react";
import {
    Alert,
    Button,
    Checkbox,
    Group,
    Modal,
    Paper,
    Radio,
    Stack,
    Tabs,
    Text,
    TextInput,
} from "@mantine/core";
import { IconRefresh } from "@tabler/icons-react";
import {
    getPayments,
    downloadPaymentDocument,
    reconcilePayments,
    settleExtraHours,
    retryPaymentActivation,
    type ApprovedPaymentRequest,
    type PaymentsPage,
} from "../api/payments.ts";
import { CenteredLoader, FILL_COLUMN, WALLET_PAGE_SIZE } from "./PagedList.tsx";
import { ExtraHoursCostBreakdown } from "./ExtraHoursCostBreakdown.tsx";
import { StudentExtraHoursRequests } from "./StudentExtraHoursRequests.tsx";
import { PaymentRecordsTable } from "./PaymentRecordsTable.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { formatDate } from "../utils/format.ts";

const money = (amount: number) =>
    `EGP ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = formatDate;

/** One figure of the summary: its label, the amount, and an optional small note. */
function SummaryFigure({
    label,
    value,
    note,
    first = false,
}: {
    label: string;
    value: string;
    note?: string;
    first?: boolean;
}) {
    return (
        <Stack
            gap={2}
            pl={first ? 0 : 28}
            pr={28}
            style={first ? undefined : { borderLeft: "1px solid var(--mantine-color-gray-3)" }}
        >
            <Text fz="sm" c="dimmed">
                {label}
            </Text>
            <Text fz="xl" fw={700} lh={1.2}>
                {value}
            </Text>
            {note && (
                <Text fz="xs" c="dimmed">
                    {note}
                </Text>
            )}
        </Stack>
    );
}

interface ExtraHoursPaymentsPanelProps {
    /** Called after a payment, deferral or refresh so the page reloads its own data. */
    onSettled: () => void;
    /** The wallet balance, formatted ("EGP 1,250.00"); first in the summary above the tabs. */
    balance: string;
    /** Changes when the page wants the request history loaded again. */
    historyKey: number;
    /** Content of the "Wallet transactions" tab. */
    walletTab: ReactNode;
}

/**
 * The body of the Wallet & payments page: a summary line (balance, and what is
 * deferred to the next installment) and tabs for the requests (each paid from
 * its own row), payment records and wallet transactions.
 */
export function ExtraHoursPaymentsPanel({
    onSettled,
    balance,
    historyKey,
    walletTab,
}: ExtraHoursPaymentsPanelProps) {
    const [data, setData] = useState<PaymentsPage | null>(null);
    const [error, setError] = useState<string | null>(null);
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
            showSuccess("Settlement confirmed", result.message ?? "Settlement completed.");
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
            showSuccess("Extra hours activated", result.message);
            onSettled();
            setRefresh((value) => value + 1);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Activation still requires review.");
        } finally {
            setActivating(null);
        }
    }
    const actionable = data?.requests.filter((request) => !request.activatedAt) ?? [];
    const deferredCents = data?.nextInstallment?.outstandingExtraHoursCents ?? 0;
    const gatewayLocked = Boolean(selected && data?.openGatewayRequestIds.includes(selected._id));
    return (
        <Stack gap={20} style={{ flex: 1 }}>
            {new URLSearchParams(window.location.search).get("paymentReturn") && (
                <Alert color="brand">
                    You have returned from Paymob. Payment is confirmed only after its verified
                    server callback or backend payment inquiry confirms it. This page refreshes
                    while confirmation is pending.
                </Alert>
            )}
            {error && (
                <Alert color="red" title="Payments unavailable">
                    {error}
                </Alert>
            )}
            {/* The page's two figures, each label above its amount: the balance always
                (Req 89), and what is deferred to the next installment only when there is
                some, with its due date and installment in small text under it. */}
            <Group gap={0} align="flex-start" wrap="wrap">
                <SummaryFigure label="Wallet balance" value={balance} first />
                {deferredCents > 0 && data?.nextInstallment && (
                    <SummaryFigure
                        label="Deferred to next installment"
                        value={money(deferredCents / 100)}
                        note={`Due ${date(data.nextInstallment.dueAt)} · ${data.nextInstallment.label}`}
                    />
                )}
            </Group>
            {/* The tabs take the height left on the page, so they end level with the sidebar. */}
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
                    {/* A table of requests; a row opens its card (cost and history). A
                        request waiting for payment is paid from its own row. */}
                    <StudentExtraHoursRequests
                        refreshKey={`${historyKey}-${refresh}`}
                        priorityIds={actionable.map((request) => request._id)}
                        renderAction={(id) => {
                            const request = actionable.find((item) => item._id === id);
                            if (!request || request.activationIssue) return null;
                            const status = request.settlementStatus;
                            return (
                                <Button
                                    variant="light"
                                    radius="xl"
                                    size="compact-sm"
                                    fz="xs"
                                    fw={700}
                                    px={12}
                                    style={{ flexShrink: 0 }}
                                    onClick={() => open(request)}
                                >
                                    {status === "Pending"
                                        ? "Resume checkout"
                                        : status === "Failed" || status === "Cancelled"
                                          ? "Retry payment"
                                          : "Choose payment"}
                                </Button>
                            );
                        }}
                        renderExtra={(id) => {
                            // Req 88: what an approved request costs, before and after
                            // it is paid.
                            const request = data?.requests.find((item) => item._id === id);
                            if (!request) return null;
                            return (
                                <>
                                    {/* A payment that arrived but could not activate the courses. */}
                                    {request.activationIssue && !request.activatedAt && (
                                        <Alert
                                            color="orange"
                                            title="Payment received; activation needs review"
                                        >
                                            {request.activationIssue} Contact your advisor. Do not
                                            pay again.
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
                                    )}
                                    {/* The card's own header names the courses. */}
                                    <ExtraHoursCostBreakdown
                                        request={request}
                                        showCourseDetails={false}
                                    />
                                </>
                            );
                        }}
                    />
                </Tabs.Panel>
                <Tabs.Panel value="payments">
                    {/* Req 97: date, option, amount and status per record; the document
                        downloads from the row (Req 94) and a row opens its card. */}
                    {!data && !error ? <CenteredLoader /> : null}
                    {data && (
                        <PaymentRecordsTable
                            records={data.records}
                            loading={loadedPage !== page}
                            pagination={{
                                page,
                                totalPages: data.pagination.totalPages,
                                total: data.pagination.total,
                                onChange: setPage,
                            }}
                            downloading={downloading}
                            onDownload={(id, deferred) => void download(id, deferred)}
                        />
                    )}
                </Tabs.Panel>
                <Tabs.Panel value="wallet" style={FILL_COLUMN}>
                    {walletTab}
                </Tabs.Panel>
            </Tabs>
            <Modal
                opened={Boolean(selected)}
                onClose={() => {
                    if (!saving) setSelected(null);
                }}
                title="Settle approved extra hours"
                size="lg"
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
                            <Text fz="xxl" fw={700}>
                                {money(selected.totalCost)}
                            </Text>
                        </Paper>
                        <ExtraHoursCostBreakdown request={selected} />
                        {actionError && <Alert color="red">{actionError}</Alert>}
                        {gatewayLocked && (
                            <Alert color="brand">
                                This request has an open Paymob order. Resume or retry that
                                checkout; choosing another method could cause a duplicate payment.
                            </Alert>
                        )}
                        <Radio.Group
                            label="How would you like to cover this amount?"
                            value={method}
                            onChange={(value) => {
                                setMethod(value);
                                setConfirmed(false);
                            }}
                        >
                            <Stack gap={14} mt={12}>
                                <Text size="sm" fw={600}>
                                    Pay now
                                </Text>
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
                                    label="Pay online with Paymob"
                                    description="Continue to secure sandbox checkout. Your wallet balance is unchanged."
                                    disabled={saving || !data?.paymobAvailable}
                                />
                                <Text size="sm" fw={600} mt="sm">
                                    Pay with your university installment
                                </Text>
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
                            <Alert color="brand">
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
                                ? "Confirm addition to next installment"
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
