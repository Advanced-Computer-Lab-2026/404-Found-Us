import type { ReactNode } from "react";
import { Center, Group, Loader, Pagination, ScrollArea, Stack, Text } from "@mantine/core";

/** Rows per page in the Wallet & payments tabs. */
export const WALLET_PAGE_SIZE = 7;

/**
 * Smallest height of a list area that fills the space left on the page. It is
 * low on purpose: the page itself should not need to scroll on a laptop screen.
 */
const MIN_FILL_HEIGHT = 160;

/** Makes an element take the height its flex-column parent has left. */
export const FILL_COLUMN = {
    flex: 1,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
} as const;

/**
 * A loading spinner in the middle of its container, both across and down. The
 * container must be a flex column with a height (the tab panels and the page
 * are); the spinner takes all the space left in it.
 */
export function CenteredLoader() {
    return (
        <Center style={{ flex: 1, minHeight: MIN_FILL_HEIGHT }}>
            <Loader color="brand" />
        </Center>
    );
}

interface PagedListProps {
    /**
     * Height of the list area; longer content scrolls inside it. "fill" takes
     * the height left in a flex-column parent, so the list ends where the page
     * (and the sidebar next to it) ends.
     */
    height: number | "fill";
    page: number;
    totalPages: number;
    /** Total number of records across all pages. */
    total: number;
    /** What one record is called, for the "3 payments" summary. */
    noun: string;
    onPageChange: (page: number) => void;
    /**
     * True while the page asked for has not arrived yet. The list area shows a
     * spinner instead of the old page, and the page control already shows the
     * page that was asked for.
     */
    loading?: boolean;
    children: ReactNode;
}

/**
 * A list with a set height and a page control that is always shown, so the
 * page keeps the same shape whether the list has one row or many.
 */
export function PagedList({
    height,
    page,
    totalPages,
    total,
    noun,
    onPageChange,
    loading = false,
    children,
}: PagedListProps) {
    const pages = Math.max(1, totalPages);
    const fill = height === "fill";

    return (
        <Stack gap={16} style={fill ? FILL_COLUMN : undefined}>
            {loading ? (
                <Center
                    h={fill ? undefined : height}
                    style={fill ? { flex: "1 1 0", minHeight: MIN_FILL_HEIGHT } : undefined}
                >
                    <Loader color="brand" />
                </Center>
            ) : (
                <ScrollArea
                    h={fill ? undefined : height}
                    style={fill ? { flex: "1 1 0", minHeight: MIN_FILL_HEIGHT } : undefined}
                    type="auto"
                    offsetScrollbars
                >
                    {children}
                </ScrollArea>
            )}
            <Group justify="space-between" align="center">
                <Text size="xs" c="dimmed">
                    Page {Math.min(page, pages)} of {pages} · {total} {noun}
                    {total === 1 ? "" : "s"}
                </Text>
                <Pagination
                    total={pages}
                    value={Math.min(page, pages)}
                    onChange={onPageChange}
                    color="brand"
                    radius="md"
                    size="sm"
                />
            </Group>
        </Stack>
    );
}
