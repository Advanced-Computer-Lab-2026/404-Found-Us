import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, Group, SegmentedControl, Stack, Text } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { AssignAdvisorModal } from "../components/AssignAdvisorModal.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getAdvisorsInSystem,
    getAssignments,
    type AdvisorSummary,
    type AssignmentRow,
} from "../api/advisorManagement.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PageFooter, pageSummary } from "../components/ui/Paged.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { errorMessage } from "../utils/errors.ts";
import { showError, showSuccess } from "../utils/feedback.ts";

// No filter means all students. Opening the page applies "unassigned" once (see below).
const DEFAULT_FILTERS = { search: "", status: "all" };

const STATUS_OPTIONS = [
    { value: "unassigned", label: "Unassigned" },
    { value: "assigned", label: "Assigned" },
    { value: "all", label: "All students" },
];

// Styled to sit beside the search box: same height, border and corners.
const SEGMENTED_STYLES = {
    root: {
        width: "auto", // filterBar.css gives inline filters 200px; this needs its labels' width
        height: 40,
        padding: 3,
        background: "var(--mantine-color-body)",
        border: "1px solid var(--mantine-color-gray-3)",
    },
    control: { display: "flex" },
    label: {
        display: "flex",
        alignItems: "center",
        height: "100%",
        paddingInline: 14,
        fontSize: "var(--mantine-font-size-sm)",
        fontWeight: 500,
    },
};

const PAGE_SIZE = 10;

function matchesStatus(student: AssignmentRow, status: string): boolean {
    if (status === "unassigned") return !student.assignedAdvisor;
    if (status === "assigned") return Boolean(student.assignedAdvisor);
    return true;
}

export function AdvisorAssignmentPage() {
    const { user } = useAuth();
    const { filters, applied, appliedKey, setFilters, clear, active } =
        useFilterParams(DEFAULT_FILTERS);
    const [students, setStudents] = useState<AssignmentRow[] | null>(null);
    const [advisors, setAdvisors] = useState<AdvisorSummary[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [advisorError, setAdvisorError] = useState<string | null>(null);
    // The students the modal is open for: one from a row button, or the selection.
    const [assigning, setAssigning] = useState<AssignmentRow[]>([]);
    const [reloadKey, setReloadKey] = useState(0);

    // On first open, start with the unassigned students unless the link already chose a status.
    useEffect(() => {
        if (!new URLSearchParams(window.location.search).has("status")) {
            setFilters({ status: "unassigned" });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only on first open
    }, []);

    useEffect(() => {
        let cancelled = false;

        getAssignments(applied.search.trim() || undefined)
            .then((data) => {
                if (cancelled) return;
                setStudents(data);
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err, "Failed to load students."));
            });

        return () => {
            cancelled = true;
        };
    }, [applied.search, reloadKey]);

    useEffect(() => {
        let cancelled = false;
        getAdvisorsInSystem()
            .then((result) => {
                if (!cancelled) {
                    setAdvisors(result);
                    setAdvisorError(null);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setAdvisorError(
                        err instanceof Error ? err.message : "Failed to load advisor workloads.",
                    );
                }
            });
        return () => {
            cancelled = true;
        };
    }, [reloadKey]);

    // The page cuts its own pages, so "select all" knows exactly which rows are showing.
    // Changing the search or the status returns to page 1.
    const viewKey = `${appliedKey}|${filters.status}`;
    const [pageState, setPageState] = useState({ key: viewKey, page: 1 });
    const visible = students?.filter((student) => matchesStatus(student, filters.status)) ?? null;
    const pages = Math.max(1, Math.ceil((visible?.length ?? 0) / PAGE_SIZE));
    const page = Math.min(pageState.key === viewKey ? pageState.page : 1, pages);
    const pageRows = visible?.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) ?? null;

    // The ticked students. They belong to one view and page: changing either clears them,
    // so the action never covers rows that are no longer on screen.
    const selectionKey = `${viewKey}|${page}`;
    const [selection, setSelection] = useState({ key: selectionKey, ids: new Set<string>() });
    const selectedIds = selection.key === selectionKey ? selection.ids : new Set<string>();
    const selectedRows = (pageRows ?? []).filter((student) => selectedIds.has(student.studentId));
    const allSelected =
        pageRows !== null && pageRows.length > 0 && selectedRows.length === pageRows.length;

    function setSelected(ids: Set<string>) {
        setSelection({ key: selectionKey, ids });
    }

    function toggleStudent(studentId: string) {
        const next = new Set(selectedIds);
        if (next.has(studentId)) next.delete(studentId);
        else next.add(studentId);
        setSelected(next);
    }

    function toggleAll() {
        setSelected(
            allSelected ? new Set() : new Set((pageRows ?? []).map((student) => student.studentId)),
        );
    }

    if (user?.role !== "Coordinator") {
        return <NoAccess text="Only coordinators can assign advisors." />;
    }

    const emptyState = applied.search.trim()
        ? { title: "No advising students match your search" }
        : filters.status === "unassigned"
          ? {
                title: "Every advising student has an advisor",
                text: "Switch to All students to see them.",
            }
          : filters.status === "assigned"
            ? { title: "No advising student has an advisor yet" }
            : { title: "No advising students yet" };

    return (
        <Stack gap={24}>
            <AppHeader
                title="Assign advisors"
                subtitle="Assign or reassign an advisor to an advising student"
            />

            {advisorError && (
                <Alert color="red" title="Advisor workloads unavailable">
                    {advisorError}
                </Alert>
            )}

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student ID, name or GUC email"
                active={active}
                onClear={clear}
                actions={
                    selectedRows.length > 0 ? (
                        <Group gap="xs" wrap="nowrap">
                            <Text fz="sm" fw={600}>
                                {selectedRows.length} selected
                            </Text>
                            <Button
                                variant="subtle"
                                color="gray"
                                size="xs"
                                onClick={() => setSelected(new Set())}
                            >
                                Clear selection
                            </Button>
                            <Button onClick={() => setAssigning(selectedRows)}>
                                Assign advisor
                            </Button>
                        </Group>
                    ) : undefined
                }
            >
                <SegmentedControl
                    aria-label="Advisor status"
                    data={STATUS_OPTIONS}
                    value={filters.status}
                    onChange={(status) => setFilters({ status })}
                    color="brand"
                    radius={10}
                    styles={SEGMENTED_STYLES}
                />
            </FilterBar>

            {/* 12px between table and footer, as DataTable spaces its own footer. */}
            <Stack gap={12}>
                <DataTable<AssignmentRow>
                    rows={pageRows}
                    rowKey={(student) => student.studentId}
                    error={error}
                    onRetry={() => setReloadKey((key) => key + 1)}
                    minWidth={650}
                    empty={emptyState}
                    columns={[
                        {
                            key: "select",
                            header: (
                                <Checkbox
                                    aria-label="Select every student on this page"
                                    checked={allSelected}
                                    indeterminate={selectedRows.length > 0 && !allSelected}
                                    onChange={toggleAll}
                                />
                            ),
                            width: 48,
                            render: (student) => (
                                <Checkbox
                                    aria-label={`Select ${student.fullName}`}
                                    checked={selectedIds.has(student.studentId)}
                                    onChange={() => toggleStudent(student.studentId)}
                                />
                            ),
                        },
                        {
                            key: "student",
                            header: "Student",
                            // No longer the first column, so it opts out of the centred cells.
                            align: "left",
                            render: (student) => (
                                <PersonCell name={student.fullName} detail={student.email} />
                            ),
                        },
                        {
                            key: "id",
                            header: "ID",
                            nowrap: true,
                            render: (student) => student.studentId,
                        },
                        {
                            key: "advisor",
                            header: "Current advisor",
                            render: (student) =>
                                student.assignedAdvisor ? (
                                    <Text fz="sm">{student.assignedAdvisor.fullName}</Text>
                                ) : (
                                    <Text c="dimmed">Unassigned</Text>
                                ),
                        },
                        {
                            key: "actions",
                            header: "Actions",
                            render: (student) => (
                                <Button
                                    size="xs"
                                    variant="light"
                                    onClick={() => setAssigning([student])}
                                >
                                    {student.assignedAdvisor ? "Change advisor" : "Assign advisor"}
                                </Button>
                            ),
                        },
                    ]}
                />

                {/* The same footer as other tables ("Showing 1–10 of 24 students"). The page draws it
                because it cuts its own pages, so "select all" knows which rows are showing. */}
                {!error && visible && visible.length > 0 && pageRows && (
                    <PageFooter
                        summary={pageSummary(
                            (page - 1) * PAGE_SIZE,
                            pageRows.length,
                            visible.length,
                            "student",
                        )}
                        page={page}
                        pages={pages}
                        onChange={(next) => setPageState({ key: viewKey, page: next })}
                    />
                )}
            </Stack>

            <AssignAdvisorModal
                key={assigning.map((student) => student.studentId).join(",") || "none"}
                students={assigning}
                advisors={advisors}
                onClose={() => setAssigning([])}
                onDone={(message, failures = []) => {
                    if (message) showSuccess("Advisor assigned", message);
                    if (failures.length > 0) {
                        showError(
                            `${failures.length} student${failures.length === 1 ? " was" : "s were"} not assigned`,
                            failures.join(" "),
                        );
                    }
                    setAssigning([]);
                    setSelected(new Set());
                    setReloadKey((key) => key + 1);
                }}
            />
        </Stack>
    );
}
