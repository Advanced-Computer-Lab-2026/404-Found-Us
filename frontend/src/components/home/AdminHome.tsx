import { Button, SimpleGrid, Stack, Text } from "@mantine/core";
import {
    IconBook,
    IconBooks,
    IconCalendarOff,
    IconCalendarStats,
    IconEyeOff,
    IconHistory,
    IconListDetails,
    IconReceipt,
    IconUserCog,
} from "@tabler/icons-react";
import { Link, useNavigate } from "react-router";
import { getOfferings } from "../../api/offerings.ts";
import { getActiveTerm } from "../../api/terms.ts";
import { useLoad } from "../../hooks/useLoad.ts";
import { AppHeader } from "../AppHeader.tsx";
import { ActionCard } from "../ui/ActionCard.tsx";
import { EmptyState, ErrorState, LoadingState } from "../ui/PageStates.tsx";
import { TermDeadlines } from "./TermDeadlines.tsx";

async function loadTermWork() {
    const term = await getActiveTerm();
    const offerings = term ? await getOfferings({ termId: term._id }) : [];
    return {
        term,
        unpublished: offerings.filter((offering) => !offering.isPublished).length,
        withoutSlots: offerings.filter((offering) => offering.slots.length === 0).length,
    };
}

/** An administrator's start page: the active term, what it still needs, and the tools. */
export function AdminHome() {
    const navigate = useNavigate();
    const { data, error, reload } = useLoad(loadTermWork);

    const tools = [
        {
            title: "Course offerings",
            detail: "Create, duplicate and publish offerings",
            icon: <IconBooks size={20} />,
            to: "/course-offerings",
        },
        {
            title: "Course catalogue",
            detail: "Add courses or import a CSV file",
            icon: <IconBook size={20} />,
            to: "/courses",
        },
        {
            title: "Academic terms",
            detail: "Dates, deadlines and the active term",
            icon: <IconCalendarStats size={20} />,
            to: "/academicterm",
        },
        {
            title: "User management",
            detail: "Activate or deactivate accounts",
            icon: <IconUserCog size={20} />,
            to: "/user-management",
        },
        {
            title: "Student directory",
            detail: "Find a student and their workflow status",
            icon: <IconListDetails size={20} />,
            to: "/students",
        },
        {
            title: "Schedule history",
            detail: "Processing and reopening actions",
            icon: <IconHistory size={20} />,
            to: "/schedule-history",
        },
        {
            title: "Financial records",
            detail: "Extra-hours payments and charges",
            icon: <IconReceipt size={20} />,
            to: "/financial-records",
        },
    ];

    return (
        <Stack gap={24}>
            <AppHeader
                title="Home"
                subtitle="The active term, what it still needs, and your tools"
            />

            {error && <ErrorState message={error} onRetry={reload} />}
            {!data && !error && <LoadingState />}

            {data && !data.term && (
                <EmptyState
                    framed
                    icon={<IconCalendarOff size={24} />}
                    title="No active term"
                    text="Scheduling, advising and swaps need an active term and its deadlines."
                    action={
                        <Button component={Link} to="/academicterm" mt={8}>
                            Set the active term
                        </Button>
                    }
                />
            )}

            {data?.term && (
                <>
                    <TermDeadlines
                        term={data.term}
                        showSwap
                        action={
                            <Button variant="default" component={Link} to="/academicterm">
                                Edit dates
                            </Button>
                        }
                    />
                    <Stack gap={12}>
                        <Text component="h2" fz="md" fw={600}>
                            Needs your attention
                        </Text>
                        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={12}>
                            <ActionCard
                                icon={<IconEyeOff size={20} />}
                                title="Draft offerings"
                                detail="Not published, so they can't be scheduled"
                                count={data.unpublished}
                                onClick={() => navigate(`/course-offerings?term=${data.term!._id}`)}
                            />
                            <ActionCard
                                icon={<IconCalendarOff size={20} />}
                                title="Offerings without slots"
                                detail="No lecture, tutorial or lab yet"
                                count={data.withoutSlots}
                                onClick={() => navigate(`/course-offerings?term=${data.term!._id}`)}
                            />
                        </SimpleGrid>
                    </Stack>
                </>
            )}

            <Stack gap={12}>
                <Text component="h2" fz="md" fw={600}>
                    Tools
                </Text>
                <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing={12}>
                    {tools.map(({ to, ...tool }) => (
                        <ActionCard key={to} {...tool} onClick={() => navigate(to)} />
                    ))}
                </SimpleGrid>
            </Stack>
        </Stack>
    );
}
