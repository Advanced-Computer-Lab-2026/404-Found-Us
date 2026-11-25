import { Box, Group, Progress, Text } from "@mantine/core";

/** How far a template is from the credit hours it needs to be published. */
export function CreditHours({
    total,
    required,
    isBachelor,
}: {
    total: number;
    required: number | null;
    isBachelor: boolean;
}) {
    const short = required !== null && total < required;
    return (
        <Box>
            <Group justify="space-between" gap={8} mb={required === null ? 0 : 6}>
                <Text fz="sm" fw={600}>
                    {total} credit hours
                </Text>
                <Text fz="xs" c={short ? "orange.9" : "dimmed"}>
                    {required !== null
                        ? short
                            ? `${required - total} more needed to publish (${required})`
                            : `Enough to publish (${required} needed)`
                        : isBachelor
                          ? "Bachelor project limits apply"
                          : ""}
                </Text>
            </Group>
            {required !== null && (
                <Progress
                    value={Math.min(100, (total / required) * 100)}
                    color={short ? "orange" : "green"}
                    size="sm"
                    radius="xl"
                    aria-label={`${total} of ${required} credit hours`}
                />
            )}
        </Box>
    );
}
