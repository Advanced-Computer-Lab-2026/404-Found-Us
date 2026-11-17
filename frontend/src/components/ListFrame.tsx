import type { ReactNode } from "react";
import "./ListFrame.css";
import { Box, Stack, Text } from "@mantine/core";

// One look for every list on the Wallet & payments page: a rounded bordered
// frame, a tinted header row with small capital labels, and rows divided by
// thin lines.

const BORDER = "1px solid var(--mantine-color-default-border)";

/** Style of a header label, for table headers and plain header rows alike. */
export const LIST_HEADER_STYLE = {
    background: "var(--mantine-color-gray-light)",
    fontSize: 11,
    fontWeight: 500,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    color: "var(--mantine-color-dimmed)",
    paddingTop: 14,
    paddingBottom: 14,
} as const;

/** Props for a Mantine Table placed inside a ListFrame. */
export const LIST_TABLE_PROPS = {
    verticalSpacing: 9,
    horizontalSpacing: "lg",
    highlightOnHover: true,
    styles: { th: LIST_HEADER_STYLE },
} as const;

/** The rounded bordered frame around a list. `accent` tints the border, for a list that needs attention. */
export function ListFrame({ children, accent }: { children: ReactNode; accent?: string }) {
    return (
        <Box
            style={{
                border: accent ? `1px solid ${accent}` : BORDER,
                borderRadius: 18,
                overflow: "hidden",
            }}
        >
            {children}
        </Box>
    );
}

/** What a list shows when it has no rows. */
export function EmptyList({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
    return (
        <ListFrame>
            <Stack align="center" gap={8} py={48} px="lg">
                {icon}
                <Text fw={600}>{title}</Text>
                <Text fz={14} c="dimmed" ta="center">
                    {text}
                </Text>
            </Stack>
        </ListFrame>
    );
}

export const LIST_ROW_BORDER = BORDER;
