import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Anchor, Button, Group, Modal, Stack, Tabs, Text } from "@mantine/core";
import { IconDownload } from "@tabler/icons-react";
import { FORM_CREATOR_ROLES } from "@404-found-us/shared";
import { AppHeader } from "../components/AppHeader.tsx";
import { QuestionSummary } from "../components/forms/QuestionSummary.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { EmptyState, ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import {
    exportUrl,
    fileUrl,
    getResults,
    type FormResultResponse,
    type FormResults,
} from "../api/forms.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDateTime } from "../utils/format.ts";

export function FormResultsPage() {
    const { id = "" } = useParams();
    const { user } = useAuth();
    const navigate = useNavigate();
    const allowed = FORM_CREATOR_ROLES.some((role) => role === user?.role);
    const { data, error, loading, reload } = useLoad(() => getResults(id), id, {
        enabled: allowed,
        fallback: "Failed to load the results.",
    });

    if (!allowed) {
        return <NoAccess text="Only administrators, coordinators and advisors can manage forms." />;
    }

    return (
        <Stack gap={16}>
            <AppHeader title="Results" />
            <Stack gap={16} w="100%" maw={960} mx="auto">
                {error && <ErrorState message={error} onRetry={reload} />}
                {loading && !data && <LoadingState />}
                {data && (
                    <>
                        <Group justify="space-between">
                            <div>
                                <Group gap={8}>
                                    <Text fw={700} fz="lg">
                                        {data.form.title}
                                    </Text>
                                    <StatusBadge status={data.form.status} />
                                </Group>
                                <Text size="sm" c="dimmed">
                                    {data.responses.length} responses · audience of{" "}
                                    {data.audienceCount}
                                </Text>
                            </div>
                            <Group gap={8}>
                                <Button variant="subtle" onClick={reload} loading={loading}>
                                    Refresh
                                </Button>
                                <Button
                                    variant="default"
                                    onClick={() => navigate(`/forms/${id}/edit`)}
                                >
                                    {data.form.status === "Closed" ? "View form" : "Edit form"}
                                </Button>
                                <Button
                                    component="a"
                                    href={exportUrl(id)}
                                    leftSection={<IconDownload size={16} />}
                                >
                                    Export CSV
                                </Button>
                            </Group>
                        </Group>
                        <Results results={data} />
                    </>
                )}
            </Stack>
        </Stack>
    );
}

function Results({ results }: { results: FormResults }) {
    const [opened, setOpened] = useState<FormResultResponse | null>(null);
    const { form, responses, waiting } = results;

    return (
        <>
            <Tabs defaultValue="summary" keepMounted={false}>
                <Tabs.List mb={16}>
                    <Tabs.Tab value="summary">Summary</Tabs.Tab>
                    <Tabs.Tab value="responses">Responses ({responses.length})</Tabs.Tab>
                    <Tabs.Tab value="waiting">Not answered ({waiting.length})</Tabs.Tab>
                </Tabs.List>

                <Tabs.Panel value="summary">
                    {responses.length === 0 ? (
                        <EmptyState framed title="No responses yet" />
                    ) : (
                        <Stack gap={16}>
                            {form.questions.map((question) => (
                                <QuestionSummary
                                    key={question.id}
                                    question={question}
                                    responses={responses}
                                />
                            ))}
                        </Stack>
                    )}
                </Tabs.Panel>

                <Tabs.Panel value="responses">
                    <DataTable<FormResultResponse>
                        rows={responses}
                        rowKey={(response) => response.id}
                        noun="response"
                        pageSize={10}
                        minWidth={560}
                        onRowClick={setOpened}
                        rowLabel={(response) => `Open ${response.respondent.fullName}'s response`}
                        empty={{ title: "No responses yet" }}
                        columns={[
                            {
                                key: "name",
                                header: "Name",
                                render: (response) => response.respondent.fullName,
                            },
                            {
                                key: "studentId",
                                header: "Student ID",
                                render: (response) => response.respondent.studentId ?? "—",
                            },
                            {
                                key: "submitted",
                                header: "Submitted",
                                render: (response) => formatDateTime(response.submittedAt),
                            },
                        ]}
                    />
                </Tabs.Panel>

                <Tabs.Panel value="waiting">
                    <DataTable<FormResults["waiting"][number]>
                        rows={waiting}
                        rowKey={(person) => person.id}
                        noun="person"
                        pageSize={10}
                        minWidth={560}
                        empty={{ title: "Everyone has answered" }}
                        columns={[
                            { key: "name", header: "Name", render: (person) => person.fullName },
                            {
                                key: "studentId",
                                header: "Student ID",
                                render: (person) => person.studentId ?? "—",
                            },
                            { key: "email", header: "Email", render: (person) => person.email },
                        ]}
                    />
                </Tabs.Panel>
            </Tabs>

            <Modal
                opened={opened !== null}
                onClose={() => setOpened(null)}
                title={opened?.respondent.fullName}
                size={640}
                centered
            >
                {opened && <ResponseDetails results={results} response={opened} />}
            </Modal>
        </>
    );
}

function ResponseDetails({
    results,
    response,
}: {
    results: FormResults;
    response: FormResultResponse;
}) {
    const { respondent } = response;
    return (
        <Stack gap={14}>
            <Text size="xs" c="dimmed">
                {[respondent.studentId, respondent.email, respondent.major]
                    .filter(Boolean)
                    .join(" · ")}
                <br />
                Submitted {formatDateTime(response.submittedAt)}
                {response.updatedAt !== response.submittedAt &&
                    `, edited ${formatDateTime(response.updatedAt)}`}
            </Text>
            {results.form.questions.map((question) => {
                const value = response.answers[question.id];
                const text = Array.isArray(value) ? value.join(", ") : String(value ?? "");
                return (
                    <div key={question.id}>
                        <Text size="xs" c="dimmed">
                            {question.label}
                        </Text>
                        {question.type === "team" ? (
                            response.team.map((member) => (
                                <Group key={member.studentId} justify="space-between" mt={4}>
                                    <Text size="sm">
                                        {member.fullName} ({member.studentId})
                                    </Text>
                                    <StatusBadge status={member.status} />
                                </Group>
                            ))
                        ) : question.type === "file" && text ? (
                            <Anchor size="sm" href={fileUrl(results.form.publicId, text)}>
                                {results.files[text] ?? "Uploaded file"}
                            </Anchor>
                        ) : (
                            <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                                {text || "—"}
                            </Text>
                        )}
                    </div>
                );
            })}
        </Stack>
    );
}
