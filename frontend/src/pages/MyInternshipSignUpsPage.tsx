import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { daysUntil, formatDate, formatDateTime } from "../utils/format.ts";
import {
    getMyInternshipSignUps,
    withdrawFromInternship,
    type InternshipPosting,
    type StudentInternship,
} from "../api/internships.ts";

// Req 135: a student views their internal internship sign-ups, as a list like
// the app's other lists, and withdraws one before the sign-up deadline;
// withdrawing frees the seat. A row opens the internship's details.
export function MyInternshipSignUpsPage() {
    const { user } = useAuth();
    return user?.role === "Normal Student" || user?.role === "Advising Student" ? (
        <SignUps />
    ) : (
        <NoAccess text="Only students have internal internship sign-ups." />
    );
}

/** The deadline day itself still counts as open, as in Req 132. */
function canWithdraw(posting: InternshipPosting) {
    const days = daysUntil(posting.signUpDeadline);
    return days === null || days >= 0;
}

function SignUps() {
    const navigate = useNavigate();
    const [items, setItems] = useState<StudentInternship[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [withdrawing, setWithdrawing] = useState<InternshipPosting | null>(null);
    const [saving, setSaving] = useState(false);
    const [withdrawError, setWithdrawError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        getMyInternshipSignUps()
            .then((rows) => {
                if (!active) return;
                setError(null);
                setItems(rows);
            })
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "Unable to load your sign-ups");
            });
        return () => {
            active = false;
        };
    }, [attempt]);

    async function withdraw() {
        if (!withdrawing) return;
        setSaving(true);
        setWithdrawError(null);
        try {
            const result = await withdrawFromInternship(withdrawing._id);
            showSuccess("Withdrawn", result.message);
            setWithdrawing(null);
            setAttempt((a) => a + 1);
        } catch (e) {
            setWithdrawError(e instanceof Error ? e.message : "Unable to withdraw");
        } finally {
            setSaving(false);
        }
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title="My internal internship sign-ups"
                subtitle="Internal internships you signed up for. You can withdraw until the sign-up deadline."
            />
            <Group>
                <Button component={Link} to="/my-internships" variant="subtle" size="xs">
                    Back to internal internships
                </Button>
            </Group>
            <DataTable<StudentInternship>
                rows={items}
                rowKey={(item) => item.posting._id}
                error={error}
                onRetry={() => setAttempt((a) => a + 1)}
                noun="sign-up"
                pageSize={10}
                minWidth={640}
                onRowClick={(item) => navigate(`/my-internships/${item.posting._id}`)}
                rowLabel={(item) => `Open ${item.posting.title}`}
                empty={{
                    title: "No sign-ups yet",
                    text: "You have not signed up for any internal internship. Open one from Internal internships to sign up.",
                    action: (
                        <Button component={Link} to="/my-internships" variant="light">
                            Internal internships
                        </Button>
                    ),
                }}
                columns={[
                    {
                        key: "title",
                        header: "Title",
                        render: (item) => (
                            <Text fz="sm" fw={600}>
                                {item.posting.title}
                            </Text>
                        ),
                    },
                    {
                        key: "supervisor",
                        header: "Supervisor",
                        render: (item) => item.posting.supervisorName,
                    },
                    {
                        key: "signedUp",
                        header: "Signed up on",
                        nowrap: true,
                        render: (item) => (item.signedUpAt ? formatDateTime(item.signedUpAt) : "—"),
                    },
                    {
                        key: "deadline",
                        header: "Sign-up deadline",
                        nowrap: true,
                        render: (item) => formatDate(item.posting.signUpDeadline),
                    },
                    {
                        key: "withdraw",
                        header: "",
                        nowrap: true,
                        render: (item) =>
                            canWithdraw(item.posting) ? (
                                <Button
                                    color="red"
                                    variant="light"
                                    size="compact-sm"
                                    onClick={(event) => {
                                        // Withdraw only; do not also open the row.
                                        event.stopPropagation();
                                        setWithdrawError(null);
                                        setWithdrawing(item.posting);
                                    }}
                                >
                                    Withdraw
                                </Button>
                            ) : (
                                <Text fz="xs" c="dimmed">
                                    Deadline passed
                                </Text>
                            ),
                    },
                ]}
            />
            <Modal
                opened={Boolean(withdrawing)}
                onClose={() => {
                    if (!saving) setWithdrawing(null);
                }}
                title="Withdraw from this internal internship?"
                centered
            >
                <Stack>
                    {withdrawError && <Alert color="red">{withdrawError}</Alert>}
                    <Text fz="sm">
                        Your seat in "{withdrawing?.title}" will be freed for other students. You
                        can sign up again only while seats remain and before the deadline.
                    </Text>
                    <Group justify="flex-end">
                        <Button
                            variant="default"
                            disabled={saving}
                            onClick={() => setWithdrawing(null)}
                        >
                            Cancel
                        </Button>
                        <Button color="red" loading={saving} onClick={() => void withdraw()}>
                            Withdraw
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
