import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Group,
    List,
    Modal,
    Paper,
    SegmentedControl,
    Stack,
    Text,
    TextInput,
    Title,
    UnstyledButton,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconBriefcase, IconChevronLeft, IconSearch } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { PostingFacts, SeatsMeter } from "../components/InternshipParts.tsx";
import { closingSoon, deadlineText, signUpOpen } from "../utils/internships.ts";
import { DetailSection } from "../components/ui/RecordDetails.tsx";
import { EmptyState, ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { formatDate, formatDateTime, formatRelative } from "../utils/format.ts";
import {
    getInternshipView,
    getMyInternships,
    getMyInternshipSignUps,
    signUpForInternship,
    withdrawFromInternship,
    type InternshipView,
    type StudentInternship,
} from "../api/internships.ts";

// Req 132-135: a student's internal internships as a list beside the chosen
// posting. The list has the postings still open to them (Req 132) and the
// ones they signed up for (Req 135); the posting on the right shows its
// details, their eligibility (Req 133), and signing up or withdrawing
// (Req 134-135). On a phone the list and the posting take turns.
export function MyInternshipsPage() {
    const { user } = useAuth();
    return user?.role === "Normal Student" || user?.role === "Advising Student" ? (
        <StudentInternshipsView />
    ) : (
        <NoAccess text="Only students have internal internships here." />
    );
}

type Tab = "open" | "signed";

function StudentInternshipsView() {
    const { id } = useParams<{ id: string }>();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const narrow = useMediaQuery("(max-width: 62em)");
    const tab: Tab = params.get("show") === "signed" ? "signed" : "open";
    const [open, setOpen] = useState<StudentInternship[] | null>(null);
    const [signed, setSigned] = useState<StudentInternship[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [reload, setReload] = useState(0);
    const [search, setSearch] = useState("");

    useEffect(() => {
        let active = true;
        Promise.all([getMyInternships(), getMyInternshipSignUps()])
            .then(([o, s]) => {
                if (!active) return;
                setError(null);
                setOpen(o);
                setSigned(s);
            })
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "Unable to load internships");
            });
        return () => {
            active = false;
        };
    }, [reload]);

    const items = tab === "open" ? open : signed;
    const shown = useMemo(() => {
        const q = search.trim().toLowerCase();
        return (items ?? []).filter(
            ({ posting }) =>
                !q ||
                posting.title.toLowerCase().includes(q) ||
                posting.supervisorName.toLowerCase().includes(q),
        );
    }, [items, search]);

    // A notification links to ?posting=<id>; open that posting.
    const linked = params.get("posting");
    if (linked) return <Navigate to={`/my-internships/${linked}`} replace />;

    const suffix = tab === "signed" ? "?show=signed" : "";
    // On a wide screen the first posting is open until another is chosen.
    const selectedId = id ?? (narrow ? undefined : shown[0]?.posting._id);
    const refresh = () => setReload((r) => r + 1);

    const list = (
        <Paper withBorder p="md" radius="lg">
            <Stack gap="sm">
                <TextInput
                    placeholder="Search by title or supervisor"
                    leftSection={<IconSearch size={16} />}
                    value={search}
                    onChange={(e) => setSearch(e.currentTarget.value)}
                    aria-label="Search internships"
                />
                <SegmentedControl
                    fullWidth
                    value={tab}
                    onChange={(v) =>
                        navigate(v === "signed" ? "/my-internships?show=signed" : "/my-internships")
                    }
                    data={[
                        { value: "open", label: `Open${open ? ` (${open.length})` : ""}` },
                        {
                            value: "signed",
                            label: `Signed up${signed ? ` (${signed.length})` : ""}`,
                        },
                    ]}
                />
                {error ? (
                    <ErrorState message={error} onRetry={refresh} />
                ) : !items ? (
                    <LoadingState />
                ) : shown.length === 0 ? (
                    <EmptyState
                        title={
                            search
                                ? "No internship matches"
                                : tab === "open"
                                  ? "No internships open to you"
                                  : "No sign-ups yet"
                        }
                        text={
                            search
                                ? "Try another title or supervisor."
                                : tab === "open"
                                  ? "When a coordinator posts an internal internship for your major and semester, it appears here until its sign-up deadline."
                                  : "Internships you sign up for appear here."
                        }
                    />
                ) : (
                    <Stack gap={8} role="list">
                        {shown.map((item) => (
                            <ListItem
                                key={item.posting._id}
                                item={item}
                                selected={item.posting._id === selectedId}
                                to={`/my-internships/${item.posting._id}${suffix}`}
                            />
                        ))}
                    </Stack>
                )}
            </Stack>
        </Paper>
    );

    const pane = selectedId ? (
        <InternshipPane
            id={selectedId}
            onChanged={refresh}
            signedUpAt={signed?.find((s) => s.posting._id === selectedId)?.signedUpAt}
        />
    ) : (
        <Paper withBorder p="xl" radius="lg">
            <EmptyState
                icon={<IconBriefcase size={28} />}
                title="Choose an internship"
                text="Its details, your eligibility and the sign-up button appear here."
            />
        </Paper>
    );

    return (
        <Stack gap={24}>
            <AppHeader
                title="Internal internships"
                subtitle="Internships for your major and semester, and the ones you signed up for"
            />
            {narrow ? (
                id ? (
                    <Stack gap="sm">
                        <Group>
                            <Button
                                component={Link}
                                to={`/my-internships${suffix}`}
                                variant="subtle"
                                size="xs"
                                leftSection={<IconChevronLeft size={16} />}
                            >
                                All internships
                            </Button>
                        </Group>
                        {pane}
                    </Stack>
                ) : (
                    list
                )
            ) : (
                <div
                    style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(280px, 2fr) minmax(0, 3fr)",
                        gap: 16,
                        alignItems: "start",
                    }}
                >
                    {list}
                    {pane}
                </div>
            )}
        </Stack>
    );
}

function ListItem({
    item,
    selected,
    to,
}: {
    item: StudentInternship;
    selected: boolean;
    to: string;
}) {
    const { posting, status } = item;
    const left = posting.remainingSeats ?? posting.capacity;
    const days = deadlineText(posting.signUpDeadline);
    const soon = closingSoon(posting.signUpDeadline);
    return (
        <UnstyledButton
            component={Link}
            to={to}
            role="listitem"
            aria-current={selected ? "true" : undefined}
            style={{
                display: "block",
                padding: "10px 12px",
                borderRadius: "var(--mantine-radius-md)",
                border: `1px solid ${selected ? "var(--mantine-primary-color-filled)" : "var(--mantine-color-gray-3)"}`,
                background: selected ? "var(--mantine-primary-color-light)" : undefined,
            }}
        >
            <Group justify="space-between" wrap="nowrap" gap="xs">
                <Text fw={600} fz="sm" lineClamp={1}>
                    {posting.title}
                </Text>
                {status === "Signed Up" && (
                    <Badge size="sm" color="blue">
                        Signed up
                    </Badge>
                )}
            </Group>
            <Text fz="xs" c="dimmed" lineClamp={1}>
                {posting.supervisorName} · {posting.durationWeeks} week
                {posting.durationWeeks === 1 ? "" : "s"}
            </Text>
            <Group justify="space-between" mt={4} gap="xs">
                <Text fz="xs" fw={500} c={left === 0 ? "red.7" : "green.8"}>
                    {left === 0 ? "Full" : `${left} seat${left === 1 ? "" : "s"} left`}
                </Text>
                <Text fz="xs" c={soon ? "orange.8" : "dimmed"}>
                    {signUpOpen(posting.signUpDeadline)
                        ? days
                        : `Closed ${formatDate(posting.signUpDeadline)}`}
                </Text>
            </Group>
        </UnstyledButton>
    );
}

/** The chosen posting: details, eligibility, and signing up or withdrawing. */
function InternshipPane({
    id,
    onChanged,
    signedUpAt,
}: {
    id: string;
    onChanged: () => void;
    /** When the student signed up, if they did. */
    signedUpAt?: string;
}) {
    const [view, setView] = useState<InternshipView | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [saving, setSaving] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [confirmWithdraw, setConfirmWithdraw] = useState(false);

    useEffect(() => {
        let active = true;
        getInternshipView(id)
            .then((v) => {
                if (!active) return;
                setError(null);
                setView(v);
            })
            .catch((e) => {
                if (active)
                    setError(e instanceof Error ? e.message : "Unable to load the internship");
            });
        return () => {
            active = false;
        };
    }, [id, attempt]);

    // The server checks every rule again (the last seat, the deadline), and
    // its message is shown here.
    async function act(kind: "signup" | "withdraw") {
        setSaving(true);
        setActionError(null);
        try {
            const result =
                kind === "signup"
                    ? await signUpForInternship(id)
                    : await withdrawFromInternship(id);
            showSuccess(kind === "signup" ? "Signed up" : "Withdrawn", result.message);
            setConfirmWithdraw(false);
            onChanged();
        } catch (e) {
            setActionError(
                e instanceof Error
                    ? e.message
                    : kind === "signup"
                      ? "Unable to sign up"
                      : "Unable to withdraw",
            );
        } finally {
            setSaving(false);
            setAttempt((a) => a + 1);
        }
    }

    if (error)
        return (
            <Paper withBorder p="lg" radius="lg">
                <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />
            </Paper>
        );
    if (!view || view.posting._id !== id)
        return (
            <Paper withBorder p="lg" radius="lg">
                <LoadingState />
            </Paper>
        );

    const { posting, eligible, reasons, status } = view;
    const signedUp = status === "Signed Up";
    const open = signUpOpen(posting.signUpDeadline);
    const full = (posting.remainingSeats ?? posting.capacity) === 0;
    const blocked = !eligible
        ? "You aren't eligible for this internship."
        : !open
          ? "The sign-up deadline has passed."
          : full
            ? "No seats are left."
            : null;

    return (
        <Paper withBorder p="lg" radius="lg" component="article" aria-label={posting.title}>
            <Stack gap="md">
                <Group justify="space-between" align="flex-start" gap="xs">
                    <div style={{ minWidth: 0, flex: "1 1 240px" }}>
                        <Title order={3} fz={20}>
                            {posting.title}
                        </Title>
                        <Text fz="sm" c="dimmed">
                            Supervised by {posting.supervisorName} · posted{" "}
                            {formatRelative(posting.createdAt)}
                        </Text>
                    </div>
                    {signedUp ? (
                        <Badge color="blue">Signed up</Badge>
                    ) : (
                        <Badge color={eligible ? "green" : "red"}>
                            {eligible ? "Eligible" : "Not eligible"}
                        </Badge>
                    )}
                </Group>

                {/* Req 133: whether I'm eligible, and why not */}
                {!eligible && (
                    <Alert color="red" title="You aren't eligible for this internship">
                        <List size="sm" spacing={2}>
                            {reasons.map((reason) => (
                                <List.Item key={reason}>{reason}</List.Item>
                            ))}
                        </List>
                    </Alert>
                )}
                {actionError && !confirmWithdraw && (
                    <Alert
                        color="red"
                        title={signedUp ? "You weren't withdrawn" : "You weren't signed up"}
                    >
                        {actionError}
                    </Alert>
                )}

                <Text fz="sm" style={{ whiteSpace: "pre-line", lineHeight: 1.6 }}>
                    {posting.description}
                </Text>

                <DetailSection title="Details">
                    <PostingFacts posting={posting} />
                </DetailSection>

                <DetailSection title="Seats and deadline">
                    <Group justify="space-between" align="flex-end" gap="md">
                        <SeatsMeter posting={posting} forStudent />
                        <Text fz="sm" c={open ? "dimmed" : "red.7"}>
                            {open
                                ? `${deadlineText(posting.signUpDeadline)} to sign up`
                                : "Sign-up closed"}
                        </Text>
                    </Group>
                </DetailSection>

                {/* Req 134 and 135: sign up, or withdraw when signed up */}
                <Group
                    justify="space-between"
                    gap="xs"
                    pt="md"
                    style={{ borderTop: "1px solid var(--mantine-color-gray-3)" }}
                >
                    {signedUp ? (
                        <>
                            <Text fz="sm" c="dimmed">
                                {open
                                    ? "You can withdraw until the sign-up deadline."
                                    : "The deadline has passed, so you can no longer withdraw."}
                            </Text>
                            <Button
                                color="red"
                                variant="light"
                                disabled={!open}
                                onClick={() => {
                                    setActionError(null);
                                    setConfirmWithdraw(true);
                                }}
                            >
                                Withdraw
                            </Button>
                        </>
                    ) : (
                        <>
                            <Text fz="sm" c="dimmed">
                                {blocked ?? "Your seat is held as soon as you sign up."}
                            </Text>
                            <Button
                                loading={saving}
                                disabled={blocked !== null}
                                onClick={() => void act("signup")}
                            >
                                Sign up
                            </Button>
                        </>
                    )}
                </Group>
                {signedUp && signedUpAt && (
                    <Text fz="xs" c="dimmed">
                        Signed up {formatDateTime(signedUpAt)}
                    </Text>
                )}
            </Stack>

            <Modal
                opened={confirmWithdraw}
                onClose={() => {
                    if (!saving) setConfirmWithdraw(false);
                }}
                title="Withdraw from this internship?"
                centered
            >
                <Stack>
                    {actionError && <Alert color="red">{actionError}</Alert>}
                    <Text fz="sm">
                        Your seat in "{posting.title}" will be freed for other students. You can
                        sign up again only while seats remain and before the deadline.
                    </Text>
                    <Group justify="flex-end">
                        <Button
                            variant="default"
                            disabled={saving}
                            onClick={() => setConfirmWithdraw(false)}
                        >
                            Cancel
                        </Button>
                        <Button color="red" loading={saving} onClick={() => void act("withdraw")}>
                            Withdraw
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Paper>
    );
}
