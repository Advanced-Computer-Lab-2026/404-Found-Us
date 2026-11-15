import { Box, Flex, Text } from "@mantine/core";

export function AppHeader({ title, subtitle }: { title: string; subtitle: string }) {
    return (
        <Flex align="center" gap={16} w="100%" className="app-header">
            <Box style={{ flex: 1 }}>
                <Text
                    fz={28}
                    fw={700}
                    lh={1.2}
                    tt="uppercase"
                    style={{
                        fontFamily: '"Avenir Next", Avenir, "Segoe UI", sans-serif',
                        letterSpacing: "0.06em",
                    }}
                >
                    {title}
                </Text>
                <Text fz={13} c="dimmed" lh={1.45}>
                    {subtitle}
                </Text>
            </Box>
        </Flex>
    );
}
