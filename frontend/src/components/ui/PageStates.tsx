import type { ReactNode } from "react";
import { Alert, Button, Group, Paper, Skeleton, Stack, Text, ThemeIcon } from "@mantine/core";
import { IconAlertCircle, IconInbox, IconLock, IconRefresh } from "@tabler/icons-react";

/** Nothing to show: says so, why, and (when there is one) what to do next. */
export function EmptyState({
    title,
    text,
    icon,
    action,
    framed = false,
}: {
    title: string;
    text?: ReactNode;
    icon?: ReactNode;
    action?: ReactNode;
    /** Puts it in its own card, for a page or tab that has nothing else. */
    framed?: boolean;
}) {
    const content = (
        <Stack align="center" gap={8} py={framed ? 16 : 40} px="lg">
            <ThemeIcon size={48} radius="xl" variant="light" color="gray" aria-hidden>
                {icon ?? <IconInbox size={24} />}
            </ThemeIcon>
            <Text fw={600} fz="md" ta="center">
                {title}
            </Text>
            {text && (
                <Text fz="sm" c="dimmed" ta="center" maw={480}>
                    {text}
                </Text>
            )}
            {action}
        </Stack>
    );
    return framed ? <Paper p={24}>{content}</Paper> : content;
}

/** Something could not be loaded. Give `onRetry` whenever trying again can help. */
export function ErrorState({
    message,
    title = "Something didn't load",
    onRetry,
    retrying = false,
}: {
    message: ReactNode;
    title?: string;
    onRetry?: () => void;
    retrying?: boolean;
}) {
    return (
        <Alert color="red" title={title} icon={<IconAlertCircle size={18} />} role="alert">
            <Stack gap={6} align="flex-start">
                <Text fz="sm">{message}</Text>
                {onRetry && (
                    <Button
                        size="compact-sm"
                        variant="light"
                        color="red"
                        leftSection={<IconRefresh size={14} />}
                        loading={retrying}
                        onClick={onRetry}
                    >
                        Try again
                    </Button>
                )}
            </Stack>
        </Alert>
    );
}

/** The shape of what is coming, so the page does not jump when it arrives. */
export function LoadingState({
    variant = "card",
    rows = 5,
    label = "Loading",
}: {
    /** "list" for tables, "card" for a block of details, "schedule" for a timetable. */
    variant?: "list" | "card" | "schedule";
    rows?: number;
    label?: string;
}) {
    return (
        <Stack gap={12} p={variant === "list" ? 16 : 0} w="100%" role="status" aria-label={label}>
            {variant === "list" &&
                Array.from({ length: rows }, (_, index) => (
                    <Group key={index} gap={16} wrap="nowrap">
                        <Skeleton height={16} style={{ flex: 2 }} />
                        <Skeleton height={16} style={{ flex: 1 }} />
                        <Skeleton height={16} style={{ flex: 1 }} />
                        <Skeleton height={24} width={88} radius="xl" />
                    </Group>
                ))}
            {variant === "card" && (
                <>
                    <Skeleton height={28} width="35%" />
                    <Skeleton height={16} />
                    <Skeleton height={16} width="85%" />
                    <Skeleton height={120} />
                </>
            )}
            {variant === "schedule" && (
                <>
                    <Skeleton height={20} width={160} />
                    <Skeleton height={460} />
                </>
            )}
        </Stack>
    );
}

/** A page this role cannot use. */
export function NoAccess({ text }: { text: ReactNode }) {
    return (
        <EmptyState
            framed
            icon={<IconLock size={24} />}
            title="You don't have access"
            text={text}
        />
    );
}
