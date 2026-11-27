import {
    DetailGrid,
    DetailField,
    DetailSection,
    RecordSummary,
    RecordReference,
} from "./ui/RecordDetails.tsx";
import { useState, type ReactNode } from "react";
import { ActionIcon, Badge, Button, Group, Modal, Stack, Text, Tooltip } from "@mantine/core";
import { IconDownload } from "@tabler/icons-react";
import type { FinancialRecord } from "../api/payments.ts";
import { formatDate } from "../utils/format.ts";
import { DataTable } from "./ui/DataTable.tsx";

const money = (cents: number) =>
    `EGP ${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const statusColor = (status: string) =>
    status === "Paid"
        ? "green"
        : status === "Deferred"
          ? "brand"
          : status === "Failed" || status === "Cancelled"
            ? "red"
            : "orange";

/** The status a record shows: a refund or cancellation replaces the original one. */
function statusLabel(record: FinancialRecord): string {
    if (record.reversal?.reversedAt) return record.reversal.kind;
    return record.status === "Deferred" ? "Deferral confirmed" : record.status;
}

/** Req 94: a paid receipt, or a deferral's confirmation while the charge stands. */
function documentOf(record: FinancialRecord): "receipt" | "confirmation" | null {
    if (record.status === "Paid") return "receipt";
    if (record.status === "Deferred" && !record.reversal?.reversedAt) return "confirmation";
    return null;
}

function StatusPill({ record }: { record: FinancialRecord }) {
    return (
        <Badge color={statusColor(record.status)} variant="light" tt="none">
            {statusLabel(record)}
        </Badge>
    );
}

/** One "label: value" line of the card. */
function Fact({
    label,
    children,
    color,
}: {
    label: string;
    children: ReactNode;
    /** A colour for the value, such as orange for something that needs review. */
    color?: string;
}) {
    return (
        <DetailField
            label={label}
            color={color}
            full={["Reference", "Reason", "Note"].includes(label)}
            mono={label === "Reference" || label === "Paymob transaction"}
        >
            {children}
        </DetailField>
    );
}

/**
 * Req 97: the student's payments and deferred charges, with each record's
 * settlement option and status in the row and its document one click away
 * (Req 94). A row opens a card with the rest: reference, method, transaction,
 * installment and any refund or cancellation.
 */
export function PaymentRecordsTable({
    records,
    pagination,
    loading,
    downloading,
    onDownload,
}: {
    records: FinancialRecord[];
    pagination: {
        page: number;
        totalPages: number;
        total: number;
        onChange: (page: number) => void;
    };
    loading: boolean;
    /** The record whose document is downloading. */
    downloading: string | null;
    onDownload: (id: string, deferred: boolean) => void;
}) {
    const [openId, setOpenId] = useState<string | null>(null);
    const opened = records.find((record) => record._id === openId) ?? null;

    function downloadButton(record: FinancialRecord, full = false) {
        const kind = documentOf(record);
        if (!kind) return null;
        const label = kind === "receipt" ? "Download receipt" : "Download confirmation";
        const props = {
            loading: downloading === record._id,
            disabled: Boolean(downloading) && downloading !== record._id,
            onClick: () => onDownload(record._id, kind === "confirmation"),
        };
        return full ? (
            <Button variant="light" leftSection={<IconDownload size={16} />} {...props}>
                {label}
            </Button>
        ) : (
            <Tooltip label={label}>
                <ActionIcon variant="light" color="brand" size={32} aria-label={label} {...props}>
                    <IconDownload size={17} />
                </ActionIcon>
            </Tooltip>
        );
    }

    return (
        <>
            <DataTable<FinancialRecord>
                rows={records}
                rowKey={(record) => record._id}
                loading={loading}
                noun="payment"
                minWidth={600}
                pagination={pagination}
                onRowClick={(record) => setOpenId(record._id)}
                rowLabel={(record) =>
                    `Open the ${money(record.amountCents)} payment from ${formatDate(record.createdAt)}`
                }
                empty={{
                    title: "No payments yet",
                    text: "Your payment attempts and confirmed deferred charges will appear here.",
                }}
                // Amount first, as on the requests table: the figure, what it was
                // paid with, where it stands, when, then the document.
                columns={[
                    {
                        key: "amount",
                        header: "Amount",
                        width: "18%",
                        nowrap: true,
                        render: (record) => (
                            <Text fz="sm" fw={600} style={{ fontVariantNumeric: "tabular-nums" }}>
                                {money(record.amountCents)}
                            </Text>
                        ),
                    },
                    {
                        // Show the actual method, rather than the generic pay-now choice.
                        key: "method",
                        header: "Payment method",
                        width: "26%",
                        render: (record) =>
                            record.method === "Deferred"
                                ? "Next university installment"
                                : record.method === "Paymob"
                                  ? "Online payment (Paymob)"
                                  : "Wallet balance",
                    },
                    {
                        key: "status",
                        header: "Status",
                        width: "20%",
                        render: (record) => <StatusPill record={record} />,
                    },
                    {
                        key: "date",
                        header: "Date",
                        width: "16%",
                        nowrap: true,
                        render: (record) => formatDate(record.createdAt),
                    },
                    {
                        // Req 94: the document straight from the row; the click must not open the card.
                        key: "document",
                        header: "Document",
                        width: "20%",
                        render: (record) => {
                            const button = downloadButton(record);
                            return button ? (
                                <Group
                                    justify="center"
                                    onClick={(event) => event.stopPropagation()}
                                >
                                    {button}
                                </Group>
                            ) : (
                                <Text fz="sm" c="dimmed">
                                    —
                                </Text>
                            );
                        },
                    },
                ]}
            />

            <Modal
                opened={opened !== null}
                onClose={() => setOpenId(null)}
                centered
                radius="lg"
                size="md"
                title="Payment details"
                className="record-dialog"
            >
                {opened && (
                    <Stack gap={18}>
                        <RecordSummary
                            label={
                                opened.method === "Deferred"
                                    ? "Deferred amount"
                                    : "Transaction amount"
                            }
                            value={money(opened.amountCents)}
                            status={<StatusPill record={opened} />}
                        />
                        <DetailGrid>
                            <Fact label="Date">{formatDate(opened.createdAt)}</Fact>
                            <Fact label="Method">
                                {opened.method === "Deferred"
                                    ? "Next university installment (unpaid)"
                                    : opened.method === "Paymob"
                                      ? "Online payment (Paymob)"
                                      : "Wallet balance"}
                            </Fact>
                            {opened.installment && (
                                <Fact label="Installment">
                                    {opened.installment.label} · due{" "}
                                    {formatDate(opened.installment.dueAt)}
                                </Fact>
                            )}
                            {opened.settledAt && (
                                <Fact
                                    label={opened.status === "Deferred" ? "Confirmed" : "Settled"}
                                >
                                    {formatDate(opened.settledAt)}
                                </Fact>
                            )}
                        </DetailGrid>

                        {opened.status === "Deferred" && !opened.reversal?.reversedAt && (
                            <Text fz="xs" c="dimmed">
                                Outstanding: added to your next installment, not paid yet.
                            </Text>
                        )}

                        {/* A refund or cancellation, and any review note, as plain rows
                            like the rest: no boxes inside the popup. */}
                        {(opened.reversal?.reversedAt || opened.reviewIssue) && (
                            <DetailGrid>
                                {opened.reversal?.reversedAt && (
                                    <>
                                        <Fact label={opened.reversal.kind}>
                                            {money(opened.reversal.amountCents)} on{" "}
                                            {formatDate(opened.reversal.reversedAt)}
                                        </Fact>
                                        {opened.reversal.reason && (
                                            <Fact label="Reason">{opened.reversal.reason}</Fact>
                                        )}
                                    </>
                                )}
                                {opened.reviewIssue && (
                                    <Fact label="Note" color="orange.8">
                                        {opened.reviewIssue}
                                    </Fact>
                                )}
                            </DetailGrid>
                        )}

                        <DetailSection title="Tracking references">
                            <dl className="record-references">
                                <RecordReference
                                    label="Payment reference"
                                    value={opened.reference}
                                />
                                {opened.gatewayTransactionId && (
                                    <RecordReference
                                        label="Paymob transaction"
                                        value={opened.gatewayTransactionId}
                                    />
                                )}
                            </dl>
                        </DetailSection>
                        {documentOf(opened) && (
                            <Group justify="flex-end">{downloadButton(opened, true)}</Group>
                        )}
                    </Stack>
                )}
            </Modal>
        </>
    );
}
