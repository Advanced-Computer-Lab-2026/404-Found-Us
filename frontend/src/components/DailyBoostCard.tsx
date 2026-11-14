import { useState } from "react";
import { ActionIcon, Box, Group, Paper, Skeleton, Text, ThemeIcon, Tooltip } from "@mantine/core";
import { IconBulb, IconRefresh, IconSparkles } from "@tabler/icons-react";
import type { Profile, ProfileSummary } from "../api/profile.ts";
import { formatMotivation, getMotivationMessage, getMotivationPool } from "../utils/motivation.ts";

export function DailyBoostCard({
    profile,
    summary,
    className,
}: {
    profile: Profile;
    summary: ProfileSummary | null;
    className?: string;
}) {
    const [offset, setOffset] = useState(0);
    const firstName = profile.fullName.trim().split(/\s+/)[0];
    const input = {
        userId: profile.id,
        firstName,
        studentType: profile.studentType,
        gpa: summary?.student?.gpa,
        completedHours: summary?.student?.completedHours,
        semester: profile.currentSemester,
    };
    const pool = getMotivationPool(input);
    const daily = getMotivationMessage(input);
    const dailyIndex = daily
        ? Math.max(
              0,
              pool.findIndex((item) => item.id === daily.id),
          )
        : 0;
    const message = pool.length
        ? formatMotivation(pool[(dailyIndex + offset) % pool.length], input)
        : null;
    if (!message) return null;
    return (
        <Paper
            withBorder
            radius="lg"
            p={{ base: "md", sm: "xl" }}
            className={`profile-section daily-boost ${className ?? ""}`}
        >
            <Group justify="space-between" mb="md">
                <Group gap="sm">
                    <ThemeIcon variant="light" color="brand" size={40} radius="md">
                        <IconBulb size={20} />
                    </ThemeIcon>
                    <Text component="h2" fw={650} fz={19}>
                        Daily boost
                    </Text>
                </Group>
                <Tooltip label="Show another message">
                    <ActionIcon
                        variant="subtle"
                        color="brand"
                        aria-label="Show another message"
                        onClick={() => setOffset((value) => value + 1)}
                    >
                        <IconRefresh size={18} />
                    </ActionIcon>
                </Tooltip>
            </Group>
            <Box aria-live="polite" className="daily-boost-message">
                <Group gap={6}>
                    <IconSparkles size={16} />
                    <Text fw={700} fz={16}>
                        {message.title}
                    </Text>
                </Group>
                <Text size="sm" lh={1.6} mt="xs" className="daily-boost-text">
                    {message.text}
                </Text>
            </Box>
        </Paper>
    );
}

export function DailyBoostSkeleton() {
    return <Skeleton height={190} radius="lg" />;
}
