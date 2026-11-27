import { ActionIcon, Tooltip } from "@mantine/core";
import { IconCalendarShare } from "@tabler/icons-react";
import { Link } from "react-router";

/** Opens the page where a student connects, syncs or disconnects Google Calendar. */
export function GoogleCalendarButton() {
    return (
        <Tooltip label="Google Calendar">
            <ActionIcon
                component={Link}
                to="/calendar-integration"
                className="print-hidden"
                size={35}
                radius="md"
                variant="default"
                aria-label="Google Calendar"
            >
                <IconCalendarShare size={19} />
            </ActionIcon>
        </Tooltip>
    );
}
