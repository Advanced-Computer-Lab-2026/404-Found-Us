import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
    Alert,
    Button,
    Group,
    MultiSelect,
    NumberInput,
    Paper,
    SimpleGrid,
    Stack,
    Text,
    Textarea,
    TextInput,
    Title,
} from "@mantine/core";
import { IconChevronLeft } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import {
    createInternship,
    getInternship,
    INTERNSHIP_MAJORS,
    updateInternship,
    type InternshipInput,
    type InternshipMajor,
} from "../api/internships.ts";

const SEMESTERS = Array.from({ length: 10 }, (_, i) => String(i + 1));
const empty = (): InternshipInput => ({
    title: "",
    description: "",
    supervisorName: "",
    durationWeeks: 8,
    startDate: "",
    endDate: "",
    capacity: 1,
    signUpDeadline: "",
    eligibleMajors: [],
    eligibleSemesters: [],
});

/** "2027-03-01T00:00:00.000Z" -> "2027-03-01", for a date input. */
const dateOnly = (iso: string) => iso.slice(0, 10);

/** Weeks between two yyyy-mm-dd dates, rounded up; null until both are set. */
function weeksBetween(start: string, end: string) {
    if (!start || !end) return null;
    const days = (new Date(end).getTime() - new Date(start).getTime()) / 86_400_000;
    return days > 0 ? Math.ceil(days / 7) : null;
}

// Req 129 and 131: creating and editing an internship posting, as a page.
export function InternshipPostingFormPage() {
    const { user } = useAuth();
    return user?.role === "Coordinator" ? (
        <PostingForm />
    ) : (
        <NoAccess text="Only coordinators can create or edit internship postings." />
    );
}

function PostingForm() {
    const { id } = useParams<{ id: string }>();
    const editing = Boolean(id);
    const navigate = useNavigate();
    const [draft, setDraft] = useState<InternshipInput>(empty);
    const [signedUp, setSignedUp] = useState(0);
    const [loading, setLoading] = useState(editing);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [formError, setFormError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!id) return;
        let active = true;
        getInternship(id)
            .then((p) => {
                if (!active) return;
                setLoadError(null);
                setSignedUp(p.signedUpCount ?? 0);
                setDraft({
                    title: p.title,
                    description: p.description,
                    supervisorName: p.supervisorName,
                    durationWeeks: p.durationWeeks,
                    startDate: dateOnly(p.startDate),
                    endDate: dateOnly(p.endDate),
                    capacity: p.capacity,
                    signUpDeadline: dateOnly(p.signUpDeadline),
                    eligibleMajors: p.eligibleMajors,
                    eligibleSemesters: p.eligibleSemesters,
                });
            })
            .catch((e) => {
                if (active)
                    setLoadError(e instanceof Error ? e.message : "Unable to load the posting");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [id, attempt]);

    const set = <K extends keyof InternshipInput>(key: K, value: InternshipInput[K]) =>
        setDraft((d) => ({ ...d, [key]: value }));
    const span = weeksBetween(draft.startDate, draft.endDate);
    const backTo = id ? `/internships/${id}` : "/internships";

    async function submit() {
        setSaving(true);
        setFormError(null);
        try {
            if (id) {
                await updateInternship(id, draft);
                showSuccess("Posting updated", draft.title);
                navigate(`/internships/${id}`);
            } else {
                const created = await createInternship(draft);
                showSuccess(
                    "Internship posted",
                    `${created.title} is now visible to ${created.eligibleCount ?? 0} eligible student(s).`,
                );
                navigate(`/internships/${created._id}`);
            }
        } catch (e) {
            setFormError(e instanceof Error ? e.message : "Unable to save the posting");
            window.scrollTo({ top: 0, behavior: "smooth" });
        } finally {
            setSaving(false);
        }
    }

    const title = editing ? "Edit internship posting" : "Create internship posting";
    const back = (
        <Group>
            <Button
                component={Link}
                to={backTo}
                variant="subtle"
                size="xs"
                leftSection={<IconChevronLeft size={16} />}
            >
                {editing ? "Back to posting" : "All postings"}
            </Button>
        </Group>
    );

    if (loading)
        return (
            <Stack gap={24}>
                <AppHeader title={title} />
                <LoadingState />
            </Stack>
        );
    if (loadError)
        return (
            <Stack gap={24}>
                <AppHeader title={title} />
                {back}
                <ErrorState message={loadError} onRetry={() => setAttempt((a) => a + 1)} />
            </Stack>
        );

    return (
        <Stack gap={24}>
            <AppHeader
                title={title}
                subtitle={
                    editing
                        ? "Changes are shown to eligible students straight away"
                        : "The posting is shown to every eligible student as soon as you post it"
                }
            />
            {back}
            {formError && (
                <Alert color="red" title="The posting was not saved">
                    {formError}
                </Alert>
            )}

            <Section title="Posting">
                <TextInput
                    required
                    label="Title"
                    maxLength={160}
                    value={draft.title}
                    onChange={(e) => set("title", e.currentTarget.value)}
                />
                <Textarea
                    required
                    label="Description"
                    autosize
                    minRows={4}
                    maxLength={4000}
                    value={draft.description}
                    onChange={(e) => set("description", e.currentTarget.value)}
                />
                <TextInput
                    required
                    label="Supervisor name"
                    maxLength={120}
                    value={draft.supervisorName}
                    onChange={(e) => set("supervisorName", e.currentTarget.value)}
                />
            </Section>

            <Section title="Dates and seats">
                <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                    <TextInput
                        required
                        type="date"
                        label="Start date"
                        value={draft.startDate}
                        onChange={(e) => set("startDate", e.currentTarget.value)}
                    />
                    <TextInput
                        required
                        type="date"
                        label="End date"
                        min={draft.startDate || undefined}
                        value={draft.endDate}
                        onChange={(e) => set("endDate", e.currentTarget.value)}
                    />
                    <NumberInput
                        required
                        label="Duration (weeks)"
                        description={span ? `The dates span ${span} week(s)` : undefined}
                        min={1}
                        max={52}
                        allowDecimal={false}
                        value={draft.durationWeeks}
                        onChange={(v) => set("durationWeeks", typeof v === "number" ? v : 0)}
                    />
                    <TextInput
                        required
                        type="date"
                        label="Sign-up deadline"
                        description="On or before the start date"
                        max={draft.startDate || undefined}
                        value={draft.signUpDeadline}
                        onChange={(e) => set("signUpDeadline", e.currentTarget.value)}
                    />
                    <NumberInput
                        required
                        label="Capacity"
                        description={
                            signedUp > 0
                                ? `At least ${signedUp}: students have already signed up`
                                : undefined
                        }
                        min={Math.max(1, signedUp)}
                        max={1000}
                        allowDecimal={false}
                        value={draft.capacity}
                        onChange={(v) => set("capacity", typeof v === "number" ? v : 0)}
                    />
                </SimpleGrid>
            </Section>

            <Section
                title="Eligibility"
                text={
                    editing
                        ? "Students who newly match are linked and notified. Students who no longer match lose the posting, unless they already signed up."
                        : "Matched against each student's major and current semester."
                }
            >
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    <MultiSelect
                        required
                        label="Eligible majors"
                        data={INTERNSHIP_MAJORS}
                        value={draft.eligibleMajors}
                        onChange={(v) => set("eligibleMajors", v as InternshipMajor[])}
                    />
                    <MultiSelect
                        required
                        label="Eligible semesters"
                        data={SEMESTERS}
                        value={draft.eligibleSemesters.map(String)}
                        onChange={(v) => set("eligibleSemesters", v.map(Number))}
                    />
                </SimpleGrid>
            </Section>

            <Group justify="flex-end">
                <Button variant="default" component={Link} to={backTo}>
                    Cancel
                </Button>
                <Button loading={saving} onClick={() => void submit()}>
                    {editing ? "Save changes" : "Post internship"}
                </Button>
            </Group>
        </Stack>
    );
}

function Section({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
    return (
        <Paper withBorder p="lg" radius="md">
            <Stack gap="md">
                <div>
                    <Title order={4}>{title}</Title>
                    {text && (
                        <Text fz="sm" c="dimmed">
                            {text}
                        </Text>
                    )}
                </div>
                {children}
            </Stack>
        </Paper>
    );
}
