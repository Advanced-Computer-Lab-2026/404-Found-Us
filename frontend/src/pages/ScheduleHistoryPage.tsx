import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Flex,
    Group,
    Loader,
    Pagination,
    Paper,
    Select,
    Stack,
    Text,
    TextInput,
    UnstyledButton,
} from "@mantine/core";
import { useDebouncedValue, useMediaQuery } from "@mantine/hooks";
import { IconAlertCircle, IconDownload, IconFilter, IconSearch } from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";
import { BackNavigation } from "../components/BackNavigation.tsx";
import {
    downloadScheduleHistoryPdf,
    getScheduleHistory,
    getStudentScheduleHistory,
    type ScheduleHistoryAction,
    type ScheduleHistoryEntry,
    type ScheduleHistoryFilters,
    type ScheduleHistoryStudent,
    type ScheduleHistoryVersion,
} from "../api/scheduleHistory.ts";
import { WeeklyScheduleGrid } from "../components/WeeklySchedule.tsx";
import { weekOf } from "../components/schedule/scheduleWeek.ts";
import { errorMessage } from "../utils/errors.ts";
import { initials, formatDate, formatTime, formatDateTime } from "../utils/format.ts";
import { LoadingState } from "../components/ui/PageStates.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";

/*
 * Req 123: Coordinators and Administrators view the automatically recorded
 * history of schedule processing and reopening actions.
 *  - ScheduleHistoryPage: every advising student with their most recent entry.
 *  - StudentScheduleHistoryPage: one student's versions, with the schedule as it
 *    was at each one.
 * Req 124: filter by action type and date range. Req 125: search by student ID
 * or staff name or GUC email. Req 126: export the matching entries as a PDF.
 */

const STUDENTS_PER_PAGE = 10;
const VERSIONS_PER_PAGE = 6;

// A result is stored with the query it answers, so "loading" is simply "the
// stored result is for a different query".
type Loaded<T> = { key: string; search?: string; data?: T; error?: string };
type VersionList = Awaited<ReturnType<typeof getStudentScheduleHistory>>;

// Req 124: the action type and an inclusive date range. "" means no filter.
type Filters = { action: ScheduleHistoryAction | ""; from: string; to: string };
const NO_FILTERS: Filters = { action: "", from: "", to: "" };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function countFilters(filters: Filters): number {
    return [filters.action, filters.from, filters.to].filter(Boolean).length;
}

// Filters arrive in the URL when a student is opened from a filtered list.
function filtersFromUrl(params: URLSearchParams): Filters {
    const action = params.get("action");
    const day = (name: string) => (DAY.test(params.get(name) ?? "") ? params.get(name)! : "");
    return {
        action: action === "Processed" || action === "Reopened" ? action : "",
        from: day("from"),
        to: day("to"),
    };
}

// The action and date inputs, shared by both screens. Picking a start date
// after the end date (or the reverse) clears the other one, so the range is
// never reversed.
function FilterFields({
    filters,
    onChange,
    width,
}: {
    filters: Filters;
    onChange(next: Filters): void;
    width?: number;
}) {
    return (
        <>
            <Select
                label="Action"
                placeholder="All actions"
                data={["Processed", "Reopened"]}
                value={filters.action || null}
                onChange={(value) =>
                    onChange({ ...filters, action: (value ?? "") as Filters["action"] })
                }
                clearable
                radius="md"
                w={width}
            />
            <TextInput
                type="date"
                label="From"
                value={filters.from}
                max={filters.to || undefined}
                onChange={(event) => {
                    const from = event.currentTarget.value;
                    onChange({
                        ...filters,
                        from,
                        to: from && filters.to && from > filters.to ? "" : filters.to,
                    });
                }}
                radius="md"
                w={width}
            />
            <TextInput
                type="date"
                label="To"
                value={filters.to}
                min={filters.from || undefined}
                onChange={(event) => {
                    const to = event.currentTarget.value;
                    onChange({
                        ...filters,
                        to,
                        from: to && filters.from && to < filters.from ? "" : filters.from,
                    });
                }}
                radius="md"
                w={width}
            />
        </>
    );
}

// Req 126: downloads the entries that match the given search and filters.
function useHistoryExport() {
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState<string | null>(null);

    async function exportPdf(filters: ScheduleHistoryFilters & { studentId?: string }) {
        setExporting(true);
        setExportError(null);
        try {
            await downloadScheduleHistoryPdf(filters);
        } catch (error) {
            setExportError(
                error instanceof Error ? error.message : "Could not export the schedule history.",
            );
        } finally {
            setExporting(false);
        }
    }

    return { exporting, exportError, exportPdf, clearExportError: () => setExportError(null) };
}

function canViewHistory(role: string | undefined): boolean {
    return role === "Coordinator" || role === "Administrator";
}

function NotAllowed() {
    return (
        <Alert icon={<IconAlertCircle size={18} />} color="red" title="Not available">
            Only coordinators and administrators can view the schedule history.
        </Alert>
    );
}

function StudentAvatar({ name }: { name: string }) {
    return (
        <Flex
            w={38}
            h={38}
            align="center"
            justify="center"
            style={{
                borderRadius: "50%",
                background: "var(--mantine-color-brand-0)",
                flexShrink: 0,
            }}
        >
            <Text fw={500} fz={14} c="brand">
                {initials(name)}
            </Text>
        </Flex>
    );
}

function ActionBadge({
    action,
    size = "sm",
}: {
    action: ScheduleHistoryEntry["action"];
    size?: string;
}) {
    return <StatusBadge status={action} size={size} />;
}

const hoverStyles = `
.schedule-history-version:hover, .schedule-history-version:focus-visible {
    background: var(--mantine-color-brand-0);
}
/* Student screen: the details sit above the timetable, and move into their own
   left column once the panel is wide enough for three columns. */
.schedule-history-detail { container-type: inline-size; }
.schedule-history-main {
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
}
.schedule-history-info {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 16px 36px;
    border-bottom: 1px solid var(--mantine-color-gray-2);
}
@container (min-width: 1200px) {
    .schedule-history-main { grid-template-columns: 250px minmax(0, 1fr); }
    .schedule-history-info {
        flex-direction: column;
        flex-wrap: nowrap;
        align-items: stretch;
        gap: 18px;
        border-bottom: 0;
        border-right: 1px solid var(--mantine-color-gray-2);
    }
}`;

/* -------------------------------------------------------------------------- */
/* All students                                                               */
/* -------------------------------------------------------------------------- */

const DEFAULT_FILTERS = { search: "", action: "", from: "", to: "" };

export function ScheduleHistoryPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const allowed = canViewHistory(user?.role);
    const { filters, applied, appliedKey, setFilters, clear, active } =
        useFilterParams(DEFAULT_FILTERS);
    const query = { ...applied, action: applied.action as Filters["action"] };
    // The page counts only while the filters are the ones it was chosen for.
    const [pageState, setPageState] = useState({ key: "", page: 1 });
    const page = pageState.key === appliedKey ? pageState.page : 1;
    const { data, error, reload } = useLoad(
        () => getScheduleHistory({ ...query, page, pageSize: STUDENTS_PER_PAGE }),
        `${appliedKey}|${page}`,
        { enabled: allowed, fallback: "Could not load the schedule history." },
    );
    const { exporting, exportError, exportPdf, clearExportError } = useHistoryExport();

    if (!allowed) return <NotAllowed />;

    // The filters carry into the student's screen, and so does the search when it
    // matched a staff member (Req 125), so it opens on the matching versions.
    function openStudent(row: ScheduleHistoryStudent) {
        const carried = new URLSearchParams();
        const search = applied.search.trim();
        if (row.matchedStaff && search) carried.set("search", search);
        for (const name of ["action", "from", "to"] as const) {
            if (applied[name]) carried.set(name, applied[name]);
        }
        const text = carried.toString();
        navigate(`/schedule-history/${encodeURIComponent(row.studentId)}${text ? `?${text}` : ""}`);
    }

    return (
        <Stack gap={24}>
            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search: search.slice(0, 100) })}
                searchPlaceholder="Student name, ID or email, or staff name or email"
                active={active}
                onClear={clear}
                actions={
                    // Req 126: every matching entry, for all students.
                    <Button
                        size="xs"
                        variant="default"
                        leftSection={<IconDownload size={16} />}
                        loading={exporting}
                        disabled={!data || data.pagination.total === 0}
                        onClick={() => void exportPdf(query)}
                    >
                        Export PDF
                    </Button>
                }
            >
                <FilterFields
                    filters={{ ...filters, action: filters.action as Filters["action"] }}
                    onChange={(next) => setFilters(next)}
                />
            </FilterBar>

            {exportError && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Export failed"
                    withCloseButton
                    onClose={clearExportError}
                >
                    {exportError}
                </Alert>
            )}

            <DataTable<ScheduleHistoryStudent>
                rows={data?.students}
                rowKey={(row) => row.studentId}
                error={error}
                onRetry={reload}
                noun="student"
                minWidth={980}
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
                onRowClick={openStudent}
                rowLabel={(row) => `Open the schedule history of ${row.fullName ?? row.studentId}`}
                empty={
                    active
                        ? {
                              title: "No students match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : {
                              title: "No schedule history yet",
                              text: "No schedule has been processed or reopened yet.",
                          }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        render: (row) => (
                            <PersonCell name={row.fullName ?? row.studentId} detail={row.email} />
                        ),
                    },
                    { key: "id", header: "ID", nowrap: true, render: (row) => row.studentId },
                    {
                        key: "version",
                        header: "Version",
                        render: (row) => `v${row.latest.scheduleVersion}`,
                    },
                    {
                        // With a search or filter, this is the newest matching entry.
                        key: "action",
                        header: active ? "Latest match" : "Last action",
                        render: (row) => <StatusBadge status={row.latest.action} />,
                    },
                    {
                        key: "by",
                        header: "By",
                        render: (row) => (
                            <>
                                <Text fz={14}>
                                    {row.latest.staffFullName} · {row.latest.staffRole}
                                </Text>
                                <Text fz={13} c="dimmed">
                                    {row.latest.staffEmail}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "date",
                        header: "Date & time",
                        nowrap: true,
                        render: (row) => formatDateTime(row.latest.dateTime),
                    },
                    {
                        key: "reason",
                        header: "Reopening reason",
                        render: (row) => row.latest.reason ?? "—",
                    },
                ]}
            />
        </Stack>
    );
}

/* -------------------------------------------------------------------------- */
/* One student's versions                                                    */
/* -------------------------------------------------------------------------- */

function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <Box miw={0}>
            <Text fz={12} fw={600} c="gray.7" tt="uppercase" lts={0.5} mb={3}>
                {label}
            </Text>
            {children}
        </Box>
    );
}

// The student and the selected version's details, as labelled fields. Sits to
// the left of the timetable on wide screens and above it on narrower ones.
function VersionInfo({
    student,
    version,
    latest,
}: {
    student: VersionList["student"];
    version: ScheduleHistoryVersion | null;
    latest: boolean;
}) {
    const courses = version?.schedule?.registeredCourses ?? [];
    const creditHours = courses.reduce((total, course) => total + course.creditHours, 0);

    return (
        <Box className="schedule-history-info" p="lg">
            <Group gap={10} wrap="nowrap" align="flex-start" style={{ minWidth: 0 }}>
                <StudentAvatar name={student.fullName} />
                <Box miw={0}>
                    <Text fw={600} fz={16} lh={1.3}>
                        {student.fullName}
                    </Text>
                    <Text fz={14} c="gray.7">
                        {student.studentId}
                    </Text>
                    <Text fz={13} c="gray.7" style={{ overflowWrap: "anywhere" }}>
                        {student.email}
                    </Text>
                </Box>
            </Group>

            {version && (
                <>
                    <Field label="Version">
                        <Text fz={16} fw={700} mb={4}>
                            Version {version.scheduleVersion}
                        </Text>
                        <Group gap={6}>
                            <ActionBadge action={version.action} />
                            {latest && (
                                <Badge variant="outline" color="gray" size="sm">
                                    Latest
                                </Badge>
                            )}
                        </Group>
                    </Field>
                    <Field label="Date & time">
                        <Text fz={14}>{formatDate(version.dateTime)}</Text>
                        <Text fz={14} c="gray.7">
                            {formatTime(version.dateTime)}
                        </Text>
                    </Field>
                    <Field label={`${version.action} by`}>
                        <Text fz={14} fw={600}>
                            {version.staffFullName}
                        </Text>
                        <Text fz={13} c="gray.7" style={{ overflowWrap: "anywhere" }}>
                            {version.staffEmail}
                        </Text>
                        <Text fz={13} c="gray.7">
                            {version.staffRole}
                        </Text>
                    </Field>
                    {version.reason && (
                        <Field label="Reopening reason">
                            <Text fz={14} style={{ overflowWrap: "anywhere" }}>
                                {version.reason}
                            </Text>
                        </Field>
                    )}
                    {version.schedule && (
                        <Field label="Schedule">
                            <Text fz={14}>
                                {courses.length} {courses.length === 1 ? "course" : "courses"}
                            </Text>
                            <Text fz={14} c="gray.7">
                                {creditHours} credit hours
                            </Text>
                        </Field>
                    )}
                </>
            )}
        </Box>
    );
}

// The selected version's timetable, centred in the middle of the screen.
function VersionSchedule({ version }: { version: ScheduleHistoryVersion }) {
    if (!version.schedule) {
        return (
            <Box
                maw={940}
                mx="auto"
                p="md"
                style={{
                    border: "1px dashed var(--mantine-color-gray-4)",
                    borderRadius: 8,
                }}
            >
                <Text fz={14} fw={600}>
                    Schedule not recorded for this version
                </Text>
                <Text fz={14} c="gray.7" mt={2}>
                    This action was recorded before schedules were kept with the history, so only
                    its details are available.
                </Text>
            </Box>
        );
    }

    return (
        <Box maw={940} mx="auto">
            <Text fz={14} fw={700} mb={10}>
                {version.action === "Processed"
                    ? "Schedule as processed"
                    : "Schedule that was reopened"}
            </Text>
            <WeeklyScheduleGrid
                week={weekOf(version.schedule.meetings)}
                meetings={version.schedule.meetings}
            />
        </Box>
    );
}

export function StudentScheduleHistoryPage() {
    const { studentId = "" } = useParams<{ studentId: string }>();
    const { user } = useAuth();
    const allowed = canViewHistory(user?.role);
    const wide = useMediaQuery("(min-width: 62em)", true, { getInitialValueInEffect: false });

    // The students' list passes its filters in the URL, and its search when the
    // student was found through a staff member, so the versions open on the
    // entries that matched there.
    const [params] = useSearchParams();
    const [search, setSearch] = useState(() => params.get("search") ?? "");
    const [debouncedSearch] = useDebouncedValue(search, 250);
    const [filters, setFilters] = useState<Filters>(() => filtersFromUrl(params));
    const [filtersOpen, setFiltersOpen] = useState(() => countFilters(filtersFromUrl(params)) > 0);
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<Loaded<VersionList> | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const { exporting, exportError, exportPdf, clearExportError } = useHistoryExport();
    const { action, from, to } = filters;
    const key = `${studentId}|${debouncedSearch.trim()}|${action}|${from}|${to}|${page}`;

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        getStudentScheduleHistory(studentId, {
            search: debouncedSearch,
            action,
            from,
            to,
            page,
            pageSize: VERSIONS_PER_PAGE,
        })
            .then((data) => {
                if (!cancelled) setResult({ key, data });
            })
            .catch((error: unknown) => {
                if (!cancelled) setResult({ key, error: errorMessage(error) });
            });
        return () => {
            cancelled = true;
        };
    }, [allowed, studentId, debouncedSearch, action, from, to, page, key]);

    if (!allowed) return <NotAllowed />;

    const loading = result?.key !== key;
    const data = result?.data;
    const error = loading ? undefined : result?.error;
    const back = <BackNavigation label="Back to schedule history" to="/schedule-history" />;

    if (!data) {
        return (
            <Stack gap={16}>
                {back}
                <Paper
                    bg="white"
                    p="lg"
                    withBorder
                    style={{ borderColor: "var(--mantine-color-gray-1)" }}
                >
                    {error ? (
                        <Alert icon={<IconAlertCircle size={18} />} color="red" title="Error">
                            {error}
                        </Alert>
                    ) : (
                        <LoadingState variant="schedule" />
                    )}
                </Paper>
            </Stack>
        );
    }

    const { student, entries, pagination, latestEntryId } = data;
    // Opens on the most recent version; a selection that is not on the current
    // page falls back to the first version shown.
    const selected = entries.find((entry) => entry.id === selectedId) ?? entries[0] ?? null;
    const divider = "1px solid var(--mantine-color-gray-2)";
    const filterCount = countFilters(filters);
    const narrowed = Boolean(debouncedSearch.trim()) || filterCount > 0;

    return (
        <Stack gap={16}>
            {back}
            <Paper
                className="schedule-history-detail"
                bg="white"
                withBorder
                style={{
                    borderColor: "var(--mantine-color-gray-1)",
                    overflow: "hidden",
                    display: "grid",
                    gridTemplateColumns: wide ? "minmax(0, 1fr) 270px" : "minmax(0, 1fr)",
                }}
            >
                <style>{hoverStyles}</style>
                <Box className="schedule-history-main">
                    <VersionInfo
                        student={student}
                        version={error ? null : selected}
                        latest={selected != null && selected.id === latestEntryId}
                    />
                    <Box p="lg" style={{ minWidth: 0 }}>
                        {error && (
                            <Alert icon={<IconAlertCircle size={18} />} color="red" title="Error">
                                {error}
                            </Alert>
                        )}
                        {!error && selected && <VersionSchedule version={selected} />}
                        {!error && !selected && (
                            <Text c="gray.7" fz={14} py={30} ta="center">
                                {narrowed
                                    ? "No versions match your search and filters."
                                    : "This student's schedule has not been processed or reopened yet."}
                            </Text>
                        )}
                    </Box>
                </Box>

                <Box
                    p="lg"
                    bg="gray.0"
                    style={{
                        borderLeft: wide ? divider : undefined,
                        borderTop: wide ? undefined : divider,
                    }}
                >
                    <Group justify="space-between" mb={10}>
                        <Group gap={8}>
                            <Text fw={700}>Version history</Text>
                            {loading && <Loader size={14} color="brand" />}
                        </Group>
                        <Badge variant="light" color="gray">
                            {pagination.total}
                        </Badge>
                    </Group>
                    <TextInput
                        aria-label="Search versions by staff, action, reason or version number"
                        placeholder="Search versions"
                        leftSection={<IconSearch size={15} />}
                        value={search}
                        onChange={(event) => {
                            setSearch(event.currentTarget.value);
                            setPage(1);
                        }}
                        maxLength={100}
                        radius="md"
                        size="sm"
                        mb={8}
                    />
                    <Group gap={8} mb={10} grow>
                        {/* Req 124: the filters stay folded away until asked for. */}
                        <Button
                            variant={filterCount > 0 ? "light" : "default"}
                            size="xs"
                            radius="md"
                            leftSection={<IconFilter size={14} />}
                            aria-expanded={filtersOpen}
                            onClick={() => setFiltersOpen((open) => !open)}
                        >
                            Filters{filterCount > 0 ? ` (${filterCount})` : ""}
                        </Button>
                        {/* Req 126: this student's matching versions. */}
                        <Button
                            variant="default"
                            size="xs"
                            radius="md"
                            leftSection={<IconDownload size={14} />}
                            loading={exporting}
                            disabled={pagination.total === 0}
                            onClick={() =>
                                void exportPdf({
                                    studentId,
                                    search: debouncedSearch,
                                    action,
                                    from,
                                    to,
                                })
                            }
                        >
                            Export PDF
                        </Button>
                    </Group>
                    {filtersOpen && (
                        <Stack gap={8} mb={12}>
                            <FilterFields
                                filters={filters}
                                onChange={(next) => {
                                    setFilters(next);
                                    setPage(1);
                                }}
                            />
                            <Button
                                variant="subtle"
                                size="compact-sm"
                                w="fit-content"
                                disabled={filterCount === 0}
                                onClick={() => {
                                    setFilters(NO_FILTERS);
                                    setPage(1);
                                }}
                            >
                                Clear filters
                            </Button>
                        </Stack>
                    )}
                    {exportError && (
                        <Alert
                            color="red"
                            title="Export failed"
                            mb={10}
                            withCloseButton
                            onClose={clearExportError}
                        >
                            {exportError}
                        </Alert>
                    )}
                    <Stack gap={6} style={{ opacity: loading ? 0.6 : 1 }}>
                        {entries.map((entry) => {
                            const active = entry.id === selected?.id;
                            return (
                                <UnstyledButton
                                    key={entry.id}
                                    className="schedule-history-version"
                                    aria-pressed={active}
                                    aria-label={`Version ${entry.scheduleVersion}, ${entry.action} by ${entry.staffFullName} on ${formatDate(entry.dateTime)}`}
                                    onClick={() => setSelectedId(entry.id)}
                                    px={10}
                                    py={7}
                                    style={{
                                        borderRadius: 8,
                                        border: `1px solid ${active ? "var(--mantine-color-brand-5)" : "var(--mantine-color-gray-3)"}`,
                                        background: active
                                            ? "var(--mantine-color-brand-0)"
                                            : "var(--mantine-color-white)",
                                    }}
                                >
                                    <Group justify="space-between" wrap="nowrap" gap={8}>
                                        <Box miw={0}>
                                            <Group gap={6} wrap="nowrap">
                                                <Text fz={14} fw={700}>
                                                    v{entry.scheduleVersion}
                                                </Text>
                                                <ActionBadge action={entry.action} size="xs" />
                                            </Group>
                                            <Text fz={13} c="gray.7" truncate>
                                                {entry.staffFullName}
                                            </Text>
                                        </Box>
                                        <Box ta="right" style={{ whiteSpace: "nowrap" }}>
                                            <Text fz={13}>{formatDate(entry.dateTime)}</Text>
                                            <Text fz={12} c="gray.7">
                                                {formatTime(entry.dateTime)}
                                            </Text>
                                        </Box>
                                    </Group>
                                </UnstyledButton>
                            );
                        })}
                        {entries.length === 0 && (
                            <Text fz={14} c="gray.7" ta="center" py={16}>
                                {narrowed ? "No matching versions." : "No versions yet."}
                            </Text>
                        )}
                    </Stack>
                    {pagination.totalPages > 1 && (
                        <Flex justify="center" mt={12}>
                            <Pagination
                                value={pagination.page}
                                onChange={setPage}
                                total={pagination.totalPages}
                                radius="md"
                                color="brand"
                                size="sm"
                            />
                        </Flex>
                    )}
                </Box>
            </Paper>
        </Stack>
    );
}
