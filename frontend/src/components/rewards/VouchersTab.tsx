import { useEffect, useState } from "react";
import { Alert, Button, Group, Modal, Select, Stack, Switch, Text } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import {
    redeemVoucher,
    getVouchers,
    type Redemption,
    type StudentVoucher,
} from "../../api/rewards.ts";
import { ApiError } from "../../api/client.ts";
import { DataTable } from "../ui/DataTable.tsx";
import { FilterBar } from "../ui/FilterBar.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { Panel } from "../ui/index.tsx";
import { errorMessage } from "../../utils/errors.ts";
import { daysUntil, formatDate } from "../../utils/format.ts";
import { VoucherCode } from "./VoucherCode.tsx";
import "./rewards.css";

function expiresText(expiresAt: string | null): string {
    if (!expiresAt) return "No expiry";
    const days = daysUntil(expiresAt);
    if (days === null) return formatDate(expiresAt);
    if (days <= 0) return "Today";
    if (days <= 7) return `In ${days} day${days === 1 ? "" : "s"}`;
    return formatDate(expiresAt);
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
                        You can find this code again any time in History.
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
    const [search, setSearch] = useState("");
    const [sponsorFilter, setSponsorFilter] = useState<string | null>(null);
    const [affordable, setAffordable] = useState(false);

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

    function retry() {
        setError(null);
        setVouchers(null);
        setReload((count) => count + 1);
    }

    const visible = (() => {
        if (!vouchers) return null;
        const needle = search.trim().toLowerCase();
        return vouchers.filter((voucher) => {
            if (sponsorFilter && voucher.sponsor?.id !== sponsorFilter) return false;
            if (affordable && (balance === null || balance < voucher.costPoints)) return false;
            if (affordable && voucher.stock === 0) return false;
            if (!needle) return true;
            return `${voucher.title} ${voucher.sponsor?.name ?? ""}`.toLowerCase().includes(needle);
        });
    })();
    const filtered = search.trim() !== "" || sponsorFilter !== null || affordable;

    const sponsorOptions = Array.from(
        new Map(
            (vouchers ?? [])
                .filter((voucher) => voucher.sponsor)
                .map((voucher) => [voucher.sponsor!.id, voucher.sponsor!.name]),
        ),
        ([value, label]) => ({ value, label }),
    );

    return (
        <Panel>
            <Stack gap="md">
                <FilterBar
                    search={search}
                    onSearch={setSearch}
                    searchPlaceholder="Search by voucher or sponsor"
                    active={filtered}
                    onClear={() => {
                        setSearch("");
                        setSponsorFilter(null);
                        setAffordable(false);
                    }}
                >
                    <Select
                        label="Sponsor"
                        placeholder="All sponsors"
                        clearable
                        value={sponsorFilter}
                        data={sponsorOptions}
                        onChange={setSponsorFilter}
                    />
                    <Switch
                        label="Only what I can afford"
                        checked={affordable}
                        onChange={(event) => setAffordable(event.currentTarget.checked)}
                        style={{ alignSelf: "center" }}
                    />
                </FilterBar>
                <div className="reward-table">
                    <DataTable<StudentVoucher>
                        rows={visible}
                        rowKey={(voucher) => voucher.id}
                        error={error}
                        onRetry={retry}
                        noun="voucher"
                        pageSize={10}
                        minWidth={820}
                        resetKey={`${search}|${sponsorFilter}|${affordable}`}
                        defaultSort={{ key: "cost", direction: "asc" }}
                        empty={
                            filtered
                                ? { title: "No vouchers match", text: "Try other filters." }
                                : {
                                      title: "No vouchers right now",
                                      text: "GUC's partner sponsors add new vouchers from time to time.",
                                  }
                        }
                        columns={[
                            {
                                key: "title",
                                header: "Voucher",
                                align: "left",
                                width: "30%",
                                sort: (voucher) => voucher.title,
                                render: (voucher) => (
                                    <Text fz="sm" fw={600}>
                                        {voucher.title}
                                    </Text>
                                ),
                            },
                            {
                                key: "sponsor",
                                header: "Sponsor",
                                width: "18%",
                                sort: (voucher) => voucher.sponsor?.name ?? "",
                                render: (voucher) => (
                                    <Text fz="sm">{voucher.sponsor?.name ?? "Sponsor"}</Text>
                                ),
                            },
                            {
                                key: "cost",
                                header: "Cost",
                                width: "11%",
                                nowrap: true,
                                sort: (voucher) => voucher.costPoints,
                                render: (voucher) => (
                                    <Text fz="sm" fw={600}>
                                        {voucher.costPoints} pts
                                    </Text>
                                ),
                            },
                            {
                                key: "left",
                                header: "Left",
                                width: "9%",
                                nowrap: true,
                                sort: (voucher) => voucher.stock,
                                render: (voucher) => (
                                    <Text
                                        fz="sm"
                                        c={
                                            voucher.stock === 0
                                                ? "red.7"
                                                : voucher.stock <= 5
                                                  ? "orange.8"
                                                  : undefined
                                        }
                                    >
                                        {voucher.stock}
                                    </Text>
                                ),
                            },
                            {
                                key: "expires",
                                header: "Expires",
                                width: "14%",
                                nowrap: true,
                                sort: (voucher) => voucher.expiresAt ?? "",
                                render: (voucher) => (
                                    <Text fz="sm" c="dimmed">
                                        {expiresText(voucher.expiresAt)}
                                    </Text>
                                ),
                            },
                            {
                                key: "action",
                                header: "",
                                width: "18%",
                                render: (voucher) => {
                                    if (voucher.stock === 0) {
                                        return <StatusBadge status="rejected" label="Sold out" />;
                                    }
                                    const short =
                                        balance !== null && balance < voucher.costPoints
                                            ? voucher.costPoints - balance
                                            : 0;
                                    if (short > 0) {
                                        return (
                                            <Text fz="xs" c="dimmed">
                                                {short} more pts needed
                                            </Text>
                                        );
                                    }
                                    return (
                                        <Group>
                                            <Button
                                                size="xs"
                                                onClick={() => {
                                                    setModalKey((count) => count + 1);
                                                    setRedeeming(voucher);
                                                }}
                                            >
                                                Redeem
                                            </Button>
                                        </Group>
                                    );
                                },
                            },
                        ]}
                    />
                </div>
            </Stack>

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
        </Panel>
    );
}
