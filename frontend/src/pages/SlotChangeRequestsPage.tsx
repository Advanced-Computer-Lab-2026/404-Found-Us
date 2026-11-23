import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button, Flex, Stack } from "@mantine/core";
import { IconArrowsLeftRight } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { SlotChangeRequestList } from "../components/SlotChangeRequestList.tsx";
import { getMySchedule } from "../api/schedules.ts";
import { getMySlotChangeRequests, type SlotChangeRequest } from "../api/slotChanges.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { errorMessage } from "../utils/errors.ts";
import { LoadingState, ErrorState, NoAccess } from "../components/ui/PageStates.tsx";

// Req 41 and 42: the advising student's slot-change requests, with withdraw on pending ones.
export function SlotChangeRequestsPage() {
    const { user } = useAuth();
    const [requests, setRequests] = useState<SlotChangeRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Whether the schedule still takes requests (Ready for Student Review, before the deadline).
    const [canRequest, setCanRequest] = useState(false);

    useEffect(() => {
        let cancelled = false;
        getMySchedule()
            .then((schedule) => {
                if (!cancelled) setCanRequest(Boolean(schedule.canRespond));
            })
            .catch(() => undefined);
        getMySlotChangeRequests()
            .then((result) => {
                if (!cancelled) setRequests(result.requests);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, []);

    if (user?.role !== "Advising Student") {
        return <NoAccess text="Only advising students have slot-change requests." />;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <Flex justify="space-between" align="flex-end" gap="md" wrap="wrap">
                <AppHeader
                    title="Slot-change requests"
                    subtitle="Requests to change one lecture, tutorial or lab slot in your schedule"
                />
                {canRequest && (
                    <Button
                        component={Link}
                        to="/schedule?tab=schedule&pick=1"
                        leftSection={<IconArrowsLeftRight size={16} />}
                    >
                        {requests && requests.length > 0
                            ? "Request another slot change"
                            : "Request slot change"}
                    </Button>
                )}
            </Flex>
            {error && <ErrorState message={error} />}
            {!requests && !error && (
                <LoadingState variant="list" />
            )}
            {requests && (
                <SlotChangeRequestList
                    requests={requests}
                    onUpdated={(request) =>
                        setRequests((current) =>
                            current
                                ? current.map((item) => (item.id === request.id ? request : item))
                                : current,
                        )
                    }
                    emptyText="You have not requested any slot changes. You can send one from My schedule while it is Ready for Student Review."
                />
            )}
        </Stack>
    );
}
