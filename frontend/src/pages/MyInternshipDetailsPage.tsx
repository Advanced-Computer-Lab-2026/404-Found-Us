import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Alert, Badge, Button, Group, List, Stack } from "@mantine/core";
import { IconChevronLeft, IconCircleCheck, IconCircleX } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { InternshipPost } from "../components/StudentInternships.tsx";
import { ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { getInternshipView, type InternshipView } from "../api/internships.ts";
// Req 134: signing up from this page.
import { Text } from "@mantine/core";
import { signUpForInternship } from "../api/internships.ts";
import { showSuccess } from "../utils/feedback.ts";
import { daysUntil } from "../utils/format.ts";

// Req 133: a student selects an internship and sees its full details, whether
// they are eligible, and if not, the reason (wrong major or semester).
export function MyInternshipDetailsPage() {
    const { user } = useAuth();
    return user?.role === "Normal Student" || user?.role === "Advising Student" ? (
        <InternshipDetails />
    ) : (
        <NoAccess text="Only students can view internship details here." />
    );
}

function InternshipDetails() {
    const { id = "" } = useParams<{ id: string }>();
    const [view, setView] = useState<InternshipView | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    // Req 134: signing up. The server checks every rule again, including the
    // last seat and overlapping internships, and its message is shown here.
    const [signingUp, setSigningUp] = useState(false);
    const [signUpError, setSignUpError] = useState<string | null>(null);
    async function signUp() {
        setSigningUp(true);
        setSignUpError(null);
        try {
            const result = await signUpForInternship(id);
            showSuccess("Signed up", result.message);
            setAttempt((a) => a + 1);
        } catch (e) {
            setSignUpError(e instanceof Error ? e.message : "Unable to sign up");
            setAttempt((a) => a + 1);
        } finally {
            setSigningUp(false);
        }
    }

    useEffect(() => {
        let active = true;
        getInternshipView(id)
            .then((v) => {
                if (!active) return;
                setError(null);
                setView(v);
            })
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "Unable to load the internship");
            });
        return () => {
            active = false;
        };
    }, [id, attempt]);

    const back = (
        <Group>
            <Button
                component={Link}
                to="/my-internships"
                variant="subtle"
                size="xs"
                leftSection={<IconChevronLeft size={16} />}
            >
                All internships
            </Button>
        </Group>
    );

    if (error)
        return (
            <Stack gap={24}>
                <AppHeader title="Internship" />
                {back}
                <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />
            </Stack>
        );
    if (!view)
        return (
            <Stack gap={24}>
                <AppHeader title="Internship" />
                <LoadingState />
            </Stack>
        );

    const { posting, eligible, reasons, status } = view;
    // Req 134: why the Sign up button is disabled, or null when it is allowed.
    // The deadline day itself still counts as open, as in Req 132.
    const deadlineDays = daysUntil(posting.signUpDeadline);
    const closed = deadlineDays !== null && deadlineDays < 0;
    const full = (posting.remainingSeats ?? posting.capacity) === 0;
    const blocked = !eligible
        ? "You are not eligible for this internship."
        : closed
          ? "The sign-up deadline has passed."
          : full
            ? "No seats are left."
            : null;
    return (
        <Stack gap={24}>
            <AppHeader title={posting.title} subtitle={`Supervised by ${posting.supervisorName}`} />
            {back}
            <Stack maw={760}>
                {/* Req 133: whether I'm eligible, and why not */}
                {eligible ? (
                    <Alert
                        color="green"
                        title="You are eligible for this internship"
                        icon={<IconCircleCheck size={18} />}
                    >
                        Your major and current semester match this posting.
                    </Alert>
                ) : (
                    <Alert
                        color="red"
                        title="You are not eligible for this internship"
                        icon={<IconCircleX size={18} />}
                    >
                        <List size="sm" spacing={4}>
                            {reasons.map((reason) => (
                                <List.Item key={reason}>{reason}</List.Item>
                            ))}
                        </List>
                    </Alert>
                )}
                {signUpError && (
                    <Alert color="red" title="You were not signed up">
                        {signUpError}
                    </Alert>
                )}
                <InternshipPost
                    posting={posting}
                    footer={
                        status === "Signed Up" ? (
                            <Text fz="sm" c="dimmed">
                                You are signed up for this internship.
                            </Text>
                        ) : (
                            <>
                                <Text fz="sm" c="dimmed">
                                    {blocked ?? "Seats are limited and taken in order."}
                                </Text>
                                <Button
                                    loading={signingUp}
                                    disabled={blocked !== null}
                                    onClick={() => void signUp()}
                                >
                                    Sign up
                                </Button>
                            </>
                        )
                    }
                    badge={
                        status === "Signed Up" ? (
                            <Badge variant="light" color="blue">
                                Signed up
                            </Badge>
                        ) : (
                            <Badge variant="light" color={eligible ? "green" : "red"}>
                                {eligible ? "Eligible" : "Not eligible"}
                            </Badge>
                        )
                    }
                />
            </Stack>
        </Stack>
    );
}
