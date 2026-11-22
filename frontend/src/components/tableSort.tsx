import { Group, Text, UnstyledButton } from "@mantine/core";
import { IconChevronDown, IconChevronUp, IconSelector } from "@tabler/icons-react";
import type { SortDirection } from "./useTableSort.ts";

/** A column header that sorts when clicked; plain text when the column cannot sort. */
export function SortHeader({
    label,
    active,
    direction,
    onSort,
}: {
    label: string;
    active?: boolean;
    direction?: SortDirection;
    onSort?: () => void;
}) {
    const text = (
        <Text fz={13} fw={600} c={active ? "dark.7" : "dimmed"} tt="uppercase" lts={0.5}>
            {label}
        </Text>
    );
    if (!onSort) return text;

    const Icon = !active ? IconSelector : direction === "asc" ? IconChevronUp : IconChevronDown;
    return (
        <UnstyledButton
            onClick={onSort}
            aria-label={`Sort by ${label}${active ? (direction === "asc" ? ", ascending" : ", descending") : ""}`}
        >
            <Group gap={4} wrap="nowrap">
                {text}
                <Icon size={14} color={active ? "var(--mantine-color-dark-7)" : "var(--mantine-color-gray-5)"} />
            </Group>
        </UnstyledButton>
    );
}
