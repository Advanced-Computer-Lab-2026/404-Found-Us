import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Group,
    Modal,
    NumberInput,
    Paper,
    Select,
    Stack,
    Switch,
    Text,
    Textarea,
    TextInput,
    Title,
} from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { BachelorTopicAssignment } from "../components/BachelorTopicAssignment.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getTopics,
    getTopicOptions,
    saveTopic,
    getTopicStudents,
    type BachelorTopic,
    type TopicInput,
    type TopicOptions,
} from "../api/bachelorTopics.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { showSuccess } from "../utils/feedback.ts";
import { NoAccess, ErrorState } from "../components/ui/PageStates.tsx";
import { IconPlus } from "@tabler/icons-react";
import { Paged } from "../components/ui/Paged.tsx";

const empty = (): TopicInput => ({
    courseId: "",
    termId: "",
    title: "",
    description: "",
    supervisorId: "",
    capacity: 1,
    isActive: true,
});
const DEFAULT_FILTERS = { courseId: "", term: "" };

export function BachelorTopicsPage() {
    const { user } = useAuth();
    return user?.role === "Coordinator" ? (
        <CoordinatorTopicsPage />
    ) : (
        <NoAccess text="Only coordinators can manage bachelor topics." />
    );
}

function CoordinatorTopicsPage() {
    const { user } = useAuth();
    const [options, setOptions] = useState<TopicOptions | null>(null),
        [topics, setTopics] = useState<BachelorTopic[]>([]);
    const [error, setError] = useState<string | null>(null),
        [loading, setLoading] = useState(true),
        [attempt, setAttempt] = useState(0);
    const { filters, appliedKey, setFilters, clear, active } = useFilterParams(DEFAULT_FILTERS);
    const filter = filters.courseId || null;
    const [opened, setOpened] = useState(false),
        [editing, setEditing] = useState<BachelorTopic | null>(null),
        [draft, setDraft] = useState<TopicInput>(empty);
    const [formError, setFormError] = useState<string | null>(null),
        [saving, setSaving] = useState(false);
    const [studentId, setStudentId] = useState(""),
        [lookup, setLookup] = useState("");
    const [roster, setRoster] = useState<Awaited<ReturnType<typeof getTopicStudents>> | null>(null),
        [rosterTitle, setRosterTitle] = useState<string | null>(null);
    const manager = user?.role === "Coordinator";
    useEffect(() => {
        let active = true;
        Promise.all([getTopicOptions(), getTopics()])
            .then(([o, t]) => {
                if (active) {
                    setError(null);
                    setOptions(o);
                    setTopics(t);
                }
            })
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "Unable to load topics");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [attempt]);
    function open(topic?: BachelorTopic) {
        setEditing(topic ?? null);
        setFormError(null);
        setDraft(
            topic
                ? {
                      courseId: topic.course?._id ?? "",
                      termId: topic.term?._id ?? "",
                      supervisorId: topic.supervisor?._id ?? "",
                      title: topic.title,
                      description: topic.description,
                      capacity: topic.capacity,
                      isActive: topic.isActive,
                  }
                : {
                      ...empty(),
                      courseId: filter ?? "",
                      termId: options?.terms.find((t) => t.isActive)?._id ?? "",
                  },
        );
        setOpened(true);
    }
    async function submit() {
        setSaving(true);
        setFormError(null);
        try {
            await saveTopic(draft, editing?._id);
            setOpened(false);
            showSuccess(editing ? "Topic updated" : "Topic created", draft.title);
            setAttempt((a) => a + 1);
        } catch (e) {
            setFormError(e instanceof Error ? e.message : "Unable to save topic");
        } finally {
            setSaving(false);
        }
    }
    async function students(topic: BachelorTopic) {
        setError(null);
        try {
            const rows = await getTopicStudents(topic._id);
            setRoster(rows);
            setRosterTitle(topic.title);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Unable to load topic students");
        }
    }
    const visible = topics.filter(
        (t) =>
            (!filter || t.course?._id === filter) &&
            (!filters.term || t.term?._id === filters.term),
    );
    return (
        <Stack gap={24}>
            <AppHeader
                title="Bachelor topics"
                subtitle="Manage project topics, supervisors and student places"
            />
            {error && <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />}
            <FilterBar
                active={active}
                onClear={clear}
                summary="Topic capacity limits students supervised on that topic; class-seat capacity remains separate."
                actions={
                    manager && (
                        <Button
                            size="xs"
                            leftSection={<IconPlus size={16} />}
                            onClick={() => open()}
                        >
                            Create topic
                        </Button>
                    )
                }
            >
                <Select
                    label="Project course"
                    placeholder="All project courses"
                    clearable
                    searchable
                    value={filter}
                    onChange={(courseId) => setFilters({ courseId })}
                    data={
                        options?.courses.map((c) => ({
                            value: c._id,
                            label: `${c.courseCode} · ${c.courseName}`,
                        })) ?? []
                    }
                />
                <Select
                    label="Academic term"
                    placeholder="All terms"
                    clearable
                    value={filters.term || null}
                    onChange={(term) => setFilters({ term })}
                    data={options?.terms.map((t) => ({ value: t._id, label: t.name })) ?? []}
                />
            </FilterBar>
            <DataTable<BachelorTopic>
                rows={visible}
                loading={loading}
                rowKey={(t) => t._id}
                noun="topic"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={850}
                empty={
                    active
                        ? {
                              title: "No topics match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : {
                              title: "No topics yet",
                              text: "Create the bachelor project in the course catalogue, then add its topics here.",
                          }
                }
                columns={[
                    {
                        key: "topic",
                        header: "Topic",
                        render: (t) => (
                            <>
                                <Text fz="sm" fw={600}>
                                    {t.title}
                                </Text>
                                <Text fz="xs" c="dimmed" lineClamp={2}>
                                    {t.description}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "project",
                        header: "Project · term",
                        render: (t) => (
                            <>
                                <Text fz="sm">{t.course?.courseCode ?? "Unavailable course"}</Text>
                                <Text fz="xs" c="dimmed">
                                    {t.term?.name}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "supervisor",
                        header: "Supervisor",
                        render: (t) => t.supervisor?.fullName ?? "Unavailable supervisor",
                    },
                    {
                        key: "places",
                        header: "Places",
                        render: (t) => (
                            <Badge
                                variant="light"
                                color={t.assignedCount >= t.capacity ? "orange" : "green"}
                            >
                                {t.assignedCount} / {t.capacity}
                            </Badge>
                        ),
                    },
                    {
                        key: "status",
                        header: "Status",
                        render: (t) => <StatusBadge status={t.isActive ? "Active" : "Archived"} />,
                    },
                    {
                        key: "actions",
                        header: "Actions",
                        render: (t) => (
                            <Group gap="xs" wrap="nowrap">
                                {manager && (
                                    <Button variant="subtle" size="xs" onClick={() => open(t)}>
                                        Edit
                                    </Button>
                                )}
                                {(manager || t.supervisor?._id === user?.id) && (
                                    <Button
                                        variant="light"
                                        size="xs"
                                        onClick={() => void students(t)}
                                    >
                                        Students
                                    </Button>
                                )}
                            </Group>
                        ),
                    },
                ]}
            />
            <Paper withBorder p="lg">
                <Stack>
                    <Title order={4}>Student topic assignment</Title>
                    <Text size="sm" c="dimmed">
                        Find a student by university ID. A topic can be assigned after the bachelor
                        project is selected; normal students first complete schedule activation.
                    </Text>
                    <Group align="flex-end">
                        <TextInput
                            label="University student ID"
                            placeholder="58-1234"
                            value={studentId}
                            onChange={(e) => setStudentId(e.currentTarget.value)}
                        />
                        <Button
                            disabled={!studentId.trim()}
                            onClick={() => setLookup(studentId.trim())}
                        >
                            Find student
                        </Button>
                    </Group>
                    {lookup && (
                        <BachelorTopicAssignment
                            key={lookup}
                            studentId={lookup}
                            showEmpty
                            onChanged={() => setAttempt((a) => a + 1)}
                        />
                    )}
                </Stack>
            </Paper>
            <Modal
                opened={opened}
                onClose={() => setOpened(false)}
                title={editing ? "Edit bachelor topic" : "Create bachelor topic"}
                size="lg"
                centered
            >
                <Stack>
                    {formError && <Alert color="red">{formError}</Alert>}
                    <Select
                        required
                        label="Bachelor Project course"
                        disabled={!!editing}
                        value={draft.courseId || null}
                        data={
                            options?.courses.map((c) => ({
                                value: c._id,
                                label: `${c.courseCode} · ${c.courseName}`,
                            })) ?? []
                        }
                        onChange={(v) => setDraft((d) => ({ ...d, courseId: v ?? "" }))}
                    />
                    <Select
                        required
                        label="Academic term"
                        disabled={!!editing}
                        value={draft.termId || null}
                        data={options?.terms.map((t) => ({ value: t._id, label: t.name })) ?? []}
                        onChange={(v) => setDraft((d) => ({ ...d, termId: v ?? "" }))}
                    />
                    <TextInput
                        required
                        label="Topic title"
                        maxLength={160}
                        value={draft.title}
                        onChange={(e) => setDraft({ ...draft, title: e.currentTarget.value })}
                    />
                    <Textarea
                        label="Description"
                        maxLength={2000}
                        value={draft.description}
                        onChange={(e) => setDraft({ ...draft, description: e.currentTarget.value })}
                    />
                    <Select
                        required
                        searchable
                        label="Supervising advisor"
                        description="This does not change the student's academic advisor."
                        value={draft.supervisorId || null}
                        data={
                            options?.supervisors.map((s) => ({
                                value: s._id,
                                label: `${s.fullName} · ${s.email}`,
                            })) ?? []
                        }
                        onChange={(v) => setDraft((d) => ({ ...d, supervisorId: v ?? "" }))}
                    />
                    <NumberInput
                        required
                        label="Student capacity"
                        min={editing?.assignedCount || 1}
                        max={1000}
                        allowDecimal={false}
                        value={draft.capacity}
                        onChange={(v) =>
                            setDraft({ ...draft, capacity: typeof v === "number" ? v : 0 })
                        }
                    />
                    <Switch
                        label="Active — accepts new assignments"
                        checked={draft.isActive}
                        onChange={(e) => setDraft({ ...draft, isActive: e.currentTarget.checked })}
                    />
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setOpened(false)}>
                            Cancel
                        </Button>
                        <Button loading={saving} onClick={() => void submit()}>
                            Save topic
                        </Button>
                    </Group>
                </Stack>
            </Modal>
            <Modal
                opened={rosterTitle !== null}
                onClose={() => setRosterTitle(null)}
                title={rosterTitle ?? "Topic students"}
                size="lg"
            >
                <Stack>
                    {roster?.length === 0 ? (
                        <Text c="dimmed">No students assigned yet.</Text>
                    ) : (
                        <Paged items={roster ?? []} noun="student">
                            {(shown) => (
                                <Stack>
                                    {shown.map((r) => (
                                        <Paper withBorder p="sm" key={r._id}>
                                            <Text fw={600}>
                                                {r.student?.fullName ?? "Unavailable student"}
                                            </Text>
                                            <Text size="sm">
                                                {r.student?.student.studentId} · {r.student?.email}
                                            </Text>
                                        </Paper>
                                    ))}
                                </Stack>
                            )}
                        </Paged>
                    )}
                </Stack>
            </Modal>
        </Stack>
    );
}
