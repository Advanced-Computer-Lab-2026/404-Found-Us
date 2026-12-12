import { useEffect, useMemo, useState } from "react";
import { Select, Stack, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import {
    getPoints,
    getRedemptions,
    type LedgerEntry,
    type Pagination,
    type Redemption,
} from "../../api/rewards.ts";
import { DataTable } from "../ui/DataTable.tsx";
import { FilterBar } from "../ui/FilterBar.tsx";
import { errorMessage } from "../../utils/errors.ts";
import { formatDateTime } from "../../utils/format.ts";
import { VoucherCode } from "./VoucherCode.tsx";
import "./rewards.css";

const PAGE_SIZE = 10;

type Kind = "earned" | "spent";

/**
 * Every points change in one timeline, newest first. Spending points is a
 * redemption, so a voucher's code sits on the row where it was bought; there is
 * no separate list of vouchers. Paged by the server.
 */
export function HistoryTab() {
    const [kind, setKind] = useState<Kind | null>(null);
    const [search, setSearch] = useState("");
    const [debouncedSearch] = useDebouncedValue(search, 250);
    const [page, setPage] = useState(1);
    const [entries, setEntries] = useState<LedgerEntry[] | null>(null);
    const [pagination, setPagination] = useState<Pagination | null>(null);
    const [redemptions, setRedemptions] = useState<Redemption[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let cancelled = false;
        getPoints(page, PAGE_SIZE, { kind: kind ?? undefined, search: debouncedSearch })
            .then((result) => {
                if (cancelled) return;
                setEntries(result.entries);
                setPagination(result.pagination);
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [page, kind, debouncedSearch, reload]);

    // The codes, by the redemption each spending row points to.
    useEffect(() => {
        let cancelled = false;
        getRedemptions()
            .then((list) => {
                if (!cancelled) setRedemptions(list);
            })
            .catch(() => {
                // The rows still show; only their codes are missing.
            });
        return () => {
            cancelled = true;
        };
    }, [reload]);

    const redemptionById = useMemo(
        () => new Map(redemptions.map((entry) => [entry.id, entry])),
        [redemptions],
    );
    const redemptionOf = (entry: LedgerEntry) =>
        entry.refType === "redemption" && entry.refId ? redemptionById.get(entry.refId) : undefined;

    return (
        <Stack gap="md">
            <FilterBar
                search={search}
                onSearch={(value) => {
                    setSearch(value);
                    setPage(1);
                }}
                searchPlaceholder="Search by task or voucher"
                active={kind !== null || search !== ""}
                onClear={() => {
                    setKind(null);
                    setSearch("");
                    setPage(1);
                    setEntries(null);
                }}
            >
                <Select
                    label="Type"
                    placeholder="Earned and spent"
                    clearable
                    value={kind}
                    data={[
                        { value: "earned", label: "Earned" },
                        { value: "spent", label: "Spent" },
                    ]}
                    onChange={(value) => {
                        setKind(value as Kind | null);
                        setPage(1);
                        setEntries(null);
                    }}
                />
            </FilterBar>
            <div className="reward-table">
                <DataTable<LedgerEntry>
                    rows={entries}
                    rowKey={(entry) => entry.id}
                    error={error}
                    onRetry={() => {
                        setError(null);
                        setEntries(null);
                        setReload((count) => count + 1);
                    }}
                    noun="change"
                    minWidth={760}
                    pagination={
                        pagination
                            ? {
                                  page,
                                  totalPages: pagination.totalPages,
                                  total: pagination.total,
                                  onChange: setPage,
                              }
                            : undefined
                    }
                    empty={
                        debouncedSearch.trim()
                            ? { title: "Nothing matches", text: "Try another search." }
                            : kind === "spent"
                              ? {
                                    title: "Nothing spent yet",
                                    text: "Vouchers you redeem show here.",
                                }
                              : {
                                    title: "No points yet",
                                    text: "Do a task in Earn points to get your first points.",
                                }
                    }
                    columns={[
                        {
                            key: "date",
                            header: "Date",
                            width: "20%",
                            nowrap: true,
                            render: (entry) => (
                                <Text fz="sm" c="dimmed">
                                    {formatDateTime(entry.date)}
                                </Text>
                            ),
                        },
                        {
                            key: "reason",
                            header: "What",
                            align: "left",
                            width: "44%",
                            render: (entry) => {
                                const sponsor = redemptionOf(entry)?.sponsor;
                                return (
                                    <div>
                                        <Text fz="sm" fw={500}>
                                            {entry.reason}
                                        </Text>
                                        {sponsor && (
                                            <Text fz="xs" c="dimmed">
                                                {sponsor.name}
                                            </Text>
                                        )}
                                    </div>
                                );
                            },
                        },
                        {
                            key: "delta",
                            header: "Points",
                            width: "12%",
                            nowrap: true,
                            render: (entry) => (
                                <Text fz="sm" fw={700} c={entry.delta > 0 ? "green.8" : "red.7"}>
                                    {entry.delta > 0 ? "+" : "−"}
                                    {Math.abs(entry.delta)}
                                </Text>
                            ),
                        },
                        {
                            key: "code",
                            header: "Voucher code",
                            width: "24%",
                            render: (entry) => {
                                const redemption = redemptionOf(entry);
                                return redemption ? (
                                    <VoucherCode code={redemption.code} inline />
                                ) : null;
                            },
                        },
                    ]}
                />
            </div>
        </Stack>
    );
}
