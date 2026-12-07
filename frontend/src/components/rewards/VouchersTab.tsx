import { useEffect, useState } from "react";
import {
    Alert,
    Avatar,
    Badge,
    Button,
    Group,
    Modal,
    Paper,
    SimpleGrid,
    Stack,
    Text,
    Tooltip,
} from "@mantine/core";
import { IconAlertCircle, IconTicket } from "@tabler/icons-react";
import {
    redeemVoucher,
    getVouchers,
    type Redemption,
    type StudentVoucher,
} from "../../api/rewards.ts";
import { ApiError } from "../../api/client.ts";
import { EmptyState, ErrorState, LoadingState } from "../ui/PageStates.tsx";
import { errorMessage } from "../../utils/errors.ts";
import { daysUntil, formatDate } from "../../utils/format.ts";
import { VoucherCode } from "./VoucherCode.tsx";

function expiresText(expiresAt: string | null): string | null {
    if (!expiresAt) return null;
    const days = daysUntil(expiresAt);
    if (days === null) return null;
    if (days <= 0) return "Expires today";
    if (days <= 7) return `Expires in ${days} day${days === 1 ? "" : "s"}`;
    return `Valid until ${formatDate(expiresAt)}`;
}

/** Why a voucher cannot be redeemed right now, or null when it can. */
function redeemBlock(voucher: StudentVoucher, balance: number | null): string | null {
    if (voucher.stock === 0) return "Sold out";
    if (balance !== null && balance < voucher.costPoints) {
        return `You need ${voucher.costPoints - balance} more points`;
    }
    return null;
}

function VoucherCard({
    voucher,
    balance,
    onRedeem,
}: {
    voucher: StudentVoucher;
    balance: number | null;
    onRedeem: (voucher: StudentVoucher) => void;
}) {
    const block = redeemBlock(voucher, balance);
    const expires = expiresText(voucher.expiresAt);

    return (
        <Paper withBorder radius="lg" p="md" style={{ opacity: voucher.stock === 0 ? 0.7 : 1 }}>
            <Stack gap="sm" h="100%">
                <Group gap="sm" wrap="nowrap">
                    <Avatar src={voucher.sponsor?.logoUrl} radius="md" size={36}>
                        {voucher.sponsor?.name.slice(0, 2).toUpperCase()}
                    </Avatar>
                    <Text fz="xs" c="dimmed" truncate>
                        {voucher.sponsor?.name ?? "Sponsor"}
                    </Text>
                </Group>
                <div>
                    <Text fw={650}>{voucher.title}</Text>
                    {voucher.description && (
                        <Text fz="sm" c="dimmed" lineClamp={3}>
                            {voucher.description}
                        </Text>
                    )}
                </div>
                <Group gap={8}>
                    <Text
                        fz="xs"
                        c={voucher.stock > 0 && voucher.stock <= 5 ? "orange.8" : "dimmed"}
                    >
                        {voucher.stock === 0 ? "None left" : `${voucher.stock} left`}
                    </Text>
                    {expires && (
                        <Text fz="xs" c="dimmed">
                            · {expires}
                        </Text>
                    )}
                </Group>
                <Group justify="space-between" mt="auto" wrap="nowrap">
                    <Badge size="lg" variant="light" color="brand">
                        {voucher.costPoints} pts
                    </Badge>
                    <Tooltip label={block} disabled={!block}>
                        {/* A span, so the tooltip still shows on the disabled button. */}
                        <span>
                            <Button
                                size="xs"
                                disabled={Boolean(block)}
                                onClick={() => onRedeem(voucher)}
                            >
                                {voucher.stock === 0 ? "Sold out" : "Redeem"}
                            </Button>
                        </span>
                    </Tooltip>
                </Group>
                {block && voucher.stock > 0 && (
                    <Text fz="xs" c="dimmed" ta="right" mt={-6}>
                        {block}
                    </Text>
                )}
            </Stack>
        </Paper>
    );
}

/** Confirm, redeem, then show the code. */
function RedeemModal({
    voucher,
    balance,
    onClose,
    onRedeemed,
    onStale,
}: {
    voucher: StudentVoucher;
    balance: number | null;
    onClose: () => void;
    onRedeemed: (redemption: Redemption, balance: number) => void;
    /** The voucher changed under us (sold out, expired): reload the list. */
    onStale: () => void;
}) {
    const [redeeming, setRedeeming] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [redemption, setRedemption] = useState<Redemption | null>(null);
    const after = balance === null ? null : balance - voucher.costPoints;

    async function redeem() {
        setRedeeming(true);
        setError(null);
        try {
            const result = await redeemVoucher(voucher.id);
            setRedemption(result.redemption);
            onRedeemed(result.redemption, result.balance);
        } catch (err) {
            setError(errorMessage(err));
            if (err instanceof ApiError && (err.status === 404 || err.status === 409)) onStale();
        } finally {
            setRedeeming(false);
        }
    }

    if (redemption) {
        return (
            <Modal opened onClose={onClose} title="Your voucher code" centered>
                <Stack gap="md">
                    <Text fz="sm">
                        <b>{redemption.voucherTitle}</b> from{" "}
                        {voucher.sponsor?.name ?? "the sponsor"}.
                    </Text>
                    <VoucherCode code={redemption.code} large />
                    <Text fz="xs" c="dimmed">
                        You can find this code again any time under History → My vouchers.
                    </Text>
                    <Group justify="flex-end">
                        <Button onClick={onClose}>Done</Button>
                    </Group>
                </Stack>
            </Modal>
        );
    }

    return (
        <Modal opened onClose={onClose} title="Redeem voucher" centered>
            <Stack gap="md">
                <Text fz="sm">
                    Spend <b>{voucher.costPoints} points</b> on <b>{voucher.title}</b>?
                </Text>
                {after !== null && (
                    <Text fz="sm" c="dimmed">
                        Your balance goes from {balance} to {after} points. This cannot be undone.
                    </Text>
                )}
                {error && (
                    <Alert color="red" icon={<IconAlertCircle size={18} />}>
                        {error}
                    </Alert>
                )}
                <Group justify="flex-end">
                    <Button variant="default" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        loading={redeeming}
                        disabled={Boolean(error)}
                        onClick={() => void redeem()}
                    >
                        Redeem for {voucher.costPoints} pts
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}

export function VouchersTab({
    balance,
    onBalance,
}: {
    balance: number | null;
    onBalance: (balance: number) => void;
}) {
    const [vouchers, setVouchers] = useState<StudentVoucher[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [reload, setReload] = useState(0);
    const [redeeming, setRedeeming] = useState<StudentVoucher | null>(null);
    const [modalKey, setModalKey] = useState(0);

    useEffect(() => {
        let cancelled = false;
        getVouchers()
            .then((list) => {
                if (cancelled) return;
                setVouchers(list);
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
                    setVouchers(null);
                    setReload((count) => count + 1);
                }}
            />
        );
    }
    if (!vouchers) return <LoadingState variant="list" rows={4} />;
    if (vouchers.length === 0) {
        return (
            <EmptyState
                framed
                icon={<IconTicket size={24} />}
                title="No vouchers right now"
                text="GUC's partner sponsors add new vouchers from time to time."
            />
        );
    }

    return (
        <>
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
                {vouchers.map((voucher) => (
                    <VoucherCard
                        key={voucher.id}
                        voucher={voucher}
                        balance={balance}
                        onRedeem={(next) => {
                            setModalKey((count) => count + 1);
                            setRedeeming(next);
                        }}
                    />
                ))}
            </SimpleGrid>

            {redeeming && (
                <RedeemModal
                    key={modalKey}
                    voucher={redeeming}
                    balance={balance}
                    onClose={() => setRedeeming(null)}
                    onRedeemed={(redemption, nextBalance) => {
                        onBalance(nextBalance);
                        setVouchers(
                            (current) =>
                                current?.map((entry) =>
                                    entry.id === redemption.voucher
                                        ? { ...entry, stock: Math.max(0, entry.stock - 1) }
                                        : entry,
                                ) ?? null,
                        );
                    }}
                    onStale={() => setReload((count) => count + 1)}
                />
            )}
        </>
    );
}
