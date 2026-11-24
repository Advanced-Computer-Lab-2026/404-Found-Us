import { useState } from "react";
import { Button, Stack, Text } from "@mantine/core";
import { IconUserMinus, IconUserPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { AddAdvisorModal } from "../components/AddAdvisorModal.tsx";
import { RemoveAdvisorModal } from "../components/RemoveAdvisorModal.tsx";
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
                        header: "Students",
                        render: (advisor) => advisor.caseload ?? "—",
                    },
                    {
                        key: "remove",
                        header: "Action",
                        nowrap: true,
                        render: (advisor) => (
                            <Button
                                size="xs"
                                variant="light"
                                color="red"
                                leftSection={<IconUserMinus size={16} />}
                                aria-label={`Remove ${advisor.fullName}`}
                                onClick={() => setRemoving(advisor)}
                            >
                                Remove
                            </Button>
                        ),
                    },
                ]}
            />

            <AddAdvisorModal opened={adding} onClose={() => setAdding(false)} onDone={reload} />
            <RemoveAdvisorModal
                key={removing?.id ?? "none"}
                advisor={removing}
                onClose={() => setRemoving(null)}
                onDone={() => {
                    setRemoving(null);
                    reload();
                }}
            />
        </Stack>
    );
}
