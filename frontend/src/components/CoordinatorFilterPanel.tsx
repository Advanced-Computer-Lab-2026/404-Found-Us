import type { ReactNode } from "react";
import { Button, Group, Paper, Stack, Text } from "@mantine/core";
import { IconFilter, IconRefresh } from "@tabler/icons-react";

export function CoordinatorFilterPanel({
    title,
    description,
    active,
    onReset,
    children,
}: {
    title: string;
    description: string;
    active: boolean;
    onReset: () => void;
    children: ReactNode;
}) {
    return (
        <Paper withBorder p="lg" radius="lg" className="workspace-filter-panel">
            <Stack gap={18}>
                <Group justify="space-between" align="flex-start">
                    <Group gap={10} align="flex-start">
                        <IconFilter size={18} color="var(--mantine-color-brand-6)" />
                        <div>
                            <Text fw={700} fz={15}>
                                {title}
                            </Text>
                            <Text fz={12} c="dimmed" mt={3}>
                                {description}
                            </Text>
                        </div>
                    </Group>
                    <Button
                        variant="subtle"
                        size="sm"
                        leftSection={<IconRefresh size={14} />}
                        disabled={!active}
                        onClick={onReset}
                    >
                        Reset filters
                    </Button>
                </Group>
                <div className="workspace-filter-grid">{children}</div>
            </Stack>
        </Paper>
    );
}
