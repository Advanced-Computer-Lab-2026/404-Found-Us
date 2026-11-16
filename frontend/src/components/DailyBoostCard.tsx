import { useState } from "react";
import { ActionIcon, Box, Group, Skeleton, Text, Tooltip } from "@mantine/core";
import { IconRefresh, IconSparkles } from "@tabler/icons-react";
import type { Profile, ProfileSummary } from "../api/profile.ts";
import { Panel, RecordRow } from "./ui/index.tsx";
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
        <Panel
            className={className}
            title="Daily boost"
            actions={
                <Tooltip label="Show another message">
                    <ActionIcon
                        variant="subtle"
                        color="gray"
                        aria-label="Show another message"
                        onClick={() => setOffset((value) => value + 1)}
                    >
                        <IconRefresh size={18} />
                    </ActionIcon>
                </Tooltip>
            }
        >
            <RecordRow>
                <Box aria-live="polite">
                    <Group gap={8} wrap="nowrap" align="flex-start">
                        <IconSparkles size={16} color="var(--accent-600)" style={{ marginTop: 3, flexShrink: 0 }} />
                        <Box miw={0}>
                            <Text fw={650} fz={15}>
                                {message.title}
                            </Text>
                            <Text fz={14} lh={1.55} c="var(--app-text-muted)" mt={4}>
                                {message.text}
                            </Text>
                        </Box>
                    </Group>
                </Box>
            </RecordRow>
        </Panel>
    );
}

export function DailyBoostSkeleton() {
    return <Skeleton height={160} radius={24} />;
}
