import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Group,
    Loader,
    Modal,
    NumberInput,
    Paper,
    Select,
    Stack,
    Switch,
    Table,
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

const empty = (): TopicInput => ({
    courseId: "",
    termId: "",
    title: "",
    description: "",
    supervisorId: "",
    capacity: 1,
    isActive: true,
});
export function BachelorTopicsPage() {
    const { user } = useAuth();
    return user?.role === "Coordinator" ? (
        <CoordinatorTopicsPage />
    ) : (
        <Alert color="red" title="Access restricted">
            Only coordinators can manage bachelor topics.
        </Alert>
    );
}

function CoordinatorTopicsPage() {
    const { user } = useAuth();
    const [params] = useSearchParams();
    const [options, setOptions] = useState<TopicOptions | null>(null),
        [topics, setTopics] = useState<BachelorTopic[]>([]);
    const [error, setError] = useState<string | null>(null),
        [loading, setLoading] = useState(true),
        [attempt, setAttempt] = useState(0);
    const [filter, setFilter] = useState<string | null>(params.get("courseId")),
        [termFilter, setTermFilter] = useState<string | null>(null);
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
        (t) => (!filter || t.course?._id === filter) && (!termFilter || t.term?._id === termFilter),
    );
    return (
        <Stack gap="lg">
            <AppHeader
                title="Bachelor topics"
                subtitle="Manage project topics, supervisors and student places"
            />
            {error && (
                <Alert color="red">
                    {error}
                    <Button variant="subtle" onClick={() => setAttempt((a) => a + 1)}>
                        Retry
                    </Button>
                </Alert>
            )}
            <Paper withBorder radius="lg" p="lg">
                <Stack>
                    <Group justify="space-between">
                        <Group>
                            <Select
                                label="Project course"
                                placeholder="All project courses"
                                clearable
                                searchable
                                value={filter}
                                onChange={setFilter}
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
                                value={termFilter}
                                onChange={setTermFilter}
                                data={
                                    options?.terms.map((t) => ({ value: t._id, label: t.name })) ??
                                    []
                                }
                            />
                        </Group>
                        {manager && <Button onClick={() => open()}>Create topic</Button>}
                    </Group>
                    <Text size="sm" c="dimmed">
                        Create the Bachelor Project course in the course catalogue, then add its
                        topics here. Topic capacity limits students supervised on that topic;
                        class-seat capacity remains separate.
                    </Text>
                    {loading ? (
                        <Loader />
                    ) : visible.length === 0 ? (
                        <Text c="dimmed">No topics match these filters.</Text>
                    ) : (
                        <Table.ScrollContainer minWidth={850}>
                            <Table>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Topic</Table.Th>
                                        <Table.Th>Project / term</Table.Th>
                                        <Table.Th>Supervisor</Table.Th>
                                        <Table.Th>Places</Table.Th>
                                        <Table.Th>Status</Table.Th>
                                        <Table.Th>Actions</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {visible.map((t) => (
                                        <Table.Tr key={t._id}>
                                            <Table.Td>
                                                <Text fw={600}>{t.title}</Text>
                                                <Text size="xs" c="dimmed" lineClamp={2}>
                                                    {t.description}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td>
                                                {t.course?.courseCode ?? "Unavailable course"}
                                                <Text size="xs" c="dimmed">
                                                    {t.term?.name}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td>
                                                {t.supervisor?.fullName ?? "Unavailable supervisor"}
                                            </Table.Td>
                                            <Table.Td>
                                                <Badge
                                                    color={
                                                        t.assignedCount >= t.capacity
                                                            ? "orange"
                                                            : "green"
                                                    }
                                                >
                                                    {t.assignedCount} / {t.capacity}
                                                </Badge>
                                            </Table.Td>
                                            <Table.Td>
                                                {t.isActive ? "Active" : "Archived"}
                                            </Table.Td>
                                            <Table.Td>
                                                <Group gap="xs">
                                                    {manager && (
                                                        <Button
                                                            variant="subtle"
                                                            size="xs"
                                                            onClick={() => open(t)}
                                                        >
                                                            Edit
                                                        </Button>
                                                    )}
                                                    {(manager ||
                                                        t.supervisor?._id === user?.id) && (
                                                        <Button
                                                            variant="light"
                                                            size="xs"
                                                            onClick={() => void students(t)}
                                                        >
                                                            Students
                                                        </Button>
                                                    )}
                                                </Group>
                                            </Table.Td>
                                        </Table.Tr>
                                    ))}
                                </Table.Tbody>
                            </Table>
                        </Table.ScrollContainer>
                    )}
                </Stack>
            </Paper>
            <Paper withBorder radius="lg" p="lg">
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
                        roster?.map((r) => (
                            <Paper withBorder p="sm" key={r._id}>
                                <Text fw={600}>{r.student?.fullName ?? "Unavailable student"}</Text>
                                <Text size="sm">
                                    {r.student?.student.studentId} · {r.student?.email}
                                </Text>
                            </Paper>
                        ))
                    )}
                </Stack>
            </Modal>
        </Stack>
    );
}
