import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { Stack, Text } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { StudentInternships } from "../components/StudentInternships.tsx";
import { ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import { getMyInternships, type StudentInternship } from "../api/internships.ts";
// Req 133: each post links to its full details and my eligibility.
import { Link } from "react-router";
import { Button } from "@mantine/core";
import { IconArrowRight } from "@tabler/icons-react";

// Req 129: a student sees the internship postings they are eligible for as
// soon as a Coordinator creates them.
export function MyInternshipsPage() {
    const [params] = useSearchParams();
    const highlightId = params.get("posting");
    const [items, setItems] = useState<StudentInternship[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        getMyInternships()
            .then((rows) => {
                if (!active) return;
                setError(null);
                setItems(rows);
            })
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "Unable to load internships");
            });
        return () => {
            active = false;
        };
    }, [attempt]);

    useEffect(() => {
        if (items && highlightId)
            document
                .getElementById(`internship-${highlightId}`)
                ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, [items, highlightId]);

    return (
        <Stack gap={24}>
            <AppHeader
                title="Internships"
                subtitle="Internal internships for your major and semester that are still open for sign-up"
            />
            {/* Req 135: the internships I signed up for, where I can withdraw */}
            <Button
                component={Link}
                to="/my-internship-signups"
                variant="light"
                rightSection={<IconArrowRight size={16} />}
                style={{ alignSelf: "flex-start" }}
            >
                My sign-ups
            </Button>
            {items && items.length > 0 && (
                <Text fz="sm" c="dimmed">
                    {items.length} available internship{items.length === 1 ? "" : "s"}
                </Text>
            )}
            {error ? (
                <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />
            ) : !items ? (
                <LoadingState />
            ) : (
                <StudentInternships
                    items={items}
                    highlightId={highlightId}
                    renderFooter={(posting) => (
                        <Button
                            component={Link}
                            to={`/my-internships/${posting._id}`}
                            variant="light"
                            size="sm"
                            ml="auto"
                            rightSection={<IconArrowRight size={16} />}
                        >
                            View details
                        </Button>
                    )}
                    emptyText="When a coordinator posts an internship for your major and semester, it appears here until its sign-up deadline."
                />
            )}
        </Stack>
    );
}
