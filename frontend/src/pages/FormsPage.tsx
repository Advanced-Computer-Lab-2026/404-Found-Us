import { useState } from "react";
import { useNavigate } from "react-router";
import { ActionIcon, Button, Group, Skeleton, Stack, Text, Tooltip } from "@mantine/core";
import { IconForms, IconLayoutGrid, IconList, IconPlus } from "@tabler/icons-react";
import { FORM_CREATOR_ROLES } from "@404-found-us/shared";
import { NewFormModal } from "../components/forms/NewFormModal.tsx";
import { FormsBrand } from "../components/forms/FormsBrand.tsx";
import { FormPreviewGrid } from "../components/forms/FormPreviewGrid.tsx";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { EmptyState, ErrorState, NoAccess } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { listForms, type Form } from "../api/forms.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDateTime } from "../utils/format.ts";

export function FormsPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [choosing, setChoosing] = useState(false);
    const [view, setView] = useState<"grid" | "list">("grid");
    const allowed = FORM_CREATOR_ROLES.some((role) => role === user?.role);
    const { data, error, loading, reload } = useLoad(listForms, "", {
        enabled: allowed,
        fallback: "Failed to load forms.",
    });

    if (!allowed) {
        return <NoAccess text="Only administrators, coordinators and advisors can manage forms." />;
    }

    return (
        <Stack gap={16}>
            <AppHeader title="Forms" />
            <Stack
                gap={16}
                className={`forms-library${view === "grid" && data?.forms.length === 1 ? " forms-library--single" : ""}`}
            >
                <Group justify="space-between">
                    <FormsBrand />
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
                            ? `${data.forms.length} ${data.forms.length === 1 ? "form" : "forms"}`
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
                    ) : loading || !data ? (
                        <div
                            className="forms-preview-grid"
                            role="status"
                            aria-label="Loading forms"
                        >
                            {Array.from({ length: 4 }, (_, index) => (
                                <Skeleton key={index} height={420} radius={8} />
                            ))}
                        </div>
                    ) : data.forms.length ? (
                        <FormPreviewGrid forms={data.forms} />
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
                        rows={data?.forms}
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
                        empty={{
                            icon: <IconForms size={24} />,
                            title: "No forms yet",
                            text: "Create a form to start collecting responses.",
                        }}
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
            </Stack>
            <NewFormModal opened={choosing} onClose={() => setChoosing(false)} />
        </Stack>
    );
}
