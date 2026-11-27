import { Button, Stack } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { Link, useLocation, useParams } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { ExtraHoursRequestDetails } from "../components/ExtraHoursRequestDetails.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";

export function CoordinatorExtraHoursRequestPage() {
    const { id } = useParams();
    const { user } = useAuth();
    const location = useLocation();
    const from = location.state?.returnTo;
    const returnTo =
        typeof from === "string" &&
        (from === "/extra-hours-requests" || from.startsWith("/extra-hours-requests?"))
            ? from
            : "/extra-hours-requests";

    if (!["Coordinator", "Administrator"].includes(user?.role ?? "")) {
        return (
            <NoAccess text="Only coordinators and administrators can view extra-hours requests." />
        );
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader title="Extra-hours request" />
            <Button
                component={Link}
                to={returnTo}
                variant="subtle"
                leftSection={<IconArrowLeft size={16} />}
                style={{ alignSelf: "flex-start" }}
            >
                Back to requests
            </Button>
            {id && <ExtraHoursRequestDetails key={id} requestId={id} />}
        </Stack>
    );
}
