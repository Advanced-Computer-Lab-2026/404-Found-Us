import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { ActionIcon, Avatar, Box, Flex, Indicator, Text } from "@mantine/core";
import { IconBell, IconSearch } from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";
import { listNotifications } from "../api/notifications.ts";

function initials(fullName: string): string {
    const parts = fullName.trim().split(/\s+/);
    return parts
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join("");
}

export function AppHeader({ title, subtitle }: { title: string; subtitle: string }) {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [hasUnread, setHasUnread] = useState(false);

    useEffect(() => {
        listNotifications()
            .then((res) => setHasUnread(res.notifications.some((n) => !n.isRead)))
            .catch(() => undefined);
    }, []);

    return (
        <Flex align="center" gap={16} w="100%">
            <Box style={{ flex: 1 }}>
                <Text fz={28} fw={600} lh={1.2}>
                    {title}
                </Text>
                <Text fz={13} c="dimmed" lh={1.45}>
                    {subtitle}
                </Text>
            </Box>

            <ActionIcon variant="subtle" color="gray" size={36} radius="md" disabled>
                <IconSearch size={20} />
            </ActionIcon>

            <Indicator disabled={!hasUnread} size={8} offset={4} color="brand">
                <ActionIcon
                    variant="subtle"
                    color="gray"
                    size={36}
                    radius="md"
                    onClick={() => navigate("/notifications")}
                >
                    <IconBell size={20} />
                </ActionIcon>
            </Indicator>

            {user && (
                <Flex align="center" gap={8} pl={8}>
                    <Avatar radius="xl" color="brand" size={36}>
                        {initials(user.fullName)}
                    </Avatar>
                    <Box>
                        <Text fz={13} fw={500} lh={1.3}>
                            {user.fullName}
                        </Text>
                        <Text fz={12} c="dimmed" lh={1.35}>
                            {user.role}
                        </Text>
                    </Box>
                </Flex>
            )}
        </Flex>
    );
}
