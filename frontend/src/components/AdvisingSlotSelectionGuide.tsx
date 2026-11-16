import { useState } from "react";
import { ActionIcon, Box, Modal, SimpleGrid, Stack, Text, ThemeIcon, Tooltip } from "@mantine/core";
import { IconArrowsShuffle, IconClick, IconHelpCircle } from "@tabler/icons-react";
import { RecordRow } from "./ui/index.tsx";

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
        detail: "Use the shuffle icon when a time has more than one available group.",
    },
];

export function AdvisingSlotSelectionGuide() {
    const [opened, setOpened] = useState(false);

    return (
        <>
            <Tooltip label="How slot selection works" withArrow>
                <ActionIcon
                    size="lg"
                    variant="light"
                    color="brand"
                    aria-label="Show slot selection help"
                    onClick={() => setOpened(true)}
                >
                    <IconHelpCircle size={20} stroke={2} />
                </ActionIcon>
            </Tooltip>
            <Modal
                opened={opened}
                onClose={() => setOpened(false)}
                title="How slot selection works"
                size="xl"
            >
                <Stack gap="md">
                    <Box>
                        <Text fw={650} fz={15}>
                            We know creating a schedule can be complex.
                        </Text>
                        <Text fz={13} c="dimmed" mt={2}>
                            Work through one course at a time. Your selections save immediately.
                        </Text>
                    </Box>
                    <SimpleGrid cols={{ base: 1, sm: 3 }} spacing={8}>
                        {guideItems.map((item, index) => (
                            <RecordRow key={item.title}>
                                <ThemeIcon
                                    size={26}
                                    radius="xl"
                                    variant="light"
                                    color="brand"
                                    aria-hidden
                                    mb={8}
                                >
                                    {index === 2 ? (
                                        <IconArrowsShuffle size={14} />
                                    ) : (
                                        <IconClick size={14} />
                                    )}
                                </ThemeIcon>
                                <Text fz={13} fw={650}>
                                    {item.title}
                                </Text>
                                <Text fz={12} c="dimmed" mt={2} lh={1.4}>
                                    {item.detail}
                                </Text>
                            </RecordRow>
                        ))}
                    </SimpleGrid>
                    <Text fz={12} c="dimmed">
                        Full groups cannot be selected. Scheduling rules, including clashes, are
                        checked before a group is saved.
                    </Text>
                </Stack>
            </Modal>
        </>
    );
}
