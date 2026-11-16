import { Box, Group, Text, ThemeIcon } from "@mantine/core";
import type { ComponentType } from "react";

export function AppHeader({ section, title, subtitle, icon: Icon }: { section?: string; title: string; subtitle: string; icon?: ComponentType<{ size?: number }> }) {
    // Legacy pages retain this component in their markup. The shared layout
    // supplies section and icon and is the single rendered page masthead.
    if (!section || !Icon) return null;
    return (
        <header className="page-masthead">
            <Group justify="space-between" align="flex-end" wrap="nowrap">
                <Box>
                    <Text component="h1" className="page-title">{title}</Text>
                    <Text className="page-subtitle">{subtitle}</Text>
                </Box>
                <Group gap="sm" wrap="nowrap" className="page-context">
                    <Text className="page-section">{section}</Text>
                    <ThemeIcon className="page-mark" variant="light" size={48} radius="md"><Icon size={24} /></ThemeIcon>
                </Group>
            </Group>
        </header>
    );
}
