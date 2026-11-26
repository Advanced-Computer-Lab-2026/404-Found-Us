import type { ReactNode } from "react";
import { Badge, Box, Button, Stack, Text, ThemeIcon } from "@mantine/core";
import { IconCircleCheck } from "@tabler/icons-react";
import { Link } from "react-router";
import { getExtraHoursRequests } from "../../api/extraHours.ts";
import { getOfferings } from "../../api/offerings.ts";
import { getProfileSummary } from "../../api/profile.ts";
import { getStudents } from "../../api/students.ts";
import { getActiveTerm, type Term } from "../../api/terms.ts";
import { useAuth } from "../../context/AuthContext.tsx";
import { useLoad } from "../../hooks/useLoad.ts";
import { daysUntil, formatDate } from "../../utils/format.ts";
import { AppHeader } from "../AppHeader.tsx";
import { DataTable } from "../ui/DataTable.tsx";
import { ErrorState } from "../ui/PageStates.tsx";
import { HomeGreeting, HomeSectionTitle, HomeStatStrip } from "./HomeParts.tsx";

/** How far ahead a term deadline counts as needing attention. */
const DEADLINE_WINDOW_DAYS = 7;

/** Each value loads on its own, so one failing request leaves the rest of the page standing. */
async function settle<T>(load: () => Promise<T>): Promise<T | null> {
    try {
        return await load();
    } catch {
        return null;
    }
}

interface Overview {
    term: Term | null;
    /** False when the term request failed: then "no active term" would be a false alarm. */
    termLoaded: boolean;
    draftOfferings: number;
    offeringsWithoutSlots: number;
    totalStudents: number | null;
    activeAdvisors: number | null;
    pendingRequests: number | null;
}

/**
 * Everything the page shows comes from existing endpoints an Administrator can
 * read; nothing is estimated. A value that cannot be loaded shows as "—".
 */
async function loadOverview(): Promise<Overview> {
    const [termResult, students, summary, pending] = await Promise.all([
        // Kept apart from settle(): a failed request and "no active term" both give null there.
        getActiveTerm().then(
            (term) => ({ term, loaded: true }),
            () => ({ term: null, loaded: false }),
        ),
        settle(() => getStudents()),
        settle(getProfileSummary),
        settle(() => getExtraHoursRequests({ status: "Pending" })),
    ]);
    const term = termResult.term ?? null;
    const offerings = term ? ((await settle(() => getOfferings({ termId: term._id }))) ?? []) : [];

    return {
        term,
        termLoaded: termResult.loaded,
        draftOfferings: offerings.filter((offering) => !offering.isPublished).length,
        offeringsWithoutSlots: offerings.filter((offering) => offering.slots.length === 0).length,
        totalStudents: students?.length ?? null,
        activeAdvisors: summary?.operations?.activeAdvisors ?? null,
        pendingRequests: pending?.requests.length ?? null,
    };
}

/** One item that needs the administrator: what, how many, why it matters, and where to fix it. */
interface AttentionItem {
    key: string;
    title: string;
    detail: string;
    /** A count, or a short state such as "3 days left". */
    value: ReactNode;
    tone: "red" | "orange" | "brand";
    action: { label: string; to: string };
}

function attentionItems(overview: Overview): AttentionItem[] {
    const { term } = overview;
    // Unknown, not missing: say nothing rather than raise a false alarm.
    if (!overview.termLoaded) return [];
    if (!term) {
        return [
            {
                key: "no-term",
                title: "No active academic term",
                detail: "Scheduling, advising and swaps all need an active term with its deadlines.",
                value: "Missing",
                tone: "red",
                action: { label: "Set active term", to: "/academicterm" },
            },
        ];
    }

    const items: AttentionItem[] = [];
    // Each link opens the offerings list already filtered to the rows it counted.
    const offeringsLink = (filter: string) => `/course-offerings?term=${term._id}&${filter}`;

    if (overview.draftOfferings > 0) {
        items.push({
            key: "drafts",
            title: "Draft offerings",
            detail: "Not published yet, so students cannot be scheduled into them.",
            value: overview.draftOfferings,
            tone: "orange",
            action: { label: "Review drafts", to: offeringsLink("published=false") },
        });
    }
    if (overview.offeringsWithoutSlots > 0) {
        items.push({
            key: "no-slots",
            title: "Offerings without slots",
            detail: "No lecture, tutorial or lab has been added yet.",
            value: overview.offeringsWithoutSlots,
            tone: "orange",
            action: { label: "Add slots", to: offeringsLink("slots=none") },
        });
    }

    const deadlines = [
        { key: "advising", label: "Advising deadline", date: term.advisingDeadline },
        { key: "swap", label: "Swap deadline", date: term.swapDeadline },
    ];
    for (const { key, label, date } of deadlines) {
        const days = daysUntil(date);
        if (days === null || days < 0 || days > DEADLINE_WINDOW_DAYS) continue;
        items.push({
            key,
            title: `${label} is close`,
            detail: `${formatDate(date)}. Check the term dates before it passes.`,
            value: days === 0 ? "Today" : `${days} day${days === 1 ? "" : "s"} left`,
            tone: days <= 3 ? "red" : "brand",
            action: { label: "Review dates", to: "/academicterm" },
        });
    }

    return items;
}

/**
 * What needs the administrator, as a table like the app's other lists: the item
 * and why it matters, how many (or how soon), and the one action that fixes it.
 */
function NeedsAttention({ items, loading }: { items: AttentionItem[]; loading: boolean }) {
    return (
        <DataTable<AttentionItem>
            rows={loading ? null : items}
            rowKey={(item) => item.key}
            loading={loading}
            minWidth={640}
            empty={{
                icon: (
                    <ThemeIcon size={40} radius="xl" variant="light" color="green" aria-hidden>
                        <IconCircleCheck size={22} />
                    </ThemeIcon>
                ),
                title: "Everything is up to date",
                text: `Every offering in the active term is published and has its slots, and no deadline is in the next ${DEADLINE_WINDOW_DAYS} days.`,
            }}
            columns={[
                {
                    key: "item",
                    header: "Item",
                    width: "56%",
                    render: (item) => (
                        <Box>
                            <Text fz="sm" fw={600}>
                                {item.title}
                            </Text>
                            <Text fz="xs" c="dimmed">
                                {item.detail}
                            </Text>
                        </Box>
                    ),
                },
                {
                    key: "count",
                    header: "Count",
                    width: "18%",
                    render: (item) => (
                        <Badge variant="light" color={item.tone} tt="none">
                            {item.value}
                        </Badge>
                    ),
                },
                {
                    key: "action",
                    header: "Action",
                    width: "26%",
                    render: (item) => (
                        <Button
                            component={Link}
                            to={item.action.to}
                            variant="light"
                            size="xs"
                            w={140}
                        >
                            {item.action.label}
                        </Button>
                    ),
                },
            ]}
        />
    );
}

/**
 * The administrator's start page: a greeting with the active term, three
 * figures, and what needs attention now. The tools themselves are in the
 * sidebar, so they are not repeated here.
 */
export function AdminHome() {
    const { user } = useAuth();
    const { data, error, reload } = useLoad(loadOverview, "", {
        fallback: "The overview could not be loaded.",
    });
    const loading = !data && !error;
    const items = data ? attentionItems(data) : [];

    return (
        <Stack gap={28}>
            <AppHeader title="Home" />

            <HomeGreeting name={user?.fullName} />

            {error && <ErrorState message={error} onRetry={reload} />}

            {!error && (
                <>
                    <HomeStatStrip
                        loading={loading}
                        stats={[
                            {
                                key: "students",
                                label: "Total students",
                                value: data?.totalStudents,
                            },
                            {
                                key: "advisors",
                                label: "Active advisors",
                                value: data?.activeAdvisors,
                            },
                            {
                                key: "pending",
                                label: "Pending extra-hours requests",
                                value: data?.pendingRequests,
                            },
                        ]}
                    />

                    <Box>
                        <HomeSectionTitle>Needs attention</HomeSectionTitle>
                        <NeedsAttention items={items} loading={loading} />
                    </Box>
                </>
            )}
        </Stack>
    );
}
