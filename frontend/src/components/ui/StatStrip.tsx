import type { ReactNode } from "react";
import { Box, SimpleGrid, Stack, Text, UnstyledButton } from "@mantine/core";

interface StatItem {
    label: string;
    value: ReactNode;
    tone?: "brand" | "orange" | "red" | "green" | "gray";
    onClick?: () => void;
}

/** Summary counts, with optional actions, for the enrollment dashboard. */
export function StatStrip({ items }: { items: StatItem[] }) {
    return (
        <SimpleGrid
            cols={{ base: Math.min(items.length, 2), md: Math.min(items.length, 4) }}
            spacing={12}
        >
            {items.map(({ label, value, tone = "brand", onClick }) => {
                const content = (
                    <Stack gap={4} ta="center">
                        <Text
                            fz={28}
                            fw={700}
                            c={`${tone}.7`}
                            style={{ fontVariantNumeric: "tabular-nums" }}
                        >
                            {value}
                        </Text>
                        <Text size="sm" c="dimmed">
                            {label}
                        </Text>
                    </Stack>
                );
                return onClick ? (
                    <UnstyledButton key={label} p={16} onClick={onClick}>
                        {content}
                    </UnstyledButton>
                ) : (
                    <Box key={label} p={16}>
                        {content}
                    </Box>
                );
            })}
        </SimpleGrid>
    );
}
