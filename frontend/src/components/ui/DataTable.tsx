import { useState, type ReactNode } from "react";
import { Box, Group, Pagination, Table, Text, type StyleProp } from "@mantine/core";
import { EmptyState, ErrorState, LoadingState } from "./PageStates.tsx";
import "./dataTable.css";

export interface DataColumn<Row> {
    key: string;
    header: ReactNode;
    render: (row: Row) => ReactNode;
    /** For longer text after the first column, such as names. Title and cells move together. */
    align?: "left";
    width?: StyleProp<number | string>;
    nowrap?: boolean;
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
    rowLabel,
    minWidth = 720,
    noun,
    pageSize,
    resetKey = "",
    pagination,
}: {
    columns: DataColumn<Row>[];
    rows: Row[] | null | undefined;
    rowKey: (row: Row) => string;
    loading?: boolean;
    error?: string | null;
    onRetry?: () => void;
    empty: { title: string; text?: ReactNode; icon?: ReactNode; action?: ReactNode };
    onRowClick?: (row: Row) => void;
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
}) {
    const [pageState, setPageState] = useState({ key: resetKey, page: 1 });

    if (error) return <ErrorState message={error} onRetry={onRetry} />;
    if (loading || !rows) {
        return (
            <Box className="data-table-frame">
                <LoadingState variant="list" rows={Math.min(pageSize ?? 6, 8)} />
            </Box>
        );
    }
    if (rows.length === 0) {
        return (
            <Box className="data-table-frame">
                <EmptyState {...empty} />
            </Box>
        );
    }

    const pages = pageSize ? Math.max(1, Math.ceil(rows.length / pageSize)) : 1;
    const page = Math.min(pageState.key === resetKey ? pageState.page : 1, pages);
    const first = pageSize ? (page - 1) * pageSize : 0;
    const shown = pageSize ? rows.slice(first, first + pageSize) : rows;

    const footer = pagination
        ? { page: pagination.page, pages: pagination.totalPages, onChange: pagination.onChange }
        : { page, pages, onChange: (next: number) => setPageState({ key: resetKey, page: next }) };
    const summary = pagination
        ? `${pagination.total} ${noun ?? "record"}${pagination.total === 1 ? "" : "s"}`
        : `Showing ${first + 1}–${first + shown.length} of ${rows.length} ${noun ?? "record"}${rows.length === 1 ? "" : "s"}`;

    return (
        <Box>
            <Box className="data-table-frame">
                <Table.ScrollContainer minWidth={minWidth} type="native">
                    <Table highlightOnHover={Boolean(onRowClick)}>
                        <Table.Thead>
                            <Table.Tr>
                                {columns.map((column) => (
                                    <Table.Th key={column.key} ta={column.align} w={column.width}>
                                        {column.header}
                                    </Table.Th>
                                ))}
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {shown.map((row) => (
                                <Table.Tr
                                    key={rowKey(row)}
                                    {...(onRowClick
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
                                            style={
                                                column.nowrap ? { whiteSpace: "nowrap" } : undefined
                                            }
                                        >
                                            {column.render(row)}
                                        </Table.Td>
                                    ))}
                                </Table.Tr>
                            ))}
                        </Table.Tbody>
                    </Table>
                </Table.ScrollContainer>
            </Box>
            {(noun || footer.pages > 1) && (
                <Group justify="space-between" gap={12} mt={12}>
                    <Text fz="xs" c="dimmed">
                        {summary}
                    </Text>
                    {footer.pages > 1 && (
                        <Pagination
                            size="sm"
                            total={footer.pages}
                            value={footer.page}
                            onChange={footer.onChange}
                        />
                    )}
                </Group>
            )}
        </Box>
    );
}
