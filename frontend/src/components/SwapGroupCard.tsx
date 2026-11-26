import { Badge, Button, Group, Paper, Text } from "@mantine/core";
import { IconArrowsLeftRight } from "@tabler/icons-react";
import { Link } from "react-router";
import type { EligibleGroup } from "../api/swaps.ts";

const BUTTON_WIDTH = 124;

/** One eligible destination group: its number, its free seats, and its week on its own page. */
export function SwapGroupCard({
    group,
    selected,
    deadlinePassed = false,
    onToggle,
}: {
    group: EligibleGroup;
    selected: boolean;
    deadlinePassed?: boolean;
    onToggle: () => void;
}) {
    return (
        <Paper px={24} py={16} withBorder>
            <Group justify="space-between" gap={12}>
                <Text fz="lg" fw={700}>
                    Group {group.studyGroup}
                </Text>

                <Group gap={10}>
                    <Badge
                        size="lg"
                        variant="light"
                        color={group.seatsAvailable > 5 ? "green" : "orange"}
                    >
                        {group.seatsAvailable} {group.seatsAvailable === 1 ? "seat" : "seats"} left
                    </Badge>
                    {/* Both buttons share one width, so the two always line up and
                        selecting a group does not move anything. */}
                    <Button
                        component={Link}
                        to={`/swap-schedule/compare/${encodeURIComponent(group.studyGroup)}`}
                        variant="default"
                        leftSection={<IconArrowsLeftRight size={16} />}
                        w={BUTTON_WIDTH}
                    >
                        Compare
                    </Button>
                    <Button
                        color="brand"
                        variant={selected ? "light" : "filled"}
                        disabled={!group.hasSpace || deadlinePassed}
                        onClick={onToggle}
                        w={BUTTON_WIDTH}
                    >
                        {/* The deadline is shown above the list, so "Closed" is enough here. */}
                        {selected ? "Selected" : deadlinePassed ? "Closed" : "Select"}
                    </Button>
                </Group>
            </Group>
        </Paper>
    );
}
