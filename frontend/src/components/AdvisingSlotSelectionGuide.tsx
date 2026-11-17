import { useState } from "react";
import {
    ActionIcon,
    Box,
    Group,
    Modal,
    Paper,
    Stack,
    Text,
    ThemeIcon,
    Tooltip,
} from "@mantine/core";
import { IconClick, IconHelpCircle, IconListDetails } from "@tabler/icons-react";

const guideItems = [
    {
        title: "Choose a course",
        detail: "Select a course in the right panel to reveal its available slots.",
    },
    {
        title: "Choose a group",
        detail: "Click a group to select it. Click a selected group again to remove it.",
    },
    {
        title: "Browse other options",
        detail: "Press a multiple-options slot to view every available group in a popup list.",
    },
];

export function AdvisingSlotSelectionGuide() {
    const [opened, setOpened] = useState(false);

    return (
        <>
            <Tooltip label="How slot selection works" withArrow>
                <ActionIcon
                    size="lg"
                    radius="xl"
                    variant="light"
                    color="brand"
                    aria-label="Show slot selection help"
                    onClick={() => setOpened(true)}
                >
                    <IconHelpCircle size={21} stroke={2.2} />
                </ActionIcon>
            </Tooltip>
            <Modal
                opened={opened}
                onClose={() => setOpened(false)}
                title="How slot selection works"
                centered
                size="xl"
            >
                <Paper
                    p="md"
                    radius="lg"
                    style={{
                        background: "var(--mantine-color-brand-0)",
                        border: "1px solid var(--mantine-color-brand-2)",
                    }}
                >
                    <Group align="flex-start" gap="md" wrap="nowrap">
                        <ThemeIcon
                            size={64}
                            radius="xl"
                            variant="white"
                            color="brand"
                            style={{
                                border: "3px solid var(--mantine-color-brand-2)",
                                flexShrink: 0,
                            }}
                            aria-hidden
                        >
                            <IconHelpCircle size={34} stroke={2.2} />
                        </ThemeIcon>
                        <Stack gap={8} style={{ flex: 1, minWidth: 0 }}>
                            <Box>
                                <Text fw={700} size="lg" c="brand.9">
                                    We know creating a schedule can be complex.
                                </Text>
                                <Text size="sm" c="dimmed" mt={2}>
                                    Work through one course at a time. Your selections save
                                    immediately.
                                </Text>
                            </Box>
                            <Box
                                style={{
                                    display: "grid",
                                    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                                    gap: 8,
                                }}
                            >
                                {guideItems.map((item, index) => (
                                    <Box
                                        key={item.title}
                                        p="sm"
                                        style={{
                                            background: "var(--mantine-color-white)",
                                            borderRadius: 10,
                                            minWidth: 0,
                                        }}
                                    >
                                        <Group gap={6} wrap="nowrap" align="flex-start">
                                            <ThemeIcon
                                                size={22}
                                                radius="xl"
                                                variant="light"
                                                color="brand"
                                                aria-hidden
                                            >
                                                {index === 2 ? (
                                                    <IconListDetails size={13} />
                                                ) : (
                                                    <IconClick size={13} />
                                                )}
                                            </ThemeIcon>
                                            <Box style={{ minWidth: 0 }}>
                                                <Text size="xs" fw={700}>
                                                    {item.title}
                                                </Text>
                                                <Text size="xs" c="dimmed" mt={2} lh={1.3}>
                                                    {item.detail}
                                                </Text>
                                            </Box>
                                        </Group>
                                    </Box>
                                ))}
                            </Box>
                            <Text size="xs" c="dimmed">
                                Full groups cannot be selected. Scheduling rules, including clashes,
                                are checked before a group is saved.
                            </Text>
                        </Stack>
                    </Group>
                </Paper>
            </Modal>
        </>
    );
}
