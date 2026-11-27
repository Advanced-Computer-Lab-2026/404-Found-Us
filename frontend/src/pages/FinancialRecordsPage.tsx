import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import {
    ActionIcon,
    Alert,
    Box,
    Button,
    Checkbox,
    CopyButton,
    Modal,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
    Textarea,
    Tooltip,
} from "@mantine/core";
import { IconCheck, IconCopy, IconDownload, IconReceipt, IconX } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getFinancialRecords,
    type FinancialRecordsPage as RecordsPage,
    type FinancialRecordStatus,
    type FinancialRecordFilters,
    getFinancialRecord,
    type FinancialRecordDetails,
    downloadFinancialRecordsPdf,
} from "../api/financialRecords.ts";
import { reverseExtraHoursRequest } from "../api/extraHours.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { NoAccess, LoadingState, ErrorState } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDate } from "../utils/format.ts";
import "./financialRecords.css";

const money = (cents: number) =>
    `EGP ${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_OPTIONS: FinancialRecordStatus[] = [
    "Paid",
    "Deferred",
    "Pending",
    "Failed",
    "Cancelled",
    "Refunded",
    "Deferred Charge Cancelled",
];
// Req 100: the settlement options, in the requirement's words.
const SETTLEMENT_OPTIONS = [
    { value: "Pay Now", label: "Pay now" },
    { value: "Next Installment", label: "Next installment" },
];

/** The table shows the request ID's last 8 characters, which search also accepts. */
const shortId = (id: string) => `…${id.slice(-8)}`;

const SETTLEMENT_LABEL = { "Pay Now": "Pay now", "Next Installment": "Next installment" };
const METHOD_LABEL = { Wallet: "Wallet", Paymob: "Online (Paymob)", Deferred: null };

/** The record shown in the dialog, kept in the URL so Back closes it and a link opens it. */
const RECORD_PARAM = "record";

/** Each status's colour, for the dialog's header. */
const STATUS_COLOR: Record<string, string> = {
    Paid: "green",
    Deferred: "blue",
    Pending: "yellow",
    Failed: "red",
    Cancelled: "gray",
    Refunded: "gray",
    "Deferred Charge Cancelled": "gray",
};

/** One label and value of the details, with a copy button when it is a reference. */
function Fact({ label, children, copy }: { label: string; children: ReactNode; copy?: string }) {
    return (
        <div className="fin-fact">
            <Text component="dt" fz="xs" c="dimmed">
                {label}
            </Text>
            <dd>
                <Text span fz="sm" ff={copy ? "monospace" : undefined} className="fin-fact-value">
                    {children}
                </Text>
                {copy && (
                    <CopyButton value={copy}>
                        {({ copied, copy: doCopy }) => (
                            <Tooltip label={copied ? "Copied" : `Copy ${label.toLowerCase()}`}>
                                <ActionIcon
                                    size="sm"
                                    variant="subtle"
                                    color={copied ? "green" : "gray"}
                                    aria-label={`Copy ${label.toLowerCase()}`}
                                    onClick={doCopy}
                                >
                                    {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                                </ActionIcon>
                            </Tooltip>
                        )}
                    </CopyButton>
                )}
            </dd>
        </div>
    );
}

/**
 * Req 102: refund a paid charge to the wallet, or cancel an unpaid deferred charge.
 * Both cancel the extra-hours request and revoke its hours and unprocessed courses.
 */
function ReversalPanel({ record, onDone }: { record: FinancialRecordDetails; onDone: () => void }) {
    const [reason, setReason] = useState("");
    const [confirmed, setConfirmed] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const paid = record.settlementOption === "Pay Now";
    const amount = money(record.amountCents);

    async function submit() {
        setSaving(true);
        setError(null);
        try {
            await reverseExtraHoursRequest(record.requestId, reason.trim());
            onDone();
        } catch (err) {
            setError(err instanceof Error ? err.message : "The reversal failed.");
        } finally {
            setSaving(false);
        }
    }

    return (
        <section className="fin-reversal" aria-label={paid ? "Refund" : "Cancel deferred charge"}>
            <Text fw={600} fz="sm" c="red.8">
                {paid ? "Refund to wallet" : "Cancel deferred charge"}
            </Text>
            <Text fz="sm" c="dimmed">
                {paid
                    ? `Cancels the request, credits ${amount} to the student's wallet and revokes the extra hours and unprocessed course additions. A refund cannot be made twice.`
                    : `Cancels the request and removes ${amount} from the next installment, with no wallet credit. The extra hours and unprocessed course additions are revoked.`}
            </Text>
            <Textarea
                label="Reason"
                placeholder="Why is this being reversed?"
                autosize
                minRows={2}
                maxRows={5}
                maxLength={1000}
                required
                value={reason}
                onChange={(event) => setReason(event.currentTarget.value)}
                disabled={saving}
            />
            <Checkbox
                label={
                    paid
                        ? `I confirm refunding ${amount} to the wallet`
                        : `I confirm removing ${amount} from the installment`
                }
                checked={confirmed}
                onChange={(event) => setConfirmed(event.currentTarget.checked)}
                disabled={saving}
            />
            {error && <Alert color="red">{error}</Alert>}
            <Button
                color="red"
                variant="light"
                loading={saving}
                disabled={!reason.trim() || !confirmed}
                onClick={() => void submit()}
                style={{ alignSelf: "flex-start" }}
            >
                {paid ? "Cancel request & refund" : "Cancel request & deferred charge"}
            </Button>
        </section>
    );
}

// Req 101: one financial record opened from the results.
function FinancialRecordDetailsModal({
    id,
    onClose,
    onChanged,
}: {
    id: string;
    onClose: () => void;
    onChanged: () => void;
}) {
    const [record, setRecord] = useState<FinancialRecordDetails | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [version, setVersion] = useState(0);
    const [notice, setNotice] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        getFinancialRecord(id)
            .then((result) => {
                if (!cancelled) setRecord(result.record);
            })
            .catch((err: unknown) => {
                if (!cancelled)
                    setError(err instanceof Error ? err.message : "Unable to load this record.");
            });
        return () => {
            cancelled = true;
        };
    }, [id, version]);

    const deferred = record?.settlementOption === "Next Installment";
    const settled = record?.status === "Paid" || record?.status === "Deferred";
    const totalHours = record?.courses.reduce((sum, course) => sum + course.extraHours, 0) ?? 0;

    return (
        <Modal
            opened
            onClose={onClose}
            withCloseButton={false}
            padding={0}
            size={640}
            radius="lg"
            centered
            aria-label="Financial record"
        >
            {error && (
                <Box p={20}>
                    <ErrorState message={error} />
                </Box>
            )}
            {!record && !error && (
                <Box p={20}>
                    <LoadingState variant="list" rows={3} />
                </Box>
            )}
            {record && (
                <>
                    {/* The header: how much, what for, and where it stands, in the status's colour */}
                    <div className="fin-hero">
                        <span
                            className="fin-hero-icon"
                            style={{
                                background: `var(--mantine-color-${STATUS_COLOR[record.status] ?? "gray"}-1)`,
                                color: `var(--mantine-color-${STATUS_COLOR[record.status] ?? "gray"}-7)`,
                            }}
                            aria-hidden="true"
                        >
                            <IconReceipt size={22} stroke={1.6} />
                        </span>
                        <div className="fin-hero-text">
                            <Text fz="xs" c="dimmed">
                                {deferred ? "Deferred amount" : "Amount paid"} · Extra hours ·{" "}
                                {record.term ?? "Term unavailable"}
                            </Text>
                            <Text className="fin-summary-amount">{money(record.amountCents)}</Text>
                        </div>
                        <StatusBadge status={record.status} />
                        <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label="Close"
                            onClick={onClose}
                        >
                            <IconX size={18} />
                        </ActionIcon>
                    </div>

                    <Stack gap={20} p={20}>
                        {notice && (
                            <Alert color="green" withCloseButton onClose={() => setNotice(null)}>
                                {notice}
                            </Alert>
                        )}
                        {record.reviewIssue && (
                            <Alert color="orange" title="Review required">
                                {record.reviewIssue}
                            </Alert>
                        )}

                        {/* One column: who, how and the references, then the charges and the refund. */}
                        <div className="fin-body">
                            <Stack gap={18} miw={0}>
                                {/* Who it is for */}
                                <PersonCell
                                    name={record.student?.fullName ?? "Unavailable student"}
                                    detail={[record.student?.studentId, record.student?.email]
                                        .filter(Boolean)
                                        .join(" · ")}
                                />

                                {/* Req 98 and 101: how it was settled and when, as tiles */}
                                <dl className="fin-tiles">
                                    <div>
                                        <dt>Settlement</dt>
                                        <dd>{SETTLEMENT_LABEL[record.settlementOption]}</dd>
                                        <Text fz="xs" c="dimmed">
                                            {METHOD_LABEL[record.method] ??
                                                "Added to an installment"}
                                        </Text>
                                    </div>
                                    <div>
                                        <dt>Date</dt>
                                        <dd>{formatDate(record.relevantDate)}</dd>
                                    </div>
                                    {deferred && (
                                        <div>
                                            <dt>Installment</dt>
                                            <dd>{record.installment?.label ?? "Unavailable"}</dd>
                                            <Text fz="xs" c="dimmed">
                                                {record.installment
                                                    ? `Due ${formatDate(record.installment.dueAt)}`
                                                    : ""}
                                                {record.deferredChargeStatus &&
                                                    ` · ${record.deferredChargeStatus}`}
                                            </Text>
                                        </div>
                                    )}
                                </dl>

                                {/* Req 98 and 99: the references, each one copyable */}
                                <div>
                                    <Text fz="xs" c="dimmed" fw={600} tt="uppercase" mb={6}>
                                        References
                                    </Text>
                                    <dl className="fin-facts">
                                        <Fact label="Request" copy={record.requestId}>
                                            {record.requestId}
                                        </Fact>
                                        <Fact
                                            label={`${record.referenceKind}`}
                                            copy={record.reference}
                                        >
                                            {record.reference}
                                        </Fact>
                                        {record.paymentReference !== record.reference && (
                                            <Fact label="Payment" copy={record.paymentReference}>
                                                {record.paymentReference}
                                            </Fact>
                                        )}
                                    </dl>
                                </div>
                            </Stack>
                            <Stack gap={18} miw={0}>
                                {record.courses.length > 0 && (
                                    <div>
                                        <Text fw={600} fz="sm" mb={8}>
                                            Course charges
                                        </Text>
                                        <Table
                                            className="fin-charges"
                                            verticalSpacing={6}
                                            horizontalSpacing={8}
                                        >
                                            <Table.Thead>
                                                <Table.Tr>
                                                    <Table.Th>Course</Table.Th>
                                                    <Table.Th>Hours</Table.Th>
                                                    <Table.Th>Per hour</Table.Th>
                                                    <Table.Th>Subtotal</Table.Th>
                                                </Table.Tr>
                                            </Table.Thead>
                                            <Table.Tbody>
                                                {record.courses.map((course, index) => (
                                                    <Table.Tr key={`${course.code}-${index}`}>
                                                        <Table.Td>
                                                            <Text fz="sm" fw={500} span>
                                                                {course.code}
                                                            </Text>
                                                            <Text fz="xs" c="dimmed" span>
                                                                {" "}
                                                                {course.name}
                                                            </Text>
                                                        </Table.Td>
                                                        <Table.Td>{course.extraHours}</Table.Td>
                                                        <Table.Td>
                                                            {money(Math.round(course.rate * 100))}
                                                        </Table.Td>
                                                        <Table.Td>
                                                            {money(
                                                                Math.round(course.subtotal * 100),
                                                            )}
                                                        </Table.Td>
                                                    </Table.Tr>
                                                ))}
                                            </Table.Tbody>
                                            <Table.Tfoot>
                                                <Table.Tr>
                                                    <Table.Td>Total</Table.Td>
                                                    <Table.Td>{totalHours}</Table.Td>
                                                    <Table.Td />
                                                    <Table.Td>{money(record.amountCents)}</Table.Td>
                                                </Table.Tr>
                                            </Table.Tfoot>
                                        </Table>
                                    </div>
                                )}

                                {/* Req 102: the reversal, done or still possible */}
                                {record.reversal ? (
                                    <Alert color="gray" title={record.reversal.kind ?? "Reversed"}>
                                        {formatDate(record.reversal.reversedAt)}
                                        {record.reversal.amountCents != null &&
                                            ` · ${money(record.reversal.amountCents)}`}
                                        {record.reversal.reason && (
                                            <Text fz="sm" mt={4}>
                                                {record.reversal.reason}
                                            </Text>
                                        )}
                                    </Alert>
                                ) : record.reversible ? (
                                    <ReversalPanel
                                        record={record}
                                        onDone={() => {
                                            setNotice(
                                                deferred
                                                    ? "The deferred charge was cancelled and removed from the installment."
                                                    : "The charge was refunded to the student's wallet.",
                                            );
                                            setVersion((value) => value + 1);
                                            onChanged();
                                        }}
                                    />
                                ) : (
                                    settled &&
                                    record.reversalBlock && (
                                        <Text fz="xs" c="dimmed">
                                            Not eligible for a refund or cancellation:{" "}
                                            {record.reversalBlock}
                                        </Text>
                                    )
                                )}
                            </Stack>
                        </div>
                    </Stack>
                </>
            )}
        </Modal>
    );
}

const DEFAULT_FILTERS = { search: "", settlementOption: "", status: "", from: "", to: "" };

// Req 98: Coordinator / Administrator view a list of extra-hours financial records.
export function FinancialRecordsPage() {
    const { user } = useAuth();
    const allowed = ["Coordinator", "Administrator"].includes(user?.role ?? "");
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);
    // The page counts only while the filters are the ones it was chosen for.
    const [pageState, setPageState] = useState({ key: "", page: 1 });
    const page = pageState.key === appliedKey ? pageState.page : 1;
    const search = applied.search.trim();
    const recordFilters: FinancialRecordFilters = {
        settlementOption: applied.settlementOption,
        status: applied.status,
        from: applied.from,
        to: applied.to,
    };
    const { data, error, reload } = useLoad(
        () => getFinancialRecords(page, search, recordFilters),
        `${appliedKey}|${page}`,
        { enabled: allowed, fallback: "Unable to load financial records." },
    );
    const [params, setParams] = useSearchParams();
    const openId = params.get(RECORD_PARAM);
    // Req 127: the PDF export of the filtered records.
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState<string | null>(null);

    if (!allowed) {
        return <NoAccess text="Only coordinators and administrators can view financial records." />;
    }

    function openRecord(id: string | null) {
        setParams((current) => {
            const next = new URLSearchParams(current);
            if (id) next.set(RECORD_PARAM, id);
            else next.delete(RECORD_PARAM);
            return next;
        });
    }

    // Req 127: every record matching the current search and filters, not just this page.
    async function handleExport() {
        setExporting(true);
        setExportError(null);
        try {
            await downloadFinancialRecordsPdf(search, recordFilters);
        } catch (err: unknown) {
            setExportError(
                err instanceof Error ? err.message : "Unable to export financial records.",
            );
        } finally {
            setExporting(false);
        }
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Financial records"
                subtitle="Extra-hours payments, deferred charges and reversals"
            />

            <FilterBar
                search={filters.search}
                onSearch={(value) => setFilters({ search: value })}
                searchPlaceholder="Student ID, request ID or reference"
                filterCount={filterCount}
                active={active}
                onClear={clear}
                actions={
                    <Button
                        size="xs"
                        variant="default"
                        leftSection={<IconDownload size={16} />}
                        loading={exporting}
                        disabled={!data || data.pagination.total === 0}
                        onClick={() => void handleExport()}
                    >
                        Export PDF
                    </Button>
                }
            >
                <Select
                    label="Settlement option"
                    placeholder="All settlement options"
                    data={SETTLEMENT_OPTIONS}
                    value={filters.settlementOption || null}
                    onChange={(settlementOption) => setFilters({ settlementOption })}
                    clearable
                />
                <Select
                    label="Status"
                    placeholder="All statuses"
                    data={STATUS_OPTIONS}
                    value={filters.status || null}
                    onChange={(status) => setFilters({ status })}
                    clearable
                />
                <TextInput
                    label="From"
                    type="date"
                    value={filters.from}
                    max={filters.to || undefined}
                    onChange={(event) => setFilters({ from: event.currentTarget.value })}
                />
                <TextInput
                    label="To"
                    type="date"
                    value={filters.to}
                    min={filters.from || undefined}
                    onChange={(event) => setFilters({ to: event.currentTarget.value })}
                />
            </FilterBar>

            {exportError && (
                <Alert color="red" withCloseButton onClose={() => setExportError(null)}>
                    {exportError}
                </Alert>
            )}

            <DataTable<RecordsPage["records"][number]>
                rows={data?.records}
                rowKey={(record) => record._id}
                error={error}
                onRetry={reload}
                noun="record"
                minWidth={880}
                verticalSpacing="xs"
                pagination={
                    data
                        ? {
                              page: data.pagination.page,
                              totalPages: data.pagination.totalPages,
                              total: data.pagination.total,
                              onChange: (next) => setPageState({ key: appliedKey, page: next }),
                          }
                        : undefined
                }
                onRowClick={(record) => openRecord(record._id)}
                rowLabel={(record) =>
                    `Open the ${formatDate(record.relevantDate)} record of ${record.student?.fullName ?? "an unavailable student"}`
                }
                empty={
                    active
                        ? {
                              title: "No financial records match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : {
                              title: "No financial records yet",
                              text: "Extra-hours payments and deferred charges appear here.",
                          }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        render: (record) => (
                            <PersonCell
                                name={record.student?.fullName ?? "Unavailable"}
                                detail={record.student?.studentId ?? "No student ID"}
                            />
                        ),
                    },
                    // Req 98: the request, by the last 8 characters search also accepts. The
                    // transaction or deferred-charge reference is in the record's dialog.
                    {
                        key: "request",
                        header: "Request",
                        width: 120,
                        nowrap: true,
                        render: (record) => (
                            <Text fz="sm" ff="monospace" title={record.requestId}>
                                {shortId(record.requestId)}
                            </Text>
                        ),
                    },
                    {
                        key: "amount",
                        header: "Amount",
                        width: 140,
                        nowrap: true,
                        render: (record) => (
                            <Text fz="sm" fw={600}>
                                {money(record.amountCents)}
                            </Text>
                        ),
                    },
                    // Req 98: the settlement option, with how a pay-now charge was paid
                    {
                        key: "settlement",
                        header: "Settlement",
                        width: 150,
                        nowrap: true,
                        render: (record) => (
                            <>
                                <Text fz="sm">{SETTLEMENT_LABEL[record.settlementOption]}</Text>
                                <Text fz="xs" c="dimmed">
                                    {METHOD_LABEL[record.method] ?? "Installment"}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "date",
                        header: "Date",
                        width: 120,
                        nowrap: true,
                        render: (record) => formatDate(record.relevantDate),
                    },
                    {
                        key: "status",
                        header: "Status",
                        width: 190,
                        render: (record) => <StatusBadge status={record.status} />,
                    },
                ]}
            />

            {openId && (
                <FinancialRecordDetailsModal
                    key={openId}
                    id={openId}
                    onClose={() => openRecord(null)}
                    onChanged={reload}
                />
            )}
        </Stack>
    );
}
