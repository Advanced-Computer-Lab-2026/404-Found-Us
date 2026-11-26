import { useId, useState, type ReactNode } from "react";
import { Badge, Button, Text, TextInput } from "@mantine/core";
import { IconAdjustmentsHorizontal, IconSearch, IconX } from "@tabler/icons-react";
import "./filterBar.css";

/**
 * The search box and filters above a list, on one line. One or two filters sit
 * next to the search. More than that wait behind a "Filters" button, which says
 * how many are set, so the list starts near the top of the page.
 */
export function FilterBar({
    search,
    onSearch,
    searchPlaceholder,
    children,
    filterCount,
    active,
    onClear,
    summary,
    actions,
    large = false,
}: {
    search?: string;
    onSearch?: (value: string) => void;
    searchPlaceholder?: string;
    /** The other filters: Selects and date inputs, each with a label. */
    children?: ReactNode;
    /** How many of the filters are set. Given, the filters open from a button. */
    filterCount?: number;
    active: boolean;
    onClear: () => void;
    /** Such as "12 students". Text goes under the bar, a control on it. */
    summary?: ReactNode;
    actions?: ReactNode;
    /** A larger search box that takes the row's free width, where search is the main way in. */
    large?: boolean;
}) {
    const [opened, setOpened] = useState(false);
    const panelId = useId();
    const collapses = filterCount !== undefined;
    const summaryIsText = typeof summary === "string";

    return (
        <div className="filter-bar">
            <div className="filter-bar-row">
                {onSearch && (
                    <TextInput
                        className="filter-bar-search"
                        aria-label="Search"
                        placeholder={searchPlaceholder}
                        leftSection={<IconSearch size={large ? 18 : 16} />}
                        size={large ? "md" : undefined}
                        style={large ? { maxWidth: "none" } : undefined}
                        value={search ?? ""}
                        onChange={(event) => onSearch(event.currentTarget.value)}
                    />
                )}
                {!collapses && children && <div className="filter-bar-inline">{children}</div>}
                {collapses && (
                    <Button
                        variant={opened || filterCount > 0 ? "light" : "default"}
                        className="filter-bar-toggle"
                        leftSection={<IconAdjustmentsHorizontal size={16} />}
                        rightSection={
                            filterCount > 0 ? (
                                <Badge size="sm" variant="filled" circle>
                                    {filterCount}
                                </Badge>
                            ) : undefined
                        }
                        aria-expanded={opened}
                        aria-controls={panelId}
                        onClick={() => setOpened(!opened)}
                    >
                        Filters
                    </Button>
                )}
                {active && (
                    <Button
                        variant="subtle"
                        color="gray"
                        size="xs"
                        leftSection={<IconX size={14} />}
                        onClick={onClear}
                    >
                        Clear
                    </Button>
                )}
                {((summary && !summaryIsText) || actions) && (
                    <div className="filter-bar-end">
                        {!summaryIsText && summary}
                        {actions}
                    </div>
                )}
            </div>
            {collapses && opened && (
                <div id={panelId} className="filter-bar-panel">
                    {children}
                </div>
            )}
            {summaryIsText && (
                <Text fz="xs" c="dimmed" aria-live="polite">
                    {summary}
                </Text>
            )}
        </div>
    );
}
