import { useState, type ReactNode } from "react";
import { Group, Pagination, Stack, Text } from "@mantine/core";

/** How many rows or cards a list shows at a time. */
const PAGE_SIZE = 10;

/** What is shown, and the pages when there is more than one. */
export function PageFooter({
    summary,
    page,
    pages,
    onChange,
}: {
    summary: ReactNode;
    page: number;
    pages: number;
    onChange: (page: number) => void;
}) {
    return (
        <Group justify="space-between" gap={12}>
            <Text fz="xs" c="dimmed">
                {summary}
            </Text>
            {pages > 1 && <Pagination size="sm" total={pages} value={page} onChange={onChange} />}
        </Group>
    );
}

/** "Showing 1–10 of 24 students" */
export function pageSummary(first: number, count: number, total: number, noun: string): string {
    return `Showing ${first + 1}–${first + count} of ${total} ${noun}${total === 1 ? "" : "s"}`;
}

/**
 * Ten at a time of a list that is not a DataTable, such as cards. `children`
 * draws the items it is given. A list that fits on one page has no footer.
 */
export function Paged<Item>({
    items,
    noun,
    resetKey = "",
    children,
}: {
    items: readonly Item[];
    /** What one item is called, for "Showing 1–10 of 24 requests". */
    noun: string;
    /** When this changes the list returns to page 1. */
    resetKey?: string;
    children: (shown: Item[]) => ReactNode;
}) {
    const [state, setState] = useState({ key: resetKey, page: 1 });
    const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    const page = Math.min(state.key === resetKey ? state.page : 1, pages);
    const first = (page - 1) * PAGE_SIZE;
    const shown = items.slice(first, first + PAGE_SIZE);

    if (pages === 1) return children(shown);

    return (
        <Stack gap={12}>
            {children(shown)}
            <PageFooter
                summary={pageSummary(first, shown.length, items.length, noun)}
                page={page}
                pages={pages}
                onChange={(next) => setState({ key: resetKey, page: next })}
            />
        </Stack>
    );
}
