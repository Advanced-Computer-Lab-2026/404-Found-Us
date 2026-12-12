import { useMemo, useState, type ReactNode } from "react";
import { Box, Table, UnstyledButton, type MantineSpacing, type StyleProp } from "@mantine/core";
import { IconChevronDown, IconChevronUp, IconSelector } from "@tabler/icons-react";
import { PageFooter, pageSummary } from "./Paged.tsx";
import { EmptyState, ErrorState, LoadingState } from "./PageStates.tsx";
import "./dataTable.css";

export type SortDirection = "asc" | "desc";

export interface DataColumn<Row> {
    key: string;
    header: ReactNode;
    render: (row: Row) => ReactNode;
    /**
     * "left" for longer text after the first column, such as names; "center" for a
     * first column of short values. Title and cells move together.
     */
    align?: "left" | "center";
    width?: StyleProp<number | string>;
    nowrap?: boolean;
    /**
     * Makes the column sortable: clicking its title sorts by this value, again
     * reverses. Text compares by locale, numbers numerically; empty values go last.
     */
    sort?: (row: Row) => string | number | null | undefined;
}

function compareValues(
    left: string | number | null | undefined,
    right: string | number | null | undefined,
): number {
    if (typeof left === "number" && typeof right === "number") return left - right;
    return String(left).localeCompare(String(right), undefined, {
        numeric: true,
        sensitivity: "base",
    });
}

interface ServerPagination {
    page: number;
    totalPages: number;
    total: number;
    onChange: (page: number) => void;
}

/**
 * Every list of records in the app. It shows its own loading, error and empty
 * states, scrolls sideways when the space is narrow instead of cutting columns
 * off, and a row that opens something also opens from the keyboard.
 */
export function DataTable<Row>({
    columns,
    rows,
    rowKey,
    loading = false,
    error,
    onRetry,
    empty,
    onRowClick,
    rowClickable,
    rowLabel,
    minWidth = 720,
    noun,
    pageSize,
    resetKey = "",
    pagination,
    defaultSort,
    totals,
    verticalSpacing,
}: {
    columns: DataColumn<Row>[];
    rows: Row[] | null | undefined;
    rowKey: (row: Row) => string;
    loading?: boolean;
    error?: string | null;
    onRetry?: () => void;
    empty: { title: string; text?: ReactNode; icon?: ReactNode; action?: ReactNode };
    onRowClick?: (row: Row) => void;
    /** With onRowClick: which rows open something. Leave it out when all of them do. */
    rowClickable?: (row: Row) => boolean;
    /** What opening a row does, for screen readers: "Open Sample Student's details". */
    rowLabel?: (row: Row) => string;
    minWidth?: number;
    /** What one row is called, for "Showing 1–10 of 24 students". */
    noun?: string;
    /** Splits the rows into pages in the browser. */
    pageSize?: number;
    /** When this changes (the filters, usually) the table returns to page 1. */
    resetKey?: string;
    /** For lists whose pages come from the server. */
    pagination?: ServerPagination;
    /** The sort the table opens with; the key of a column that has `sort`. */
    defaultSort?: { key: string; direction: SortDirection };
    /**
     * A totals row at the bottom of the table, after a firm line: what each column
     * shows there, by column key. Columns left out stay empty.
     */
    totals?: Record<string, ReactNode>;
    /** Row height, for a list that has to fit many rows; the theme's default otherwise. */
    verticalSpacing?: MantineSpacing;
}) {
    const [pageState, setPageState] = useState({ key: resetKey, page: 1 });
    const [sortState, setSortState] = useState(defaultSort ?? null);

    // Sorted before paging, so page 1 holds the first rows of the whole list.
    // Server-paged lists arrive one page at a time and are left in server order.
    const sortColumn = sortState && columns.find((column) => column.key === sortState.key);
    const sortedRows = useMemo(() => {
        if (!rows || pagination || !sortColumn?.sort || !sortState) return rows;
        const read = sortColumn.sort;
        const sign = sortState.direction === "asc" ? 1 : -1;
        return [...rows].sort((a, b) => {
            const left = read(a);
            const right = read(b);
            const leftEmpty = left == null || left === "";
            const rightEmpty = right == null || right === "";
            if (leftEmpty || rightEmpty) return Number(leftEmpty) - Number(rightEmpty);
            return sign * compareValues(left, right);
        });
    }, [rows, pagination, sortColumn, sortState]);

    function toggleSort(key: string) {
        setSortState((current) =>
            current?.key === key
                ? { key, direction: current.direction === "asc" ? "desc" : "asc" }
                : { key, direction: "asc" },
        );
        setPageState({ key: resetKey, page: 1 });
    }

    if (error) return <ErrorState message={error} onRetry={onRetry} />;
    if (loading || !rows || !sortedRows) {
        return <LoadingState variant="list" rows={Math.min(pageSize ?? 6, 8)} />;
    }
    if (rows.length === 0) {
        return <EmptyState {...empty} />;
    }

    const pages = pageSize ? Math.max(1, Math.ceil(sortedRows.length / pageSize)) : 1;
    const page = Math.min(pageState.key === resetKey ? pageState.page : 1, pages);
    const first = pageSize ? (page - 1) * pageSize : 0;
    const shown = pageSize ? sortedRows.slice(first, first + pageSize) : sortedRows;

    const footer = pagination
        ? { page: pagination.page, pages: pagination.totalPages, onChange: pagination.onChange }
        : { page, pages, onChange: (next: number) => setPageState({ key: resetKey, page: next }) };
    const summary = pagination
        ? `${pagination.total} ${noun ?? "record"}${pagination.total === 1 ? "" : "s"}`
        : pageSummary(first, shown.length, rows.length, noun ?? "record");

    return (
        <Box>
            <Table.ScrollContainer minWidth={minWidth} type="native">
                <Table highlightOnHover={Boolean(onRowClick)} verticalSpacing={verticalSpacing}>
                    <Table.Thead>
                        <Table.Tr>
                            {columns.map((column) => {
                                if (!column.sort || pagination) {
                                    return (
                                        <Table.Th
                                            key={column.key}
                                            ta={column.align}
                                            w={column.width}
                                        >
                                            {column.header}
                                        </Table.Th>
                                    );
                                }
                                const active = sortState?.key === column.key;
                                const direction = active ? sortState.direction : undefined;
                                const Icon = !direction
                                    ? IconSelector
                                    : direction === "asc"
                                      ? IconChevronUp
                                      : IconChevronDown;
                                return (
                                    <Table.Th
                                        key={column.key}
                                        ta={column.align}
                                        w={column.width}
                                        aria-sort={
                                            direction === "asc"
                                                ? "ascending"
                                                : direction === "desc"
                                                  ? "descending"
                                                  : "none"
                                        }
                                    >
                                        <UnstyledButton
                                            className="data-table-sort"
                                            data-active={active || undefined}
                                            onClick={() => toggleSort(column.key)}
                                        >
                                            {column.header}
                                            <Icon size={14} aria-hidden />
                                        </UnstyledButton>
                                    </Table.Th>
                                );
                            })}
                        </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                        {shown.map((row) => (
                            <Table.Tr
                                key={rowKey(row)}
                                {...(onRowClick && (rowClickable?.(row) ?? true)
                                    ? {
                                          className: "data-table-row",
                                          tabIndex: 0,
                                          "aria-label": rowLabel?.(row),
                                          onClick: () => onRowClick(row),
                                          onKeyDown: (event) => {
                                              // Not for keys pressed in a button inside the row.
                                              if (event.target !== event.currentTarget) return;
                                              if (event.key === "Enter" || event.key === " ") {
                                                  event.preventDefault();
                                                  onRowClick(row);
                                              }
                                          },
                                      }
                                    : {})}
                            >
                                {columns.map((column) => (
                                    <Table.Td
                                        key={column.key}
                                        ta={column.align}
                                        style={column.nowrap ? { whiteSpace: "nowrap" } : undefined}
                                    >
                                        {column.render(row)}
                                    </Table.Td>
                                ))}
                            </Table.Tr>
                        ))}
                    </Table.Tbody>
                    {totals && (
                        <Table.Tfoot>
                            <Table.Tr
                                style={{
                                    borderTop: "2px solid var(--mantine-color-gray-5)",
                                }}
                            >
                                {columns.map((column) => (
                                    <Table.Td
                                        key={column.key}
                                        ta={column.align}
                                        style={{ whiteSpace: "nowrap" }}
                                    >
                                        {totals[column.key] ?? null}
                                    </Table.Td>
                                ))}
                            </Table.Tr>
                        </Table.Tfoot>
                    )}
                </Table>
            </Table.ScrollContainer>
            {(noun || footer.pages > 1) && (
                <Box mt={12}>
                    <PageFooter summary={summary} {...footer} />
                </Box>
            )}
        </Box>
    );
}
