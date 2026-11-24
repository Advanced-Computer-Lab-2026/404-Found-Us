import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button, Select, Stack, TextInput } from "@mantine/core";
import { IconArrowsLeftRight } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { SlotChangeRequestList } from "../components/SlotChangeRequestList.tsx";
import { getMySchedule } from "../api/schedules.ts";
import { getMySlotChangeRequests, type SlotChangeRequest } from "../api/slotChanges.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { errorMessage } from "../utils/errors.ts";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { ErrorState, NoAccess } from "../components/ui/PageStates.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { startOfDay } from "../utils/format.ts";

const STATUS_OPTIONS = [
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
    { value: "withdrawn", label: "Withdrawn" },
];

const DEFAULT_FILTERS = { search: "", status: "", from: "", to: "" };

/** Spaces do not matter: "CSEN 301" finds CSEN301. */
const compact = (text: string) => text.toLowerCase().replace(/\s+/g, "");

function matches(request: SlotChangeRequest, filters: typeof DEFAULT_FILTERS): boolean {
    const text = `${request.courseCode} ${request.courseName} ${request.sessionType}`;
    const day = startOfDay(request.createdAt);
    return (
        compact(text).includes(compact(filters.search)) &&
        (!filters.status || request.status === filters.status) &&
        (!filters.from || day >= new Date(`${filters.from}T00:00`)) &&
        (!filters.to || day <= new Date(`${filters.to}T00:00`))
    );
}

// Req 41 and 42: the advising student's slot-change requests, with withdraw on pending ones.
export function SlotChangeRequestsPage() {
    const { user } = useAuth();
    const [requests, setRequests] = useState<SlotChangeRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    const { filters, setFilters, clear, active, filterCount } = useFilterParams(DEFAULT_FILTERS);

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
            <AppHeader
                title="Slot-change requests"
                subtitle="Requests to change one lecture, tutorial or lab slot in your schedule"
            />

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Course code or name"
                filterCount={filterCount}
                active={active}
                onClear={clear}
                actions={
                    canRequest && (
                        <Button
                            component={Link}
                            to="/schedule?tab=schedule&pick=1"
                            leftSection={<IconArrowsLeftRight size={16} />}
                        >
                            {requests && requests.length > 0
                                ? "Request another slot change"
                                : "Request slot change"}
                        </Button>
                    )
                }
            >
                <Select
                    label="Status"
                    placeholder="All statuses"
                    data={STATUS_OPTIONS}
                    value={filters.status || null}
                    onChange={(status) => setFilters({ status })}
                    clearable
                />
                <TextInput
                    label="Submitted from"
                    type="date"
                    value={filters.from}
                    max={filters.to || undefined}
                    onChange={(event) => setFilters({ from: event.currentTarget.value })}
                />
                <TextInput
                    label="Submitted to"
                    type="date"
                    value={filters.to}
                    min={filters.from || undefined}
                    onChange={(event) => setFilters({ to: event.currentTarget.value })}
                />
            </FilterBar>

            {error ? (
                <ErrorState message={error} />
            ) : (
                <SlotChangeRequestList
                    requests={requests?.filter((request) => matches(request, filters)) ?? null}
                    filtered={active}
                    resetKey={JSON.stringify(filters)}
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
