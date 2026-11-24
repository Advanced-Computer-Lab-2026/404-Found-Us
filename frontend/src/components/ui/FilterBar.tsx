import type { ReactNode } from "react";
import { Button, Group, Paper, Text, TextInput } from "@mantine/core";
import { IconFilterOff, IconSearch } from "@tabler/icons-react";
import "./filterBar.css";

/**
 * The search box and filters above a list. The search comes first and is the
 * widest; the rest share the remaining space. "Clear filters" is always in the
 * same place and works only when something is set.
 */
export function FilterBar({
    search,
    onSearch,
    searchPlaceholder,
    children,
    active,
    onClear,
    summary,
    actions,
    framed = true,
}: {
    search?: string;
    onSearch?: (value: string) => void;
    searchPlaceholder?: string;
    /** The other filters: Selects and date inputs, each with a label. */
    children?: ReactNode;
    active: boolean;
    onClear: () => void;
    /** Such as "12 students". */
    summary?: ReactNode;
    actions?: ReactNode;
    /** False when the bar already sits inside a card. */
    framed?: boolean;
}) {
    const content = (
        <>
            <div className="filter-bar-fields">
                {onSearch && (
                    <TextInput
                        className="filter-bar-search"
                        label="Search"
                        placeholder={searchPlaceholder}
                        leftSection={<IconSearch size={16} />}
                        value={search ?? ""}
                        onChange={(event) => onSearch(event.currentTarget.value)}
                    />
                )}
                {children}
            </div>
            <Group justify="space-between" mt={12} gap={12}>
                <Text component="div" fz="xs" c="dimmed" aria-live="polite">
                    {summary}
                </Text>
                <Group gap={8}>
                    <Button
                        variant="subtle"
                        color="gray"
                        size="xs"
                        leftSection={<IconFilterOff size={14} />}
                        disabled={!active}
                        onClick={onClear}
                    >
                        Clear filters
                    </Button>
                    {actions}
                </Group>
            </Group>
        </>
    );

    return framed ? <Paper p={20}>{content}</Paper> : <div>{content}</div>;
}
