import { useState } from "react";
import { useNavigate } from "react-router";
import { Button, Group, Stack, Text } from "@mantine/core";
import { IconForms, IconPlus } from "@tabler/icons-react";
import { FORM_CREATOR_ROLES } from "@404-found-us/shared";
import { NewFormModal } from "../components/forms/NewFormModal.tsx";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { listForms, type Form } from "../api/forms.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDateTime } from "../utils/format.ts";

export function FormsPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [choosing, setChoosing] = useState(false);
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
            <Group justify="flex-end">
                <Button
                    size="xs"
                    leftSection={<IconPlus size={16} />}
                    onClick={() => setChoosing(true)}
                >
                    New form
                </Button>
            </Group>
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
                    navigate(`/forms/${form.id}/${form.status === "Draft" ? "edit" : "results"}`)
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
            <NewFormModal opened={choosing} onClose={() => setChoosing(false)} />
        </Stack>
    );
}
