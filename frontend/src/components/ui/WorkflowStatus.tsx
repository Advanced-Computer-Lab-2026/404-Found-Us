import { Box, Text } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import { StatusBadge } from "./StatusBadge.tsx";
import "./workflowStatus.css";

/**
 * A student's workflow status and, when there is one, the step it is waiting on
 * (Req 6). For a left-aligned column, so that both start at the same edge.
 */
export function WorkflowStatus({
    status,
    blockingStep,
}: {
    status: string | null | undefined;
    blockingStep?: string | null;
}) {
    return (
        <Box className="workflow-status">
            <StatusBadge status={status || "Not Started"} />
            {blockingStep && (
                <span className="workflow-blocking-step">
                    <IconAlertCircle size={16} aria-hidden />
                    <Text span fz="sm" fw={600} lh={1.4}>
                        {blockingStep}
                    </Text>
                </span>
            )}
        </Box>
    );
}
