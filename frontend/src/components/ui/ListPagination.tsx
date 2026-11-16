import { Group, Pagination, Text } from "@mantine/core";
import { useState } from "react";

export const LIST_PAGE_SIZE = 10;

// eslint-disable-next-line react-refresh/only-export-components
export function useListPagination<T>(items: readonly T[], resetKey = "") {
    const [pageState, setPageState] = useState({ key: resetKey, page: 1 });
    const requestedPage = pageState.key === resetKey ? pageState.page : 1;
    const totalPages = Math.max(1, Math.ceil(items.length / LIST_PAGE_SIZE));
    const page = Math.min(requestedPage, totalPages);
    const from = items.length === 0 ? 0 : (page - 1) * LIST_PAGE_SIZE + 1;
    const to = Math.min(page * LIST_PAGE_SIZE, items.length);

    return {
        items: items.slice((page - 1) * LIST_PAGE_SIZE, page * LIST_PAGE_SIZE),
        page,
        totalPages,
        from,
        to,
        total: items.length,
        setPage: (nextPage: number) => setPageState({ key: resetKey, page: nextPage }),
    };
}

export function ListPagination({
    page,
    totalPages,
    from,
    to,
    total,
    onChange,
}: {
    page: number;
    totalPages: number;
    from: number;
    to: number;
    total: number;
    onChange: (page: number) => void;
}) {
    if (total <= LIST_PAGE_SIZE) return null;

    return (
        <Group justify="space-between" px={20} py={12} gap={12} wrap="wrap">
            <Text size="sm" c="dimmed">
                Showing {from}–{to} of {total}
            </Text>
            <Pagination value={page} total={totalPages} onChange={onChange} />
        </Group>
    );
}
