/*
 * Shared page primitives for the Registrar Almanac workspace.
 *
 * Every routed page composes from these so surfaces, counts, rows, and states
 * look identical everywhere. The reference composition is the Pending work
 * dashboard: masthead (from AppLayout) → back link → stat strip → panels.
 *
 * Rules:
 * - Panels are raised paper on the warm canvas, 24px corners, no border, no shadow.
 * - Stat tiles are 20px corners, centred colored number + muted label.
 * - Rows/cards inside panels are 12px corners with a 1px ledger border.
 * - Section labels are short uppercase structural labels, never kickers above headings.
 */
import type { ComponentType, ReactNode } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    SimpleGrid,
    Stack,
    Text,
    UnstyledButton,
    type BoxProps,
} from "@mantine/core";
import { IconAlertCircle, IconArrowLeft, IconChevronRight, IconInbox } from "@tabler/icons-react";
import { useLocation, useNavigate } from "react-router";

/* ---------------------------------------------------------------- Page --- */

/** Vertical rhythm for a page body (below the shared masthead). */
export function PageStack({
    children,
    gap = 16,
    className,
}: {
    children: ReactNode;
    gap?: number;
    className?: string;
}) {
    return (
        <Stack gap={gap} className={`ui-page${className ? ` ${className}` : ""}`}>
            {children}
        </Stack>
    );
}

/** The quiet "← Back" link shown under the masthead. */
export function PageBack({
    to,
    label = "Back",
    onClick,
}: {
    to?: string;
    label?: string;
    onClick?: () => void;
}) {
    const navigate = useNavigate();
    const location = useLocation();
    const state = location.state as { returnTo?: unknown } | null;
    const stateReturnTo =
        typeof state?.returnTo === "string" &&
        state.returnTo.startsWith("/") &&
        !state.returnTo.startsWith("//") &&
        state.returnTo !== `${location.pathname}${location.search}`
            ? state.returnTo
            : null;

    function handleBack() {
        if (stateReturnTo) {
            navigate(stateReturnTo);
        } else if (location.key !== "default") {
            navigate(-1);
        } else if (onClick) {
            onClick();
        } else if (to) {
            navigate(to);
        } else {
            navigate("/profile");
        }
    }

    return (
        <Button
            variant="subtle"
            color="gray"
            className="ui-back"
            leftSection={<IconArrowLeft size={16} />}
            onClick={handleBack}
        >
            {label}
        </Button>
    );
}

/* -------------------------------------------------------------- Panels --- */

type PanelProps = BoxProps & {
    children: ReactNode;
    /** Optional panel title (sans, 16px, 650). */
    title?: ReactNode;
    /** Optional one-line description under the title. */
    description?: ReactNode;
    /** Right-aligned actions on the title row. */
    actions?: ReactNode;
    /** Tighter padding for dense tables. */
    flush?: boolean;
    component?: "section" | "div" | "aside" | "form";
};

/** The main working surface. Use one per logical block of a page. */
export function Panel({
    children,
    title,
    description,
    actions,
    flush,
    component = "section",
    className,
    ...rest
}: PanelProps) {
    return (
        <Box
            component={component}
            className={`ui-panel${flush ? " is-flush" : ""}${className ? ` ${className}` : ""}`}
            {...rest}
        >
            {(title || actions) && (
                <Group
                    justify="space-between"
                    align="flex-start"
                    wrap="wrap"
                    gap="sm"
                    className="ui-panel-head"
                >
                    <Box miw={0}>
                        {title && (
                            <Text component="h2" className="ui-panel-title">
                                {title}
                            </Text>
                        )}
                        {description && <Text className="ui-panel-description">{description}</Text>}
                    </Box>
                    {actions && (
                        <Group gap="xs" wrap="wrap">
                            {actions}
                        </Group>
                    )}
                </Group>
            )}
            {children}
        </Box>
    );
}

/** Small uppercase structural label for a group inside a panel ("ADVISING STUDENTS · 18"). */
export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
    return (
        <Group justify="space-between" gap="xs" className="ui-section-label-row">
            <Text component="h3" className="ui-section-label">
                {children}
            </Text>
            {right}
        </Group>
    );
}

/* ---------------------------------------------------------- Stat tiles --- */

export type StatTone = "brand" | "orange" | "red" | "green" | "gray";

export interface StatItem {
    label: string;
    value: ReactNode;
    tone?: StatTone;
    /** Optional click-through (renders as a button). */
    onClick?: () => void;
}

/** One centred count tile, as in the Pending work header row. */
export function StatTile({ label, value, tone = "brand", onClick }: StatItem) {
    const content = (
        <>
            <Text className="ui-stat-value" data-tone={tone}>
                {value}
            </Text>
            <Text className="ui-stat-label">{label}</Text>
        </>
    );
    if (onClick) {
        return (
            <UnstyledButton className="ui-stat is-interactive" onClick={onClick}>
                {content}
            </UnstyledButton>
        );
    }
    return <Box className="ui-stat">{content}</Box>;
}

/** A row of 2–4 stat tiles. */
export function StatStrip({ items }: { items: StatItem[] }) {
    return (
        <SimpleGrid
            cols={{ base: Math.min(items.length, 2), md: Math.min(items.length, 4) }}
            spacing={12}
        >
            {items.map((item) => (
                <StatTile key={item.label} {...item} />
            ))}
        </SimpleGrid>
    );
}

/* --------------------------------------------------------- Count cards --- */

/**
 * Compact record row with a label, muted detail, and a count badge.
 * Interactive when onClick is passed; dims itself at zero.
 */
export function CountCard({
    label,
    detail,
    count,
    tone = "brand",
    selected,
    onClick,
}: {
    label: ReactNode;
    detail?: ReactNode;
    count: number;
    tone?: StatTone;
    selected?: boolean;
    onClick?: () => void;
}) {
    const empty = count === 0;
    const interactive = !!onClick && !empty;
    return (
        <UnstyledButton
            className="ui-record"
            data-selected={selected || undefined}
            data-empty={empty || undefined}
            disabled={!interactive}
            onClick={interactive ? onClick : undefined}
        >
            <Group justify="space-between" wrap="nowrap" gap={8}>
                <Box miw={0}>
                    <Text className="ui-record-title" truncate>
                        {label}
                    </Text>
                    {detail && (
                        <Text className="ui-record-detail" truncate>
                            {detail}
                        </Text>
                    )}
                </Box>
                <Group gap={4} wrap="nowrap">
                    <Badge variant="light" color={empty ? "gray" : tone} size="lg">
                        {count}
                    </Badge>
                    {interactive && <IconChevronRight size={14} className="ui-record-chevron" />}
                </Group>
            </Group>
        </UnstyledButton>
    );
}

/** Generic bordered row inside a panel (list items, history entries, request rows). */
export function RecordRow({
    children,
    onClick,
    selected,
    className,
}: {
    children: ReactNode;
    onClick?: () => void;
    selected?: boolean;
    className?: string;
}) {
    if (onClick) {
        return (
            <UnstyledButton
                className={`ui-record${className ? ` ${className}` : ""}`}
                data-selected={selected || undefined}
                onClick={onClick}
            >
                {children}
            </UnstyledButton>
        );
    }
    return (
        <Box
            className={`ui-record is-static${className ? ` ${className}` : ""}`}
            data-selected={selected || undefined}
        >
            {children}
        </Box>
    );
}

/** Label/value pair for detail views ("Advisor — Dr. Ahmed Hassan"). */
export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
    return (
        <Box className="ui-field">
            <Text className="ui-field-label">{label}</Text>
            <Box className="ui-field-value">{children}</Box>
        </Box>
    );
}

/* ------------------------------------------------------------- Filters --- */

/**
 * The standard filter block above a results panel: search on its own full-width
 * row, then labelled selects in a responsive grid (pass them as children of a
 * SimpleGrid). "Clear filters" sits quietly in the panel header while any filter is set.
 */
export function FilterPanel({
    children,
    description,
    active,
    onClear,
    clearLabel = "Clear filters",
}: {
    children: ReactNode;
    description?: ReactNode;
    active?: boolean;
    onClear?: () => void;
    clearLabel?: string;
}) {
    return (
        <Panel
            title="Filters"
            description={description}
            actions={
                onClear && active ? (
                    <Button variant="subtle" color="gray" size="xs" onClick={onClear}>
                        {clearLabel}
                    </Button>
                ) : undefined
            }
        >
            <Stack gap={12}>{children}</Stack>
        </Panel>
    );
}

/* -------------------------------------------------------------- Tables --- */

/** Scroll container for Mantine <Table> inside a Panel. Use with <Table className="ui-table">. */
export function TableFrame({ children }: { children: ReactNode }) {
    return <Box className="ui-table-frame">{children}</Box>;
}

/**
 * Quiet per-row action for tables and record rows. Gray until hovered; the
 * "danger" tone only turns red on hover/focus so a column of destructive
 * actions does not shout. For an icon-only action use a gray subtle ActionIcon
 * with className="ui-row-action" (and data-tone="danger") plus an aria-label.
 */
export function RowAction({
    children,
    tone = "default",
    leftSection,
    rightSection,
    disabled,
    loading,
    onClick,
    "aria-label": ariaLabel,
}: {
    children: ReactNode;
    tone?: "default" | "danger";
    leftSection?: ReactNode;
    rightSection?: ReactNode;
    disabled?: boolean;
    loading?: boolean;
    onClick?: () => void;
    "aria-label"?: string;
}) {
    return (
        <Button
            size="xs"
            variant="subtle"
            color="gray"
            className="ui-row-action"
            data-tone={tone}
            leftSection={leftSection}
            rightSection={rightSection}
            disabled={disabled}
            loading={loading}
            onClick={onClick}
            aria-label={ariaLabel}
        >
            {children}
        </Button>
    );
}

/* -------------------------------------------------------------- States --- */

export function LoadingState({ label = "Loading…" }: { label?: string }) {
    return (
        <Center className="ui-state" role="status" aria-live="polite">
            <Stack align="center" gap={10}>
                <Loader color="brand" size="sm" />
                <Text className="ui-state-text">{label}</Text>
            </Stack>
        </Center>
    );
}

export function EmptyState({
    title,
    description,
    icon: Icon = IconInbox,
    action,
}: {
    title: ReactNode;
    description?: ReactNode;
    icon?: ComponentType<{ size?: number; stroke?: number }>;
    action?: ReactNode;
}) {
    return (
        <Center className="ui-state">
            <Stack align="center" gap={6} maw={420} ta="center">
                <Box className="ui-state-icon">
                    <Icon size={22} stroke={1.6} />
                </Box>
                <Text className="ui-state-title">{title}</Text>
                {description && <Text className="ui-state-text">{description}</Text>}
                {action && <Box mt={8}>{action}</Box>}
            </Stack>
        </Center>
    );
}

export function ErrorState({ message, onRetry }: { message: ReactNode; onRetry?: () => void }) {
    return (
        <Alert
            color="red"
            variant="light"
            icon={<IconAlertCircle size={18} />}
            className="ui-error"
        >
            <Group justify="space-between" gap="sm" wrap="wrap">
                <Text fz={14}>{message}</Text>
                {onRetry && (
                    <Button size="xs" variant="subtle" color="red" onClick={onRetry}>
                        Try again
                    </Button>
                )}
            </Group>
        </Alert>
    );
}
