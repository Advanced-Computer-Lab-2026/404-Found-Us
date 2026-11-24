import { useEffect, useState } from "react";
import { Text, Button, Stack, Select, Box, Checkbox, Divider, Group, Paper } from "@mantine/core";
import { IconPlus, IconFilter } from "@tabler/icons-react";
import { getOfferings, type CourseOffering } from "../api/offerings";
import { useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader";
import { listCourses, type Course } from "../api/courses";
import { listTerms, type Term } from "../api/terms";
import { DuplicateOfferingsModal } from "../components/offerings/DuplicateOfferingsModal";
import { useAuth } from "../context/AuthContext";
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";

const DEFAULT_FILTERS = { term: "", published: "" };

export default function CourseOfferingsPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const isAdmin = user?.role === "Administrator";

    const { filters, applied, appliedKey, setFilters, active } = useFilterParams(DEFAULT_FILTERS);
    const [courses, setCourses] = useState<Course[]>([]);
    const [terms, setTerms] = useState<Term[]>([]);
    const { data, error, reload } = useLoad(
        () =>
            getOfferings({
                ...(applied.published ? { isPublished: true } : {}),
                ...(applied.term ? { termId: applied.term } : {}),
            }),
        appliedKey,
        { fallback: "Failed to load course offerings." },
    );

    useEffect(() => {
        let isCurrent = true;

        listCourses()
            .then((data) => {
                if (isCurrent) {
                    setCourses(data);
                }
            })
            .catch((err: unknown) => {
                console.error("Failed to load course catalogue:", err);
            });

        return () => {
            isCurrent = false;
        };
    }, []);

    useEffect(() => {
        listTerms()
            .then(setTerms)
            .catch((err: unknown) => console.error("Failed to load academic terms:", err));
    }, []);

    const courseById = new Map(courses.map((course) => [course._id, course]));

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Course offerings"
                subtitle="Manage course offerings and their lecture, tutorial and lab slots"
            />

            <Paper withBorder px="lg" py="md">
                <Group justify="space-between" align="center" wrap="nowrap">
                    <Group gap="lg" wrap="nowrap">
                        <Box>
                            <Text size="sm" fw={600}>
                                Course offerings
                            </Text>

                            <Text size="xs" c="dimmed">
                                {data?.length ?? 0} {data?.length === 1 ? "offering" : "offerings"}{" "}
                                found
                            </Text>
                        </Box>

                        <Divider orientation="vertical" />

                        <Checkbox
                            label="Published only"
                            checked={filters.published === "true"}
                            onChange={(event) =>
                                setFilters({ published: event.currentTarget.checked ? "true" : "" })
                            }
                        />

                        <Select
                            placeholder="Filter by academic term"
                            aria-label="Academic term"
                            leftSection={<IconFilter size={16} />}
                            clearable
                            searchable
                            data={terms.map((term) => ({ value: term._id, label: term.name }))}
                            value={filters.term || null}
                            onChange={(term) => setFilters({ term })}
                            w={220}
                            nothingFoundMessage="No academic terms found"
                        />
                    </Group>

                    <Group gap="sm" wrap="nowrap">
                        {isAdmin && <DuplicateOfferingsModal onCompleted={reload} />}
                        <Button
                            leftSection={<IconPlus size={17} />}
                            onClick={() => navigate("/course-offerings/new")}
                        >
                            Create offering
                        </Button>
                    </Group>
                </Group>
            </Paper>

            <DataTable<CourseOffering>
                rows={data}
                rowKey={(offering) => offering._id}
                error={error}
                onRetry={reload}
                noun="offering"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={860}
                onRowClick={(offering) => navigate(`/course-offerings/${offering._id}`)}
                rowLabel={(offering) =>
                    `Open ${courseById.get(offering.course)?.courseCode ?? "this"} offering`
                }
                empty={
                    active
                        ? {
                              title: "No offerings match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : {
                              title: "No course offerings yet",
                              text: "Create a course offering to start managing its slots.",
                          }
                }
                columns={[
                    {
                        key: "course",
                        header: "Course",
                        render: (offering) => {
                            const course = courseById.get(offering.course);
                            return (
                                <>
                                    <Text fz="sm" fw={600}>
                                        {course?.courseCode ?? "Course unavailable"}
                                    </Text>
                                    <Text fz="xs" c="dimmed">
                                        {course?.courseName}
                                    </Text>
                                </>
                            );
                        },
                    },
                    {
                        key: "term",
                        header: "Academic term",
                        render: (offering) =>
                            terms.find((term) => term._id === offering.term)?.name ?? "—",
                    },
                    {
                        key: "majors",
                        header: "Eligible majors",
                        render: (offering) =>
                            [...new Set(offering.eligibleGroups.map(([major]) => major))].join(
                                ", ",
                            ) || "—",
                    },
                    {
                        key: "slots",
                        header: "Scheduled slots",
                        align: "right",
                        render: (offering) => offering.slots.length,
                    },
                    {
                        key: "status",
                        header: "Status",
                        render: (offering) => (
                            <StatusBadge
                                status={offering.isPublished ? "Published" : "Unpublished"}
                                label={offering.isPublished ? "Published" : "Draft"}
                            />
                        ),
                    },
                ]}
            />
        </Stack>
    );
}
