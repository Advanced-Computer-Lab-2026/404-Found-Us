import type { ReactNode } from "react";
import { Avatar, Box, Group, Text } from "@mantine/core";
import { initials } from "../../utils/format.ts";

/** A person in a list: initials, name, and a second line such as their email. */
export function PersonCell({ name, detail }: { name: string; detail?: ReactNode }) {
    return (
        <Group gap={12} wrap="nowrap" className="person-cell">
            <Avatar color="brand" radius="xl" size={36} aria-hidden>
                {initials(name)}
            </Avatar>
            <Box miw={0}>
                <Text fz="sm" fw={600}>
                    {name}
                </Text>
                {detail && (
                    <Text fz="xs" c="dimmed" style={{ overflowWrap: "anywhere" }}>
                        {detail}
                    </Text>
                )}
            </Box>
        </Group>
    );
}
