import { Badge, Group, List, RingProgress, Stack, Text, ThemeIcon, Tooltip } from "@mantine/core";
import { IconAlertTriangle, IconCheck } from "@tabler/icons-react";
import type { Elective } from "../../api/electives.ts";
import { attributeLabel } from "./electiveLabels.ts";
import "./electives.css";

/** Topic, teaching style, assessment and workload, as quiet chips. */
export function ElectiveAttributes({ elective }: { elective: Elective }) {
    const values = [
        ...elective.topicAreas,
        elective.teachingStyle && attributeLabel(elective.teachingStyle),
        elective.assessmentStyle && attributeLabel(elective.assessmentStyle),
        elective.workload && attributeLabel(elective.workload),
    ].filter(Boolean) as string[];
    if (values.length === 0) return null;
    return (
        <Group gap={6}>
            {values.map((value) => (
                <Badge key={value} variant="default" radius="sm" tt="none" fw={500}>
                    {value}
                </Badge>
            ))}
        </Group>
    );
}

function matchColor(score: number): string {
    return score >= 70 ? "green" : score >= 45 ? "brand" : "gray";
}

const MATCH_HINT =
    "How well this elective fits you, from your survey answers and your grades in related courses.";

/**
 * Req 133: the match score as a ring with its number, the word "Match" under
 * it, explained on hover. Rings in a table, under a "Match" column, leave the
 * word out.
 */
export function MatchScore({ score, size = 64 }: { score: number; size?: number }) {
    const labelled = size >= 56;
    return (
        <Tooltip
            label={MATCH_HINT}
            multiline
            w={240}
            withArrow
            events={{ hover: true, focus: false, touch: true }}
        >
            <Stack gap={4} align="center" aria-label={`${score}% match. ${MATCH_HINT}`}>
                <RingProgress
                    size={size}
                    thickness={size / 10}
                    roundCaps
                    sections={[{ value: score, color: matchColor(score) }]}
                    label={
                        <Text ta="center" fw={700} fz={size >= 64 ? "sm" : "xs"} lh={1}>
                            {score}%
                        </Text>
                    }
                />
                {labelled && (
                    <Text ta="center" fz="xs" c="dimmed" lh={1}>
                        Match
                    </Text>
                )}
            </Stack>
        </Tooltip>
    );
}

/** Why an elective suits the student (green) and what speaks against it (orange). */
export function ReasonList({
    reasons,
    cautions,
    limit,
}: {
    reasons: string[];
    cautions: string[];
    limit?: number;
}) {
    const shownReasons = limit ? reasons.slice(0, limit) : reasons;
    const shownCautions = limit
        ? cautions.slice(0, Math.max(1, limit - shownReasons.length))
        : cautions;
    if (shownReasons.length === 0 && shownCautions.length === 0) {
        return (
            <Text fz="sm" c="dimmed">
                No strong match either way. Take the survey to get reasons that fit you.
            </Text>
        );
    }
    return (
        <List spacing={4} size="sm" center className="elective-reasons">
            {shownReasons.map((reason) => (
                <List.Item
                    key={reason}
                    icon={
                        <ThemeIcon size={18} radius="xl" color="green" variant="light">
                            <IconCheck size={12} />
                        </ThemeIcon>
                    }
                >
                    {reason}
                </List.Item>
            ))}
            {shownCautions.map((caution) => (
                <List.Item
                    key={caution}
                    icon={
                        <ThemeIcon size={18} radius="xl" color="orange" variant="light">
                            <IconAlertTriangle size={12} />
                        </ThemeIcon>
                    }
                >
                    {caution}
                </List.Item>
            ))}
        </List>
    );
}

/** "12 of 50 seats left", or Full. */
export function SeatsLeft({ elective }: { elective: Elective }) {
    if (elective.isFull) {
        return (
            <Badge color="red" variant="light">
                Full
            </Badge>
        );
    }
    return (
        <Stack gap={0}>
            <Text fz="sm" fw={600}>
                {elective.seats.remaining} of {elective.seats.capacity}
            </Text>
            <Text fz="xs" c="dimmed">
                seats left
            </Text>
        </Stack>
    );
}
