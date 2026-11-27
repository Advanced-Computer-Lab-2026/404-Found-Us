import { Stack } from "@mantine/core";
import { useParams } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { ExtraHoursRequestDetails } from "../components/ExtraHoursRequestDetails.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";

// Back to the list (with its filters) is the layout's Back link above the title,
// the same one every inner page has.
export function CoordinatorExtraHoursRequestPage() {
    const { id } = useParams();
    const { user } = useAuth();

    if (!["Coordinator", "Administrator"].includes(user?.role ?? "")) {
        return (
            <NoAccess text="Only coordinators and administrators can view extra-hours requests." />
        );
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader title="Extra-hours request" />
            {id && <ExtraHoursRequestDetails key={id} requestId={id} />}
        </Stack>
    );
}
