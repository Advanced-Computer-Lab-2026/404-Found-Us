import type { ReactNode } from "react";
import { Box, Group, Skeleton, Text, ThemeIcon, UnstyledButton } from "@mantine/core";
import { IconChevronRight } from "@tabler/icons-react";
import "./actionCard.css";

/**
 * Something to do or a place to go, as one large button. With a `count` it is a
 * queue: orange while something waits in it, green when it is empty.
 */
export function ActionCard({
    icon,
    title,
    detail,
    count,
    selected,
    onClick,
}: {
    icon: ReactNode;
    title: string;
    detail: string;
    /** null while it loads or when it could not be loaded; leave out for a plain link. */
    count?: number | null;
    /** For cards that choose what a list below shows. */
    selected?: boolean;
    onClick: () => void;
}) {
    const queue = count !== undefined;
    const color = !queue || count === null ? "brand" : count > 0 ? "orange" : "green";

    return (
        <UnstyledButton
            className="action-card"
            data-selected={selected || undefined}
            aria-pressed={selected}
            onClick={onClick}
        >
            <Group gap={12} wrap="nowrap" align="flex-start" style={{ flex: 1 }}>
                <ThemeIcon size={40} radius="md" variant="light" color={color} aria-hidden>
                    {icon}
                </ThemeIcon>
                <Box miw={0} style={{ flex: 1 }}>
                    <Text fz="sm" fw={600}>
                        {title}
                    </Text>
                    <Text fz="xs" c="dimmed">
                        {detail}
                    </Text>
                </Box>
                {queue ? (
                    count === null ? (
                        <Skeleton width={24} height={24} />
                    ) : (
                        <Text fz="xxl" fw={700} lh={1} c={`${color}.8`}>
                            {count}
                        </Text>
                    )
                ) : (
                    <IconChevronRight size={18} color="var(--mantine-color-gray-6)" aria-hidden />
                )}
            </Group>
        </UnstyledButton>
    );
}
