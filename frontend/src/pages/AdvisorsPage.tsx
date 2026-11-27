import { useState } from "react";
import { useSearchParams } from "react-router";
import { Button, Stack, Text } from "@mantine/core";
import { IconUserPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { AddAdvisorModal } from "../components/AddAdvisorModal.tsx";
import { RemoveAdvisorModal } from "../components/RemoveAdvisorModal.tsx";
import { AdvisorDetailsModal } from "../components/AdvisorDetailsModal.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { getAdvisorsInSystem, type AdvisorSummary } from "../api/advisorManagement.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import "./advisors.css";

const DEFAULT_FILTERS = { search: "" };
const ADVISOR_PARAM = "advisor";

export function AdvisorsPage() {
    const { user } = useAuth();
    const allowed = user?.role === "Coordinator";
    const {
        data: advisors,
        error,
        reload,
    } = useLoad(getAdvisorsInSystem, "", {
        enabled: allowed,
        fallback: "Failed to load advisors.",
    });
    const { filters, setFilters, clear, active } = useFilterParams(DEFAULT_FILTERS);
    const [adding, setAdding] = useState(false);
    const [removing, setRemoving] = useState<AdvisorSummary | null>(null);
    // The advisor whose card is open, kept in the URL (?advisor=…): Back from reassigning
    // their students returns to this card. Removing starts there.
    const [params, setParams] = useSearchParams();
    const viewingId = params.get(ADVISOR_PARAM);
    const viewing = advisors?.find((advisor) => advisor.id === viewingId) ?? null;
    function setViewing(advisor: AdvisorSummary | null) {
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                if (advisor) next.set(ADVISOR_PARAM, advisor.id);
                else next.delete(ADVISOR_PARAM);
                return next;
            },
            { replace: true },
        );
    }
    const visible = advisors?.filter((advisor) =>
        `${advisor.fullName} ${advisor.email}`
            .toLowerCase()
            .includes(filters.search.trim().toLowerCase()),
    );

    if (!allowed) return <NoAccess text="Only coordinators can manage advisors." />;

    return (
        <Stack gap={16} className="advisors-list">
            <AppHeader
                title="Advisors"
                subtitle="Add advisors to the advising system or remove them"
            />

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Name or GUC email"
                active={active}
                onClear={clear}
                actions={
                    <Button
                        size="xs"
                        leftSection={<IconUserPlus size={16} />}
                        onClick={() => setAdding(true)}
                    >
                        Add advisor
                    </Button>
                }
            />
            <DataTable<AdvisorSummary>
                rows={visible}
                rowKey={(advisor) => advisor.id}
                error={error}
                onRetry={reload}
                noun="advisor"
                pageSize={10}
                resetKey={filters.search}
                minWidth={680}
                // The row opens the advisor's card: their students, then Remove (Req 12).
                onRowClick={setViewing}
                rowLabel={(advisor) => `Open ${advisor.fullName}'s students`}
                empty={
                    active
                        ? { title: "No advisors match your search" }
                        : {
                              title: "No advisors yet",
                              text: "Add an advisor by GUC email to start assigning students.",
                          }
                }
                columns={[
                    {
                        key: "name",
                        header: "Name",
                        width: "32%",
                        render: (advisor) => <PersonCell name={advisor.fullName} />,
                    },
                    {
                        key: "email",
                        header: "GUC email",
                        align: "left",
                        width: "38%",
                        render: (advisor) => <Text fz={15}>{advisor.email}</Text>,
                    },
                    {
                        key: "students",
                        header: "Assigned students",
                        render: (advisor) => advisor.caseload ?? "—",
                    },
                ]}
            />

            <AddAdvisorModal opened={adding} onClose={() => setAdding(false)} onDone={reload} />
            <AdvisorDetailsModal
                advisor={viewing}
                onClose={() => setViewing(null)}
                onRemove={(advisor) => {
                    setViewing(null);
                    setRemoving(advisor);
                }}
            />
            <RemoveAdvisorModal
                key={removing?.id ?? "none"}
                advisor={removing}
                // Cancel goes back to the advisor's card.
                onClose={() => {
                    setViewing(removing);
                    setRemoving(null);
                }}
                onDone={() => {
                    setRemoving(null);
                    reload();
                }}
            />
        </Stack>
    );
}
