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
    Tooltip,
    UnstyledButton,
} from "@mantine/core";
import { useDebouncedValue, useMediaQuery } from "@mantine/hooks";
import {
    IconAlertCircle,
    IconChevronRight,
    IconDownload,
    IconFilter,
    IconSearch,
} from "@tabler/icons-react";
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
import { advisingScheduleColor } from "../components/advisingScheduleColors.ts";
import {
    ADVISING_SCHEDULE_SLOTS,
    findAdvisingScheduleSlot,
} from "../components/advisingScheduleSlots.ts";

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
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const ACTION_COLOR = { Processed: "green", Reopened: "orange" } as const;
const STUDENT_COLUMNS =
    "minmax(190px, 1.6fr) 84px 60px 104px minmax(180px, 1.5fr) 132px minmax(110px, 1.2fr) 20px";

// A result is stored with the query it answers, so "loading" is simply "the
// stored result is for a different query".
type Loaded<T> = { key: string; search?: string; data?: T; error?: string };
type StudentList = Awaited<ReturnType<typeof getScheduleHistory>>;
type VersionList = Awaited<ReturnType<typeof getStudentScheduleHistory>>;

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : "Could not load the schedule history.";
}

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

function formatDate(value: string): string {
    return new Date(value).toLocaleDateString([], { dateStyle: "medium" });
}

function formatTime(value: string): string {
    return new Date(value).toLocaleTimeString([], { timeStyle: "short" });
}

function initials(name: string): string {
    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");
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
    return (
        <Badge variant="light" color={ACTION_COLOR[action]} size={size}>
            {action}
        </Badge>
    );
}

const hoverStyles = `
.schedule-history-row:hover, .schedule-history-row:focus-visible,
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

function HeaderCell({ label }: { label: string }) {
    return (
        <Text fz={12} fw={500} c="gray.7" tt="uppercase" lts={0.6}>
            {label}
        </Text>
    );
}

function StudentRow({
    row,
    wide,
    last,
    onOpen,
}: {
    row: ScheduleHistoryStudent;
    wide: boolean;
    last: boolean;
    onOpen(): void;
}) {
    const { latest } = row;
    const name = row.fullName ?? row.studentId;
    const student = (
        <Flex align="center" gap={10} style={{ minWidth: 0 }}>
            <StudentAvatar name={name} />
            <Box miw={0}>
                <Text fw={600} fz={15} truncate>
                    {name}
                </Text>
                <Text fz={13} c="gray.7" truncate>
                    {wide ? (row.email ?? "—") : row.studentId}
                </Text>
            </Box>
        </Flex>
    );
    const staff = (
        <Box miw={0}>
            <Text fz={14} fw={500} truncate>
                {latest.staffFullName}
                <Text span c="gray.7" fw={400}>
                    {" "}
                    · {latest.staffRole}
                </Text>
            </Text>
            <Text fz={13} c="gray.7" truncate>
                {latest.staffEmail}
            </Text>
        </Box>
    );

    return (
        <UnstyledButton
            className="schedule-history-row"
            aria-label={`Open the schedule history of ${name}`}
            onClick={onOpen}
            px="lg"
            py={10}
            w="100%"
            style={{
                display: "grid",
                gridTemplateColumns: wide ? STUDENT_COLUMNS : "minmax(0, 1fr) auto",
                alignItems: "center",
                columnGap: 12,
                rowGap: 6,
                borderBottom: last ? undefined : "1px solid var(--mantine-color-gray-2)",
            }}
        >
            {wide ? (
                <>
                    {student}
                    <Text fz={14} fw={500}>
                        {row.studentId}
                    </Text>
                    <Text fz={14} fw={600}>
                        v{latest.scheduleVersion}
                    </Text>
                    <Box>
                        <ActionBadge action={latest.action} />
                    </Box>
                    {staff}
                    <Box>
                        <Text fz={14}>{formatDate(latest.dateTime)}</Text>
                        <Text fz={13} c="gray.7">
                            {formatTime(latest.dateTime)}
                        </Text>
                    </Box>
                    <Text fz={14} c={latest.reason ? undefined : "dimmed"} lineClamp={2}>
                        {latest.reason ?? "—"}
                    </Text>
                    <IconChevronRight size={18} color="var(--mantine-color-dark-5)" />
                </>
            ) : (
                <>
                    {student}
                    <Group gap={6} wrap="nowrap">
                        <Text fz={14} fw={600}>
                            v{latest.scheduleVersion}
                        </Text>
                        <ActionBadge action={latest.action} />
                    </Group>
                    {staff}
                    <Text fz={13} c="gray.7" ta="right">
                        {formatDate(latest.dateTime)}, {formatTime(latest.dateTime)}
                    </Text>
                    {latest.reason && (
                        <Text fz={14} lineClamp={2} style={{ gridColumn: "1 / -1" }}>
                            <Text span c="gray.7">
                                Reason:{" "}
                            </Text>
                            {latest.reason}
                        </Text>
                    )}
                </>
            )}
        </UnstyledButton>
    );
}

export function ScheduleHistoryPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const allowed = canViewHistory(user?.role);
    const wide = useMediaQuery("(min-width: 75em)", true, { getInitialValueInEffect: false });

    const [search, setSearch] = useState("");
    const [debouncedSearch] = useDebouncedValue(search, 250);
    const [filters, setFilters] = useState<Filters>(NO_FILTERS);
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<Loaded<StudentList> | null>(null);
    const { exporting, exportError, exportPdf, clearExportError } = useHistoryExport();
    const { action, from, to } = filters;
    const key = `${debouncedSearch.trim()}|${action}|${from}|${to}|${page}`;

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        getScheduleHistory({
            search: debouncedSearch,
            action,
            from,
            to,
            page,
            pageSize: STUDENTS_PER_PAGE,
        })
            .then((data) => {
                if (!cancelled) setResult({ key, search: debouncedSearch.trim(), data });
            })
            .catch((error: unknown) => {
                if (!cancelled) setResult({ key, error: errorMessage(error) });
            });
        return () => {
            cancelled = true;
        };
    }, [allowed, debouncedSearch, action, from, to, page, key]);

    if (!allowed) return <NotAllowed />;

    // While the next page or search loads, the previous rows stay on screen.
    const loading = result?.key !== key;
    const data = result?.data;
    const error = loading ? undefined : result?.error;
    const students = data?.students ?? [];
    const paging = data?.pagination;
    const first = paging ? (paging.page - 1) * paging.pageSize + 1 : 0;
    // With a search or filter, each row shows the student's newest matching entry.
    const narrowed = Boolean(debouncedSearch.trim()) || countFilters(filters) > 0;

    const panel = (
        <Paper
            bg="white"
            radius={24}
            p="lg"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <style>{hoverStyles}</style>
            <Group justify="space-between" gap={12} mb={12}>
                <Group gap={8}>
                    <Text fw={700}>Advising students</Text>
                    <Badge variant="light">{paging ? paging.total : "Loading"} results</Badge>
                    {loading && data && <Loader size={14} color="brand" />}
                </Group>
                {/* Req 126: every matching entry, for all students. */}
                <Button
                    variant="default"
                    radius="md"
                    leftSection={<IconDownload size={16} />}
                    loading={exporting}
                    disabled={!paging || paging.total === 0}
                    onClick={() => void exportPdf({ search: debouncedSearch, action, from, to })}
                >
                    Export PDF
                </Button>
            </Group>

            <Flex gap={12} wrap="wrap" align="flex-end" mb={14}>
                <TextInput
                    label="Search"
                    placeholder="Student name, ID or email, or staff name or email"
                    leftSection={<IconSearch size={17} />}
                    value={search}
                    onChange={(event) => {
                        setSearch(event.currentTarget.value);
                        setPage(1);
                    }}
                    maxLength={100}
                    radius="md"
                    style={{ flex: "1 1 300px" }}
                />
                <FilterFields
                    filters={filters}
                    onChange={(next) => {
                        setFilters(next);
                        setPage(1);
                    }}
                    width={160}
                />
                <Button
                    variant="subtle"
                    radius="md"
                    disabled={!search && countFilters(filters) === 0}
                    onClick={() => {
                        setSearch("");
                        setFilters(NO_FILTERS);
                        setPage(1);
                    }}
                >
                    Reset
                </Button>
            </Flex>

            {exportError && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Export failed"
                    mb={14}
                    withCloseButton
                    onClose={clearExportError}
                >
                    {exportError}
                </Alert>
            )}

            <Box
                style={{
                    border: "1px solid var(--mantine-color-gray-2)",
                    borderRadius: 18,
                    overflow: "hidden",
                }}
            >
                {!data && loading && (
                    <Box ta="center" py={40}>
                        <Loader color="brand" />
                    </Box>
                )}

                {error && (
                    <Box p="lg">
                        <Alert icon={<IconAlertCircle size={18} />} color="red" title="Error">
                            {error}
                        </Alert>
                    </Box>
                )}

                {data && !error && students.length === 0 && (
                    <Box ta="center" py={40} px="lg">
                        <Text c="gray.7" fz={15}>
                            {narrowed
                                ? "No students match your search and filters."
                                : "No schedule has been processed or reopened yet."}
                        </Text>
                    </Box>
                )}

                {data && !error && students.length > 0 && (
                    <Box style={{ opacity: loading ? 0.6 : 1, transition: "opacity 120ms ease" }}>
                        {wide && (
                            <Box
                                px="lg"
                                py={11}
                                bg="gray.0"
                                style={{
                                    borderBottom: "1px solid var(--mantine-color-gray-2)",
                                    display: "grid",
                                    gridTemplateColumns: STUDENT_COLUMNS,
                                    alignItems: "center",
                                    columnGap: 12,
                                }}
                            >
                                <HeaderCell label="Student" />
                                <HeaderCell label="ID" />
                                <HeaderCell label="Version" />
                                <HeaderCell label={narrowed ? "Latest match" : "Last action"} />
                                <HeaderCell label="By" />
                                <HeaderCell label="Date & time" />
                                <HeaderCell label="Reopening reason" />
                            </Box>
                        )}
                        {students.map((row, index) => (
                            <StudentRow
                                key={row.studentId}
                                row={row}
                                wide={wide}
                                last={index === students.length - 1}
                                onOpen={() => {
                                    // The filters carry into the student's screen, and
                                    // so does the search when it matched a staff member
                                    // (Req 125), so it opens on the matching versions.
                                    const carried = new URLSearchParams();
                                    if (row.matchedStaff && result?.search) {
                                        carried.set("search", result.search);
                                    }
                                    if (action) carried.set("action", action);
                                    if (from) carried.set("from", from);
                                    if (to) carried.set("to", to);
                                    const query = carried.toString();
                                    navigate(
                                        `/schedule-history/${encodeURIComponent(row.studentId)}` +
                                            (query ? `?${query}` : ""),
                                    );
                                }}
                            />
                        ))}
                    </Box>
                )}
            </Box>

            {paging && paging.total > 0 && (
                <Group justify="space-between" gap={12} mt={14}>
                    <Text fz={13} c="gray.7">
                        Showing {first}–{first + students.length - 1} of {paging.total} students
                    </Text>
                    {paging.totalPages > 1 && (
                        <Pagination
                            value={paging.page}
                            onChange={setPage}
                            total={paging.totalPages}
                            radius="md"
                            color="brand"
                            size="sm"
                        />
                    )}
                </Group>
            )}
        </Paper>
    );

    return (
        <Stack gap={16}>
            {/* Returns to the page the viewer came from, like the other pages. */}
            <BackNavigation />
            {panel}
        </Stack>
    );
}

/* -------------------------------------------------------------------------- */
/* One student's versions                                                    */
/* -------------------------------------------------------------------------- */

// Read-only week view in the style of the slot-allocation timetable. Every day
// column shares the available width, so the whole week is visible without
// scrolling in either direction.
function HistoryTimetable({
    schedule,
    wide,
}: {
    schedule: NonNullable<ScheduleHistoryVersion["schedule"]>;
    wide: boolean;
}) {
    const colorOrder = schedule.registeredCourses.map((course) => course.courseCode);
    const inGrid = schedule.meetings.filter(
        (meeting) =>
            DAYS.includes(meeting.day) &&
            findAdvisingScheduleSlot(meeting.startTime, meeting.endTime),
    );
    const outsideGrid = schedule.meetings.filter((meeting) => !inGrid.includes(meeting));
    const line = "1px solid var(--mantine-color-gray-3)";

    return (
        <Box>
            <Box style={{ border: line, borderRadius: 10, overflow: "hidden" }}>
                <Box
                    style={{
                        display: "grid",
                        gridTemplateColumns: `${wide ? 78 : 40}px repeat(6, minmax(0, 1fr))`,
                    }}
                >
                    <Box py={5} ta="center" bg="gray.0" style={{ borderBottom: line }}>
                        <Text fz={13} fw={700}>
                            Slot
                        </Text>
                    </Box>
                    {DAYS.map((day) => (
                        <Box
                            key={day}
                            py={5}
                            ta="center"
                            bg="gray.0"
                            style={{ borderBottom: line, borderLeft: line }}
                        >
                            <Text fz={13} fw={700} truncate>
                                {wide ? day : day.slice(0, 3)}
                            </Text>
                        </Box>
                    ))}
                    {ADVISING_SCHEDULE_SLOTS.flatMap((slot, slotIndex) => {
                        const lastRow = slotIndex === ADVISING_SCHEDULE_SLOTS.length - 1;
                        const rowBorder = lastRow ? undefined : line;
                        return [
                            <Flex
                                key={slot.label}
                                direction="column"
                                align="center"
                                justify="center"
                                bg="gray.0"
                                style={{ borderBottom: rowBorder }}
                            >
                                <Text fz={18} fw={800} lh={1.1}>
                                    {slot.label.replace("Slot ", "")}
                                </Text>
                                {wide && (
                                    <Text
                                        fz={11}
                                        fw={600}
                                        c="gray.7"
                                        style={{ whiteSpace: "nowrap" }}
                                    >
                                        {slot.startTime}–{slot.endTime}
                                    </Text>
                                )}
                            </Flex>,
                            ...DAYS.map((day) => (
                                <Box
                                    key={`${slot.label}-${day}`}
                                    style={{
                                        minHeight: 68,
                                        minWidth: 0,
                                        display: "grid",
                                        gap: 1,
                                        borderBottom: rowBorder,
                                        borderLeft: line,
                                    }}
                                >
                                    {inGrid
                                        .filter(
                                            (meeting) =>
                                                meeting.day === day &&
                                                meeting.startTime === slot.startTime,
                                        )
                                        .map((meeting) => {
                                            const color = advisingScheduleColor(
                                                meeting.courseCode,
                                                colorOrder,
                                            );
                                            const session = `${meeting.sessionType[0]?.toUpperCase() ?? ""}${meeting.sessionType.slice(1)} · G${meeting.groupNumber}`;
                                            return (
                                                <Tooltip
                                                    key={`${meeting.courseCode}-${meeting.sessionType}-${meeting.groupNumber}`}
                                                    label={`${meeting.courseName} · ${meeting.location}`}
                                                    withArrow
                                                >
                                                    <Box
                                                        aria-label={`${meeting.courseCode} ${meeting.courseName}, ${session}, ${meeting.location}`}
                                                        style={{
                                                            // Fills the cell: no card inside the cell.
                                                            minWidth: 0,
                                                            padding: "6px 8px",
                                                            borderLeft: `4px solid ${color.border}`,
                                                            background: color.bg,
                                                        }}
                                                    >
                                                        <Text
                                                            fz={13}
                                                            fw={700}
                                                            lh={1.25}
                                                            truncate
                                                            style={{ color: color.text }}
                                                        >
                                                            {meeting.courseCode}
                                                        </Text>
                                                        <Text fz={12} lh={1.25} truncate>
                                                            {session}
                                                        </Text>
                                                        <Text fz={12} lh={1.25} c="gray.7" truncate>
                                                            {meeting.location}
                                                        </Text>
                                                    </Box>
                                                </Tooltip>
                                            );
                                        })}
                                </Box>
                            )),
                        ];
                    })}
                </Box>
            </Box>
            {outsideGrid.length > 0 && (
                <Text fz={13} c="gray.7" mt={6}>
                    Outside the standard slots:{" "}
                    {outsideGrid
                        .map(
                            (meeting) =>
                                `${meeting.courseCode} ${meeting.sessionType} G${meeting.groupNumber} (${meeting.day} ${meeting.startTime}–${meeting.endTime})`,
                        )
                        .join(", ")}
                </Text>
            )}
        </Box>
    );
}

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
function VersionSchedule({ version, wide }: { version: ScheduleHistoryVersion; wide: boolean }) {
    if (!version.schedule) {
        return (
            <Box
                maw={940}
                mx="auto"
                p="md"
                style={{
                    border: "1px dashed var(--mantine-color-gray-4)",
                    borderRadius: 10,
                }}
            >
                <Text fz={15} fw={600}>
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
            <Text fz={15} fw={700} mb={10}>
                {version.action === "Processed"
                    ? "Schedule as processed"
                    : "Schedule that was reopened"}
            </Text>
            <HistoryTimetable schedule={version.schedule} wide={wide} />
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
                    radius={24}
                    p="lg"
                    withBorder
                    style={{ borderColor: "var(--mantine-color-gray-1)" }}
                >
                    {error ? (
                        <Alert icon={<IconAlertCircle size={18} />} color="red" title="Error">
                            {error}
                        </Alert>
                    ) : (
                        <Box ta="center" py={40}>
                            <Loader color="brand" />
                        </Box>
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
                radius={24}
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
                        {!error && selected && <VersionSchedule version={selected} wide={wide} />}
                        {!error && !selected && (
                            <Text c="gray.7" fz={15} py={30} ta="center">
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
                                        borderRadius: 10,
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
