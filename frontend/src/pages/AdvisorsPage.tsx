import { useState } from "react";
import { Button, Stack } from "@mantine/core";
import { IconUserMinus, IconUserPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ManageAdvisorModal } from "../components/ManageAdvisorModal.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { getAdvisorsInSystem, type AdvisorSummary } from "../api/advisorManagement.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";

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
    const [modal, setModal] = useState<"add" | "remove" | null>(null);
    const visible = advisors?.filter((advisor) =>
        `${advisor.fullName} ${advisor.email}`
            .toLowerCase()
            .includes(filters.search.trim().toLowerCase()),
    );

    if (!allowed) return <NoAccess text="Only coordinators can manage advisors." />;

    return (
        <Stack gap={24}>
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
                    <>
                        <Button
                            size="xs"
                            variant="default"
                            disabled={!advisors?.length}
                            leftSection={<IconUserMinus size={16} />}
                            onClick={() => setModal("remove")}
                        >
                            Remove advisor
                        </Button>
                        <Button
                            size="xs"
                            leftSection={<IconUserPlus size={16} />}
                            onClick={() => setModal("add")}
                        >
                            Add advisor
                        </Button>
                    </>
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
                minWidth={420}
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
                        render: (advisor) => <PersonCell name={advisor.fullName} />,
                    },
                    {
                        key: "email",
                        header: "GUC email",
                        align: "left",
                        render: (advisor) => advisor.email,
                    },
                ]}
            />

            <ManageAdvisorModal
                mode="add"
                opened={modal === "add"}
                onClose={() => setModal(null)}
                onDone={reload}
            />
            <ManageAdvisorModal
                mode="remove"
                opened={modal === "remove"}
                onClose={() => setModal(null)}
                onDone={reload}
            />
        </Stack>
    );
}
