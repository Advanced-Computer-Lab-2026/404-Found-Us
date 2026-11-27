import {
    DetailGrid,
    DetailField,
    DetailSection,
    RecordSummary,
    RecordReference,
} from "../components/ui/RecordDetails.tsx";
import { useEffect, useState } from "react";
import { Alert, Button, Select, Stack, Text, TextInput, Modal, Table } from "@mantine/core";
import { IconDownload } from "@tabler/icons-react";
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
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { NoAccess, LoadingState, ErrorState } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDate } from "../utils/format.ts";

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
const SETTLEMENT_OPTIONS = ["Pay Now", "Next Installment"];

// Req 101: one financial record opened from the results.
function FinancialRecordDetailsModal({ id, onClose }: { id: string; onClose: () => void }) {
    const [record, setRecord] = useState<FinancialRecordDetails | null>(null);
    const [error, setError] = useState<string | null>(null);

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
    }, [id]);

    const deferred = record?.settlementOption === "Next Installment";

    return (
        <Modal
            opened
            onClose={onClose}
            title="Financial record"
            size={780}
            centered
            className="record-dialog"
        >
            {error && <ErrorState message={error} />}
            {!record && !error && <LoadingState variant="list" rows={3} />}
            {record && (
                <Stack gap={18}>
                    <RecordSummary
                        label={deferred ? "Deferred amount" : "Transaction amount"}
                        value={money(record.amountCents)}
                        subtitle={`Extra-hours charge / ${record.term ?? "Term unavailable"}`}
                        status={<StatusBadge status={record.status} />}
                    />
                    <div className="record-overview">
                        <div className="record-overview-person">
                            <Text size="xs" c="dimmed" mb={8}>
                                Student
                            </Text>
                            <PersonCell
                                name={record.student?.fullName ?? "Unavailable student"}
                                detail={
                                    record.student?.studentId ??
                                    record.student?.email ??
                                    "No student ID"
                                }
                            />
                        </div>
                        <div className="record-overview-payment">
                            <DetailGrid>
                                <DetailField label="Payment method">
                                    {deferred
                                        ? "Next university installment"
                                        : record.method === "Paymob"
                                          ? "Online (Paymob)"
                                          : "Wallet balance"}
                                </DetailField>
                                <DetailField label="Recorded on">
                                    {formatDate(record.relevantDate)}
                                </DetailField>
                            </DetailGrid>
                        </div>
                    </div>
                    {record.reviewIssue && (
                        <Alert color="orange" title="Review required">
                            {record.reviewIssue}
                        </Alert>
                    )}
                    {deferred && (
                        <DetailSection title="University installment">
                            <DetailGrid>
                                <DetailField label="Installment">
                                    {record.installment?.label ?? "Unavailable"}
                                </DetailField>
                                <DetailField label="Due date">
                                    {record.installment
                                        ? formatDate(record.installment.dueAt)
                                        : "Unavailable"}
                                </DetailField>
                                <DetailField label="Charge status">
                                    {record.deferredChargeStatus ?? "Unavailable"}
                                </DetailField>
                            </DetailGrid>
                        </DetailSection>
                    )}
                    {record.courses.length > 0 && (
                        <DetailSection title="Course charges">
                            <Table.ScrollContainer minWidth={460}>
                                <Table
                                    className="record-charge-table"
                                    horizontalSpacing={10}
                                    verticalSpacing={8}
                                >
                                    <Table.Thead>
                                        <Table.Tr>
                                            <Table.Th>Course</Table.Th>
                                            <Table.Th>Extra hours</Table.Th>
                                            <Table.Th>Rate / hour</Table.Th>
                                            <Table.Th>Subtotal</Table.Th>
                                        </Table.Tr>
                                    </Table.Thead>
                                    <Table.Tbody>
                                        {record.courses.map((course, index) => (
                                            <Table.Tr key={`${course.code}-${index}`}>
                                                <Table.Td>
                                                    <Text size="sm" fw={500}>
                                                        {course.code}
                                                    </Text>
                                                    <Text size="xs" c="dimmed">
                                                        {course.name}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td>{course.extraHours}</Table.Td>
                                                <Table.Td>
                                                    {money(Math.round(course.rate * 100))}
                                                </Table.Td>
                                                <Table.Td>
                                                    {money(Math.round(course.subtotal * 100))}
                                                </Table.Td>
                                            </Table.Tr>
                                        ))}
                                    </Table.Tbody>
                                </Table>
                            </Table.ScrollContainer>
                        </DetailSection>
                    )}
                    {deferred && !record.reversal && (
                        <Text size="sm" c="dimmed">
                            This amount is still due with the installment. It has not been paid.
                        </Text>
                    )}
                    <DetailSection title="Tracking references">
                        <dl className="record-references">
                            <RecordReference
                                label={`${record.referenceKind} reference`}
                                value={record.reference}
                            />
                            {record.paymentReference !== record.reference && (
                                <RecordReference
                                    label="Payment reference"
                                    value={record.paymentReference}
                                />
                            )}
                            <RecordReference label="Request ID" value={record.requestId} />
                        </dl>
                    </DetailSection>
                    {record.reversal && (
                        <Alert color="gray" title={record.reversal.kind ?? "Reversal"}>
                            Reversed on {formatDate(record.reversal.reversedAt)}
                            {record.reversal.amountCents != null &&
                                `, ${money(record.reversal.amountCents)}`}
                            {record.reversal.reason ? `. Reason: ${record.reversal.reason}` : ""}
                        </Alert>
                    )}
                </Stack>
            )}
        </Modal>
    );
}

const DEFAULT_FILTERS = { search: "", settlementOption: "", status: "", date: "" };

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
        from: applied.date,
        to: applied.date,
    };
    const { data, error, reload } = useLoad(
        () => getFinancialRecords(page, search, recordFilters),
        `${appliedKey}|${page}`,
        { enabled: allowed, fallback: "Unable to load financial records." },
    );
    const [openId, setOpenId] = useState<string | null>(null);
    // Req 127: the PDF export of the filtered records.
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState<string | null>(null);

    if (!allowed) {
        return <NoAccess text="Only coordinators and administrators can view financial records." />;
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
                searchPlaceholder="Student ID, request ID, transaction or deferred-charge reference"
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
                    label="Date"
                    type="date"
                    value={filters.date}
                    onChange={(event) => setFilters({ date: event.currentTarget.value })}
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
                minWidth={720}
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
                onRowClick={(record) => setOpenId(record._id)}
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
                    {
                        key: "amount",
                        header: "Amount",
                        nowrap: true,
                        render: (record) => (
                            <Text fz="sm" fw={600}>
                                {money(record.amountCents)}
                            </Text>
                        ),
                    },
                    {
                        key: "settlement",
                        header: "Payment method",
                        render: (record) =>
                            record.method === "Deferred"
                                ? "Next university installment"
                                : record.method === "Paymob"
                                  ? "Online payment (Paymob)"
                                  : "Wallet balance",
                    },
                    {
                        key: "date",
                        header: "Date",
                        nowrap: true,
                        render: (record) => formatDate(record.relevantDate),
                    },
                    {
                        key: "status",
                        header: "Status",
                        render: (record) => <StatusBadge status={record.status} />,
                    },
                ]}
            />

            {openId && <FinancialRecordDetailsModal id={openId} onClose={() => setOpenId(null)} />}
        </Stack>
    );
}
