import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Checkbox,
    Group,
    Loader,
    Modal,
    Pagination,
    Paper,
    Radio,
    Stack,
    Table,
    Text,
} from "@mantine/core";
import { IconArrowUpRight, IconDownload, IconRefresh } from "@tabler/icons-react";
import {
    getPayments,
    downloadPaymentDocument,
    cancelPendingPayment,
    reconcilePayments,
    settleExtraHours,
    retryPaymentActivation,
    type ApprovedPaymentRequest,
    type PaymentsPage,
} from "../api/payments.ts";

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

export function ExtraHoursPaymentsPanel({ onSettled }: { onSettled: () => void }) {
    const [data, setData] = useState<PaymentsPage | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [refresh, setRefresh] = useState(0);
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState<ApprovedPaymentRequest | null>(null);
    const [method, setMethod] = useState("Wallet");
    const [confirmed, setConfirmed] = useState(false);
    const [saving, setSaving] = useState(false);
    const [cancelNotice, setCancelNotice] = useState<string | null>(null);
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

    // Stripe's cancel link: the student left checkout without paying. Expire the open session so
    // the attempt shows as Cancelled and the request can be paid again.
    useEffect(() => {
        if (new URLSearchParams(window.location.search).get("paymentReturn") !== "cancelled") return;
        window.history.replaceState(null, "", window.location.pathname);
        cancelPendingPayment()
            .then((result) =>
                setCancelNotice(
                    result.paid
                        ? "Your payment had already gone through, so it was recorded as paid."
                        : "Payment cancelled. You can choose a payment option and try again.",
                ),
            )
            .catch(() =>
                setCancelNotice(
                    "You left Stripe without paying. If a payment is still pending it will expire shortly; you can then try again.",
                ),
            )
            .finally(() => setRefresh((value) => value + 1));
    }, []);

    useEffect(() => {
        let cancelled = false;
        const shouldReconcile =
            pending || new URLSearchParams(window.location.search).get("paymentReturn") === "1";
        (shouldReconcile ? reconcilePayments().catch(() => null) : Promise.resolve(null))
            .then(() => getPayments(page))
            .then((result) => {
                if (!cancelled) {
                    setData(result);
                    setError(null);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled)
                    setError(err instanceof Error ? err.message : "Unable to load payments.");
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
        setConfirmed(false);
        setMethod(
            data?.openGatewayRequestIds.includes(request._id)
                ? "Stripe"
                : (data?.walletBalance ?? 0) >= request.totalCost
                  ? "Wallet"
                  : "Stripe",
        );
    }
    async function submit() {
        if (!selected) return;
        setSaving(true);
        setActionError(null);
        try {
            const result = await settleExtraHours(
                selected._id,
                method as "Wallet" | "Stripe" | "Deferred",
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
        <Stack gap={20}>
            {cancelNotice && (
                <Alert color="yellow" role="status">
                    {cancelNotice}
                </Alert>
            )}
            {new URLSearchParams(window.location.search).get("paymentReturn") === "1" && (
                <Alert color="blue">
                    You have returned from Stripe. Payment is confirmed only after its verified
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
            <Paper radius="xl" p={24}>
                <Group justify="space-between" mb={18}>
                    <Stack gap={4}>
                        <Text fw={600} fz={17}>
                            Approved extra-hours requests
                        </Text>
                        <Text fz={13} c="dimmed">
                            Pay in full now or confirm a charge to your next university installment.
                        </Text>
                    </Stack>
                    <Button
                        variant="subtle"
                        size="compact-sm"
                        leftSection={<IconRefresh size={15} />}
                        onClick={() => setRefresh((value) => value + 1)}
                    >
                        Refresh
                    </Button>
                </Group>
                {!data && !error ? (
                    <Loader size="sm" />
                ) : actionable.length === 0 ? (
                    <Text c="dimmed" fz={14} py={14}>
                        No approved requests awaiting settlement.
                    </Text>
                ) : (
                    <Stack gap={14}>
                        {actionable.map((request) => (
                            <Paper key={request._id} withBorder p={20} radius="lg">
                                <Group justify="space-between" gap="md" mb={16}>
                                    <Stack gap={5}>
                                        <Text fw={600}>
                                            {typeof request.term === "string"
                                                ? "Extra-hours request"
                                                : request.term.name}{" "}
                                            · {request.totalHours} extra hours
                                        </Text>
                                        <Badge
                                            color={color(
                                                request.settlementStatus ??
                                                    "Awaiting Payment Choice",
                                            )}
                                            variant="light"
                                            tt="none"
                                            w="fit-content"
                                        >
                                            {request.settlementStatus ?? "Awaiting Payment Choice"}
                                        </Badge>
                                    </Stack>
                                    <Text fw={700} fz={22}>
                                        {money(request.totalCost)}
                                    </Text>
                                </Group>
                                <Table.ScrollContainer minWidth={500}>
                                    <Table verticalSpacing={10}>
                                        <Table.Thead>
                                            <Table.Tr>
                                                <Table.Th>Course</Table.Th>
                                                <Table.Th ta="right">Extra h</Table.Th>
                                                <Table.Th ta="right">Per hour</Table.Th>
                                                <Table.Th ta="right">Subtotal</Table.Th>
                                            </Table.Tr>
                                        </Table.Thead>
                                        <Table.Tbody>
                                            {request.courses.map((line, index) => (
                                                <Table.Tr key={index}>
                                                    <Table.Td>
                                                        <Text size="sm" fw={500}>
                                                            {typeof line.course === "string"
                                                                ? "Course unavailable"
                                                                : `${line.course.courseCode} · ${line.course.courseName}`}
                                                        </Text>
                                                        <Text size="xs" c="dimmed">
                                                            {line.isRepeated
                                                                ? "Repeated"
                                                                : "New / unattended"}{" "}
                                                            course
                                                            {typeof line.course !== "string"
                                                                ? ` · ${line.course.creditHours} course hours`
                                                                : ""}
                                                        </Text>
                                                    </Table.Td>
                                                    <Table.Td ta="right">{line.hours}</Table.Td>
                                                    <Table.Td ta="right">
                                                        {money(line.pricePerHour)}
                                                    </Table.Td>
                                                    <Table.Td ta="right">
                                                        {money(line.subtotal)}
                                                    </Table.Td>
                                                </Table.Tr>
                                            ))}
                                        </Table.Tbody>
                                    </Table>
                                </Table.ScrollContainer>
                                {request.activationIssue ? (
                                    <Alert
                                        mt={16}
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
                                ) : (
                                    <Group justify="space-between" mt={18}>
                                        <Text size="xs" c="dimmed">
                                            Courses activate after successful payment or confirmed
                                            deferral.
                                        </Text>
                                        <Button
                                            radius="md"
                                            rightSection={<IconArrowUpRight size={16} />}
                                            onClick={() => open(request)}
                                        >
                                            {request.settlementStatus === "Pending"
                                                ? "Resume checkout"
                                                : request.settlementStatus === "Failed" ||
                                                    request.settlementStatus === "Cancelled"
                                                  ? "Retry payment"
                                                  : "Choose settlement"}
                                        </Button>
                                    </Group>
                                )}
                            </Paper>
                        ))}
                    </Stack>
                )}
            </Paper>
            <Paper radius="xl" p={24}>
                <Group justify="space-between" mb={18}>
                    <Text fw={600} fz={17}>
                        Payment & deferred-charge history
                    </Text>
                    {data && (
                        <Badge variant="light" tt="none">
                            {data.pagination.total} records
                        </Badge>
                    )}
                </Group>
                {!data ? null : data.records.length === 0 ? (
                    <Text c="dimmed" size="sm" py={14}>
                        Your payment attempts and confirmed deferred charges will appear here.
                    </Text>
                ) : (
                    <>
                        <Table.ScrollContainer minWidth={760}>
                            <Table verticalSpacing={16} horizontalSpacing={12} highlightOnHover>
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
                                                <Text size="sm">{date(record.createdAt)}</Text>
                                                <Text size="xs" c="dimmed" mt={3}>
                                                    {record.reference}
                                                </Text>
                                                {record.gatewayTransactionId && (
                                                    <Text size="xs" c="dimmed">
                                                        Stripe transaction{" "}
                                                        {record.gatewayTransactionId}
                                                    </Text>
                                                )}
                                                {record.reviewIssue && (
                                                    <Text size="xs" c="orange.8" mt={5}>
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
                                                    <Text size="xs" c="dimmed" mt={3}>
                                                        {record.installment.label} · Due{" "}
                                                        {date(record.installment.dueAt)}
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
                                                    {money(record.amountCents / 100)}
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
                                                        : record.status === "Deferred"
                                                          ? "Deferral confirmed"
                                                          : record.status}
                                                </Badge>
                                                {record.reversal?.reversedAt && (
                                                    <Text size="xs" c="dimmed">
                                                        {money(record.reversal.amountCents / 100)} ·{" "}
                                                        {date(record.reversal.reversedAt)}
                                                        <br />
                                                        {record.reversal.reason}
                                                    </Text>
                                                )}
                                                {record.status === "Deferred" &&
                                                    !record.reversal?.reversedAt && (
                                                        <Text size="xs" c="dimmed" mt={5}>
                                                            Outstanding · not paid
                                                            {record.settledAt &&
                                                                ` · Confirmed ${date(record.settledAt)}`}
                                                        </Text>
                                                    )}
                                            </Table.Td>
                                            <Table.Td>
                                                {record.status === "Paid" ||
                                                (record.status === "Deferred" &&
                                                    !record.reversal?.reversedAt) ? (
                                                    <Button
                                                        variant="light"
                                                        size="compact-sm"
                                                        leftSection={<IconDownload size={14} />}
                                                        loading={downloading === record._id}
                                                        disabled={
                                                            Boolean(downloading) &&
                                                            downloading !== record._id
                                                        }
                                                        onClick={() =>
                                                            void download(
                                                                record._id,
                                                                record.status === "Deferred",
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
                        <Group justify="space-between" mt={20}>
                            <Text size="xs" c="dimmed">
                                Page {data.pagination.page} of {data.pagination.totalPages}
                            </Text>
                            <Pagination
                                total={data.pagination.totalPages}
                                value={data.pagination.page}
                                onChange={setPage}
                                color="brand"
                                radius="md"
                                size="sm"
                            />
                        </Group>
                    </>
                )}
            </Paper>
            {data?.nextInstallment && (
                <Paper radius="xl" p={24}>
                    <Group justify="space-between" align="flex-start">
                        <Stack gap={5}>
                            <Text fw={600}>Next university installment</Text>
                            <Text size="sm">
                                {data.nextInstallment.label} · Due{" "}
                                {date(data.nextInstallment.dueAt)}
                            </Text>
                            <Text size="xs" c="dimmed">
                                {data.nextInstallment.confirmedExtraHoursCharges} confirmed
                                extra-hours charges. These remain unpaid until the installment is
                                paid.
                            </Text>
                        </Stack>
                        <Stack gap={4} align="flex-end">
                            <Text size="xs" c="dimmed">
                                Extra-hours amount added
                            </Text>
                            <Text fw={700} fz={22}>
                                {money(data.nextInstallment.outstandingExtraHoursCents / 100)}
                            </Text>
                        </Stack>
                    </Group>
                </Paper>
            )}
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
                                This request has an open Stripe checkout session. Resume or retry that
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
                                    value="Stripe"
                                    label="Stripe sandbox checkout"
                                    disabled={saving || !data?.gatewayAvailable}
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
                        {!data?.gatewayAvailable && (
                            <Text size="xs" c="dimmed">
                                Stripe checkout is awaiting sandbox credential configuration.
                            </Text>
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
                                    : method === "Stripe"
                                      ? !data?.gatewayAvailable
                                      : (data?.walletBalance ?? 0) < selected.totalCost ||
                                        gatewayLocked
                            }
                            onClick={() => void submit()}
                        >
                            {method === "Deferred"
                                ? "Confirm deferred charge"
                                : method === "Stripe"
                                  ? "Continue to Stripe"
                                  : `Pay ${money(selected.totalCost)} from wallet`}
                        </Button>
                    </Stack>
                )}
            </Modal>
        </Stack>
    );
}
