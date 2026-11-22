import { CoordinatorFilterPanel } from "../components/CoordinatorFilterPanel.tsx";
import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Center,
    Group,
    Loader,
    Pagination,
    Paper,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
    Modal,
} from "@mantine/core";
import { IconDownload, IconSearch } from "@tabler/icons-react";
import "./extraHoursRequests.css";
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

const money = (cents: number) =>
    `EGP ${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatDate = (value: string) =>
    new Date(value).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });

const STATUS_COLORS: Record<FinancialRecordStatus, string> = {
    Paid: "green",
    Deferred: "blue",
    Pending: "orange",
    Failed: "red",
    Cancelled: "red",
    Refunded: "grape",
    "Deferred Charge Cancelled": "gray",
};

const STATUS_OPTIONS = Object.keys(STATUS_COLORS);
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
        <Modal opened onClose={onClose} title="Financial record" radius="lg" size="lg">
            {error && <Alert color="red">{error}</Alert>}
            {!record && !error && (
                <Center py={24}>
                    <Loader size="sm" />
                </Center>
            )}
            {record && (
                <Stack gap={12}>
                    <Badge
                        color={STATUS_COLORS[record.status]}
                        variant="light"
                        tt="none"
                        w="fit-content"
                    >
                        {record.status}
                    </Badge>
                    {record.reviewIssue && (
                        <Alert color="orange">Review required: {record.reviewIssue}</Alert>
                    )}
                    <Text>
                        <b>Student:</b> {record.student?.fullName ?? "Unavailable"} (
                        {record.student?.studentId ?? record.student?.email ?? "-"})
                    </Text>
                    <Text>
                        <b>Request ID:</b>{" "}
                        <Text span ff="monospace">
                            {record.requestId}
                        </Text>
                    </Text>
                    <Text>
                        <b>Academic term:</b> {record.term ?? "Unavailable"}
                    </Text>
                    <Text>
                        <b>Settlement option:</b> {record.settlementOption}
                    </Text>
                    <Text>
                        <b>Payment method:</b>{" "}
                        {deferred ? "Deferred charge (not paid)" : record.method}
                    </Text>
                    <Text style={{ overflowWrap: "anywhere" }}>
                        <b>{record.referenceKind} reference:</b> {record.reference}
                    </Text>
                    <Text style={{ overflowWrap: "anywhere" }}>
                        <b>Payment reference:</b> {record.paymentReference}
                    </Text>
                    {deferred && record.installment && (
                        <Text>
                            <b>Installment:</b> {record.installment.label}, due{" "}
                            {formatDate(record.installment.dueAt)}
                        </Text>
                    )}
                    {deferred && (
                        <Text>
                            <b>Deferred charge status:</b> {record.deferredChargeStatus ?? "-"}
                        </Text>
                    )}
                    <Text>
                        <b>Date:</b> {formatDate(record.relevantDate)}
                    </Text>
                    <Text>
                        <b>Amount:</b> {money(record.amountCents)}
                    </Text>
                    {record.reversal && (
                        <Alert color="grape" title={record.reversal.kind ?? "Reversal"}>
                            Reversed on {formatDate(record.reversal.reversedAt)}
                            {record.reversal.amountCents != null &&
                                `, ${money(record.reversal.amountCents)}`}
                            {record.reversal.reason ? `. Reason: ${record.reversal.reason}` : ""}
                        </Alert>
                    )}
                    {record.courses.length > 0 && (
                        <Table.ScrollContainer minWidth={400}>
                            <Table>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Course</Table.Th>
                                        <Table.Th ta="right">Extra hours</Table.Th>
                                        <Table.Th ta="right">Rate / hour</Table.Th>
                                        <Table.Th ta="right">Subtotal</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {record.courses.map((course, index) => (
                                        <Table.Tr key={`${course.code}-${index}`}>
                                            <Table.Td>
                                                <Text size="sm" fw={600}>
                                                    {course.code}
                                                </Text>
                                                <Text size="xs" c="dimmed">
                                                    {course.name}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td ta="right">{course.extraHours}</Table.Td>
                                            <Table.Td ta="right">
                                                {money(course.rate * 100)}
                                            </Table.Td>
                                            <Table.Td ta="right">
                                                {money(course.subtotal * 100)}
                                            </Table.Td>
                                        </Table.Tr>
                                    ))}
                                </Table.Tbody>
                            </Table>
                        </Table.ScrollContainer>
                    )}
                </Stack>
            )}
        </Modal>
    );
}

// Req 98: Coordinator / Administrator view a list of extra-hours financial records.
export function FinancialRecordsPage() {
    const { user } = useAuth();
    const allowed = ["Coordinator", "Administrator"].includes(user?.role ?? "");
    const [data, setData] = useState<RecordsPage | null>(null);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const [debounced, setDebounced] = useState("");
    const [filters, setFilters] = useState<FinancialRecordFilters>({});
    const [openId, setOpenId] = useState<string | null>(null);
    // Req 127: the PDF export of the filtered records.
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState<string | null>(null);

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebounced(search.trim());
            setPage(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [search]);
    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        setLoading(true);
        setError(null);
        getFinancialRecords(page, debounced, filters)
            .then((result) => {
                if (!cancelled) setData(result);
            })
            .catch((err: unknown) => {
                if (!cancelled)
                    setError(
                        err instanceof Error ? err.message : "Unable to load financial records.",
                    );
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [allowed, page, debounced, filters]);

    if (!allowed) {
        return (
            <Alert color="red">
                Only coordinators and administrators can view financial records.
            </Alert>
        );
    }
    function updateFilter(key: keyof FinancialRecordFilters, value: string) {
        setPage(1);
        setFilters((current) => ({ ...current, [key]: value }));
    }
    const hasFilters = Object.values(filters).some((value) => value);

    // Req 127: every record matching the current search and filters, not just this page.
    async function handleExport() {
        setExporting(true);
        setExportError(null);
        try {
            await downloadFinancialRecordsPdf(debounced, filters);
        } catch (err: unknown) {
            setExportError(err instanceof Error ? err.message : "Unable to export financial records.");
        } finally {
            setExporting(false);
        }
    }

    return (
        <Stack gap={24} style={{ flex: 1 }} className="extra-hours-requests-page">
            <AppHeader
                title="Financial records"
                subtitle="Extra-hours payments, deferred charges and reversals"
            />

            {error && <Alert color="red">{error}</Alert>}

            <CoordinatorFilterPanel
                title="Find financial records"
                description="Search payments and narrow results by settlement, status, or date."
                active={Boolean(search || hasFilters)}
                onReset={() => {
                    setSearch("");
                    setPage(1);
                    setFilters({});
                }}
            >
                <TextInput
                    label="Search records"
                    placeholder="Search student ID, request ID, transaction or deferred-charge reference"
                    leftSection={<IconSearch size={16} />}
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                />

                <Select
                    label="Settlement option"
                    placeholder="All settlement options"
                    data={SETTLEMENT_OPTIONS}
                    value={filters.settlementOption || null}
                    onChange={(value) => updateFilter("settlementOption", value ?? "")}
                    clearable
                />

                <Select
                    label="Status"
                    placeholder="All statuses"
                    data={STATUS_OPTIONS}
                    value={filters.status || null}
                    onChange={(value) => updateFilter("status", value ?? "")}
                    clearable
                />

                <TextInput
                    label="Date"
                    type="date"
                    value={filters.from ?? ""}
                    onChange={(event) => {
                        const value = event.currentTarget.value;
                        setPage(1);
                        setFilters((current) => ({ ...current, from: value, to: value }));
                    }}
                />
            </CoordinatorFilterPanel>
            <Paper radius="xl" p="lg">
                <Stack gap="md">
                    <Group justify="space-between">
                        <Group gap={8}>
                            <Text fw={600}>Extra-hours financial records</Text>
                            {data && <Badge variant="light">{data.pagination.total} records</Badge>}
                        </Group>
                        {/* Req 127: every matching record, not just this page. */}
                        <Button
                            variant="default"
                            radius="md"
                            leftSection={<IconDownload size={16} />}
                            loading={exporting}
                            disabled={!data || data.pagination.total === 0}
                            onClick={() => void handleExport()}
                        >
                            Export PDF
                        </Button>
                    </Group>

                    {exportError && (
                        <Alert color="red" withCloseButton onClose={() => setExportError(null)}>
                            {exportError}
                        </Alert>
                    )}

                    {loading ? (
                        <Center p="xl">
                            <Loader />
                        </Center>
                    ) : !data || data.records.length === 0 ? (
                        <Text c="dimmed" ta="center" py="xl">
                            {debounced || hasFilters
                                ? "No financial records match these filters."
                                : "No financial records found."}
                        </Text>
                    ) : (
                        <>
                            <Table.ScrollContainer minWidth={900}>
                                <Table highlightOnHover verticalSpacing={16} horizontalSpacing={14}>
                                    <Table.Thead>
                                        <Table.Tr>
                                            <Table.Th>Student</Table.Th>
                                            <Table.Th>Request</Table.Th>
                                            <Table.Th ta="right">Amount</Table.Th>
                                            <Table.Th>Settlement option</Table.Th>
                                            <Table.Th>Reference</Table.Th>
                                            <Table.Th>Date</Table.Th>
                                            <Table.Th>Status</Table.Th>
                                        </Table.Tr>
                                    </Table.Thead>
                                    <Table.Tbody>
                                        {data.records.map((record) => (
                                            <Table.Tr
                                                key={record._id}
                                                onClick={() => setOpenId(record._id)}
                                                style={{ cursor: "pointer" }}
                                            >
                                                <Table.Td>
                                                    <Text size="sm">
                                                        {record.student?.fullName ?? "Unavailable"}
                                                    </Text>
                                                    <Text size="xs" c="dimmed">
                                                        {record.student?.studentId ??
                                                            "No student ID"}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td>
                                                    <Text
                                                        size="sm"
                                                        ff="monospace"
                                                        title={record.requestId}
                                                    >
                                                        …{record.requestId.slice(-8)}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td ta="right">
                                                    <Text size="sm" fw={600}>
                                                        {money(record.amountCents)}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td>{record.settlementOption}</Table.Td>
                                                <Table.Td>
                                                    <Text size="xs" c="dimmed">
                                                        {record.referenceKind}
                                                    </Text>
                                                    <Text
                                                        size="sm"
                                                        style={{ overflowWrap: "anywhere" }}
                                                    >
                                                        {record.reference}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td>
                                                    {formatDate(record.relevantDate)}
                                                </Table.Td>
                                                <Table.Td>
                                                    <Badge
                                                        color={STATUS_COLORS[record.status]}
                                                        variant="light"
                                                        tt="none"
                                                    >
                                                        {record.status}
                                                    </Badge>
                                                </Table.Td>
                                            </Table.Tr>
                                        ))}
                                    </Table.Tbody>
                                </Table>
                            </Table.ScrollContainer>
                            <Group justify="space-between">
                                <Text size="xs" c="dimmed">
                                    Page {data.pagination.page} of {data.pagination.totalPages}
                                </Text>
                                <Pagination
                                    total={data.pagination.totalPages}
                                    value={data.pagination.page}
                                    onChange={setPage}
                                    radius="md"
                                    size="sm"
                                />
                            </Group>
                        </>
                    )}
                </Stack>
            </Paper>
            {openId && <FinancialRecordDetailsModal id={openId} onClose={() => setOpenId(null)} />}
        </Stack>
    );
}
