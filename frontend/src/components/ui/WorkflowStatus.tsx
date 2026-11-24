import { Group, Text } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import { StatusBadge } from "./StatusBadge.tsx";

/** A student's workflow status and, when there is one, the step it is waiting on (Req 6). */
export function WorkflowStatus({
    status,
    blockingStep,
}: {
    status: string | null | undefined;
    blockingStep?: string | null;
}) {
    return (
        <>
            <StatusBadge status={status || "Not Started"} />
            {blockingStep && (
                <Group gap={4} mt={4} wrap="nowrap" c="red.8">
                    <IconAlertCircle size={14} style={{ flexShrink: 0 }} aria-hidden />
                    <Text fz="xs">{blockingStep}</Text>
                </Group>
            )}
        </>
    );
}
