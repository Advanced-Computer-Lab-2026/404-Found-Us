import { Badge, Group, Paper, Stack, Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { Term } from "../../api/terms.ts";
import { daysUntil, formatDate } from "../../utils/format.ts";

function DeadlineBadge({ date }: { date: string }) {
    const days = daysUntil(date);
    if (days === null) return null;
    if (days < 0) return <Badge color="gray">Passed</Badge>;
    const text = days === 0 ? "Today" : `${days} day${days === 1 ? "" : "s"} left`;
    return <Badge color={days <= 3 ? "orange" : "green"}>{text}</Badge>;
}

/** The active term and the dates everything in it depends on. */
export function TermDeadlines({
    term,
    showSwap = false,
    action,
}: {
    term: Term;
    showSwap?: boolean;
    action?: ReactNode;
}) {
    const deadlines = [
        { label: "Advising deadline", date: term.advisingDeadline },
        ...(showSwap ? [{ label: "Swap deadline", date: term.swapDeadline }] : []),
    ];

    return (
        <Paper px={24} py={16}>
            <Group justify="space-between" gap={24}>
                <Stack gap={2}>
                    <Text fz="xs" c="dimmed">
                        Active term
                    </Text>
                    <Text fz="lg" fw={700} lh={1.3}>
                        {term.name}
                    </Text>
                    <Text fz="xs" c="dimmed">
                        Teaching {formatDate(term.teachingStart)} – {formatDate(term.teachingEnd)}
                    </Text>
                </Stack>
                {deadlines.map(({ label, date }) => (
                    <Stack key={label} gap={2}>
                        <Text fz="xs" c="dimmed">
                            {label}
                        </Text>
                        <Group gap={8}>
                            <Text fz="md" fw={600}>
                                {formatDate(date)}
                            </Text>
                            <DeadlineBadge date={date} />
                        </Group>
                    </Stack>
                ))}
                {action}
            </Group>
        </Paper>
    );
}
