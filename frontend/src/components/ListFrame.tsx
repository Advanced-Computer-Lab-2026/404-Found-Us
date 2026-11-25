import type { ReactNode } from "react";
import "./ListFrame.css";
import { Stack, Text } from "@mantine/core";

// One look for every list on the Wallet & payments page: rows divided by thin
// lines, directly on the page.

/** Props for a Mantine Table in one of these lists. */
export const LIST_TABLE_PROPS = {
    verticalSpacing: 9,
    horizontalSpacing: "lg",
    highlightOnHover: true,
} as const;

/** What a list shows when it has no rows. */
export function EmptyList({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
    return (
        <Stack align="center" gap={8} py={48} px="lg">
            {icon}
            <Text fw={600}>{title}</Text>
            <Text fz="sm" c="dimmed" ta="center">
                {text}
            </Text>
        </Stack>
    );
}
