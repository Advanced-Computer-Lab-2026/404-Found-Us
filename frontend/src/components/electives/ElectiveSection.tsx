import type { ReactNode } from "react";
import { Box, Group, Paper, Text } from "@mantine/core";

/**
 * A titled section of an elective page, on the same raised Paper the rest of
 * the app uses for its sections.
 */
export function ElectiveSection({
    title,
    description,
    actions,
    flush = false,
    children,
}: {
    title?: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    /** No padding around the content, for tables. */
    flush?: boolean;
    children: ReactNode;
}) {
    const head = (title || actions) && (
        <Group justify="space-between" align="flex-start" gap={12} mb={12} wrap="wrap">
            <Box miw={0}>
                {title && (
                    <Text component="h2" fw={700} fz="md" m={0}>
                        {title}
                    </Text>
                )}
                {description && (
                    <Text fz="sm" c="dimmed">
                        {description}
                    </Text>
                )}
            </Box>
            {actions}
        </Group>
    );
    return (
        <Paper p={flush ? 0 : 24} style={flush ? { overflow: "hidden" } : undefined}>
            {flush ? (
                <>
                    {head && (
                        <Box px={24} pt={20}>
                            {head}
                        </Box>
                    )}
                    {children}
                </>
            ) : (
                <>
                    {head}
                    {children}
                </>
            )}
        </Paper>
    );
}

/** A labelled value, such as "Seats: 42 of 50". */
export function ElectiveFact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <Box>
            <Text fz="xs" c="dimmed" tt="uppercase" fw={600} lts={0.4}>
                {label}
            </Text>
            <Box fz="sm" fw={500} mt={2}>
                {children}
            </Box>
        </Box>
    );
}
