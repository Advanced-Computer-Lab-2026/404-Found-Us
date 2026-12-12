import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
    ActionIcon,
    Button,
    Group,
    SegmentedControl,
    Skeleton,
    Stack,
    Text,
    TextInput,
    Tooltip,
} from "@mantine/core";
import {
    IconForms,
    IconLayoutGrid,
    IconList,
    IconPlus,
    IconSearch,
    IconX,
} from "@tabler/icons-react";
import { FORM_CREATOR_ROLES } from "@404-found-us/shared";
import { NewFormModal } from "../components/forms/NewFormModal.tsx";
import { FormPreviewGrid } from "../components/forms/FormPreviewGrid.tsx";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { EmptyState, ErrorState, NoAccess } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { listForms, type Form, type FormStatus } from "../api/forms.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDateTime } from "../utils/format.ts";

type StatusFilter = "All" | FormStatus;

export function FormsPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [choosing, setChoosing] = useState(false);
    const [view, setView] = useState<"grid" | "list">("grid");
    const [query, setQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
    const allowed = FORM_CREATOR_ROLES.some((role) => role === user?.role);
    const { data, error, loading, reload } = useLoad(listForms, "", {
        enabled: allowed,
        fallback: "Failed to load forms.",
    });

    const filteredForms = useMemo(() => {
        if (!data) return undefined;
        const normalized = query.trim().toLowerCase();
        return data.forms.filter((form) => {
            if (statusFilter !== "All" && form.status !== statusFilter) return false;
            if (!normalized) return true;
            return (
                form.title.toLowerCase().includes(normalized) ||
                form.description.toLowerCase().includes(normalized)
            );
        });
    }, [data, query, statusFilter]);

    if (!allowed) {
        return <NoAccess text="Only administrators, coordinators and advisors can manage forms." />;
    }

    const totalCount = data?.forms.length ?? 0;
    const shownCount = filteredForms?.length ?? 0;
    const isFiltered = query.trim().length > 0 || statusFilter !== "All";

    return (
        <Stack gap={16}>
            <AppHeader title="Forms" />
            <Group justify="space-between" wrap="wrap" gap={12}>
                <Group gap={10} wrap="wrap" className="forms-filter-controls">
                    <TextInput
                        size="xs"
                        placeholder="Search forms…"
                        aria-label="Search forms"
                        leftSection={<IconSearch size={14} />}
                        rightSection={
                            query ? (
                                <ActionIcon
                                    size="xs"
                                    variant="subtle"
                                    color="gray"
                                    aria-label="Clear search"
                                    onClick={() => setQuery("")}
                                >
                                    <IconX size={12} />
                                </ActionIcon>
                            ) : null
                        }
                        value={query}
                        onChange={(event) => setQuery(event.currentTarget.value)}
                        w={220}
                    />
                    <SegmentedControl
                        size="xs"
                        value={statusFilter}
                        onChange={(value) => setStatusFilter(value as StatusFilter)}
                        data={["All", "Draft", "Published", "Closed"]}
                    />
                </Group>
                <Button
                    size="xs"
                    leftSection={<IconPlus size={16} />}
                    onClick={() => setChoosing(true)}
                >
                    New form
                </Button>
            </Group>
            <Group justify="space-between">
                <Text size="sm" c="dimmed">
                    {data
                        ? isFiltered
                            ? `Showing ${shownCount} of ${totalCount} ${totalCount === 1 ? "form" : "forms"}`
                            : `${totalCount} ${totalCount === 1 ? "form" : "forms"}`
                        : "Your forms"}
                </Text>
                <Group gap={4} role="group" aria-label="Form view">
                    <Tooltip label="Grid view">
                        <ActionIcon
                            variant={view === "grid" ? "light" : "subtle"}
                            size={36}
                            aria-label="Grid view"
                            aria-pressed={view === "grid"}
                            onClick={() => setView("grid")}
                        >
                            <IconLayoutGrid size={18} />
                        </ActionIcon>
                    </Tooltip>
                    <Tooltip label="List view">
                        <ActionIcon
                            variant={view === "list" ? "light" : "subtle"}
                            size={36}
                            aria-label="List view"
                            aria-pressed={view === "list"}
                            onClick={() => setView("list")}
                        >
                            <IconList size={18} />
                        </ActionIcon>
                    </Tooltip>
                </Group>
            </Group>
            {view === "grid" ? (
                error ? (
                    <ErrorState message={error} onRetry={reload} />
                ) : loading || !filteredForms ? (
                    <div className="forms-preview-grid" role="status" aria-label="Loading forms">
                        {Array.from({ length: 4 }, (_, index) => (
                            <Skeleton key={index} height={340} radius={8} />
                        ))}
                    </div>
                ) : filteredForms.length ? (
                    <FormPreviewGrid forms={filteredForms} />
                ) : isFiltered ? (
                    <EmptyState
                        icon={<IconSearch size={24} />}
                        title="No matching forms"
                        text="Try a different search term or status filter."
                        action={
                            <Button
                                variant="default"
                                onClick={() => {
                                    setQuery("");
                                    setStatusFilter("All");
                                }}
                            >
                                Clear filters
                            </Button>
                        }
                    />
                ) : (
                    <EmptyState
                        icon={<IconForms size={24} />}
                        title="No forms yet"
                        text="Create a form to start collecting responses."
                        action={
                            <Button
                                onClick={() => setChoosing(true)}
                                leftSection={<IconPlus size={16} />}
                            >
                                New form
                            </Button>
                        }
                    />
                )
            ) : (
                <DataTable<Form>
                    rows={filteredForms}
                    rowKey={(form) => form.id}
                    loading={loading}
                    error={error}
                    onRetry={reload}
                    noun="form"
                    pageSize={10}
                    minWidth={640}
                    // A draft opens in the editor; anything published opens on its results.
                    onRowClick={(form) =>
                        navigate(
                            `/forms/${form.id}/${form.status === "Draft" ? "edit" : "results"}`,
                        )
                    }
                    rowLabel={(form) => `Open ${form.title}`}
                    empty={
                        isFiltered
                            ? {
                                  icon: <IconSearch size={24} />,
                                  title: "No matching forms",
                                  text: "Try a different search term or status filter.",
                              }
                            : {
                                  icon: <IconForms size={24} />,
                                  title: "No forms yet",
                                  text: "Create a form to start collecting responses.",
                              }
                    }
                    columns={[
                        {
                            key: "title",
                            header: "Title",
                            width: "40%",
                            render: (form) => <Text fz={15}>{form.title}</Text>,
                        },
                        {
                            key: "status",
                            header: "Status",
                            render: (form) => <StatusBadge status={form.status} />,
                        },
                        {
                            key: "questions",
                            header: "Questions",
                            render: (form) => form.questions.length,
                        },
                        {
                            key: "updated",
                            header: "Last saved",
                            render: (form) => formatDateTime(form.updatedAt),
                        },
                    ]}
                />
            )}
            <NewFormModal opened={choosing} onClose={() => setChoosing(false)} />
        </Stack>
    );
}
