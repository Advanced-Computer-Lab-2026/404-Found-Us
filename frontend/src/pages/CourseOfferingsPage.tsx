import { useState } from "react";
import { Text, Button, Stack, Select, Box, Switch, Tooltip } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { getOfferings, setPublishStatus, type CourseOfferingWithCourse } from "../api/offerings";
import { useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader";
import { listTerms } from "../api/terms";
import { getInstructors } from "../api/students";
import { DuplicateOfferingsModal } from "../components/offerings/DuplicateOfferingsModal";
import { useAuth } from "../context/AuthContext";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { showError, showSuccess } from "../utils/feedback.ts";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";

// `slots=none` lists only offerings with no lecture, tutorial or lab yet (the Admin
// home's "Add slots" links here with it).
const DEFAULT_FILTERS = { search: "", term: "", published: "", slots: "" };

export default function CourseOfferingsPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const isAdmin = user?.role === "Administrator";

    const { filters, setFilters, clear, active, filterCount } = useFilterParams(DEFAULT_FILTERS);
    const { data: terms, error: termError } = useLoad(listTerms);
    // Names for the Instructors column; offerings only store instructor ids.
    const { data: instructorUsers } = useLoad(getInstructors);
    const instructorNames = (ids: string[]) =>
        ids
            .map((id) => instructorUsers?.find((user) => String(user.id) === id)?.fullName)
            .filter((name): name is string => Boolean(name))
            .join(", ");
    const { data, error, reload } = useLoad(() => getOfferings({ populateCourse: true }), "", {
        fallback: "Failed to load course offerings.",
    });

    // A toggled row shows its new state at once, before the list reloads.
    const [publishedOverrides, setPublishedOverrides] = useState<Record<string, boolean>>({});
    const [togglingId, setTogglingId] = useState<string | null>(null);
    const isPublishedNow = (offering: CourseOfferingWithCourse) =>
        publishedOverrides[offering._id] ?? offering.isPublished;

    const togglePublished = async (offering: CourseOfferingWithCourse, isPublished: boolean) => {
        const code = offering.course?.courseCode ?? "Offering";
        setTogglingId(offering._id);
        setPublishedOverrides((current) => ({ ...current, [offering._id]: isPublished }));
        try {
            await setPublishStatus(offering._id, isPublished);
            showSuccess(isPublished ? `${code} published` : `${code} unpublished`);
            reload();
        } catch (err: unknown) {
            // Put the switch back; the server refuses e.g. unpublishing with assigned students.
            setPublishedOverrides((current) => ({ ...current, [offering._id]: !isPublished }));
            showError(
                `Could not ${isPublished ? "publish" : "unpublish"} ${code}`,
                err instanceof Error ? err.message : undefined,
            );
        } finally {
            setTogglingId(null);
        }
    };

    const search = filters.search.trim().toLowerCase();
    const rows = data?.filter(
        (offering) =>
            (!filters.term || offering.term === filters.term) &&
            (!filters.published || String(isPublishedNow(offering)) === filters.published) &&
            (filters.slots !== "none" || offering.slots.length === 0) &&
            (!search ||
                [offering.course?.courseCode, offering.course?.courseName].some((value) =>
                    value?.toLowerCase().includes(search),
                )),
    );

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Course offerings"
                subtitle="Manage course offerings and their lecture, tutorial and lab slots"
            />

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Course code or name"
                filterCount={filterCount}
                active={active}
                onClear={clear}
                actions={
                    <>
                        {isAdmin && <DuplicateOfferingsModal onCompleted={reload} />}
                        <Button
                            leftSection={<IconPlus size={17} />}
                            onClick={() => navigate("/course-offerings/new")}
                        >
                            Create offering
                        </Button>
                    </>
                }
            >
                <Select
                    label="Publication status"
                    placeholder="All statuses"
                    data={[
                        { value: "true", label: "Published" },
                        { value: "false", label: "Unpublished" },
                    ]}
                    clearable
                    value={filters.published || null}
                    onChange={(published) => setFilters({ published })}
                />
                <Select
                    label="Slots"
                    placeholder="Any number of slots"
                    data={[{ value: "none", label: "Without slots" }]}
                    clearable
                    value={filters.slots || null}
                    onChange={(slots) => setFilters({ slots })}
                />
                <Select
                    label="Academic term"
                    placeholder="All academic terms"
                    clearable
                    searchable
                    data={(terms ?? []).map((term) => ({ value: term._id, label: term.name }))}
                    error={termError}
                    value={filters.term || null}
                    onChange={(term) => setFilters({ term })}
                    nothingFoundMessage="No academic terms found"
                />
            </FilterBar>

            <DataTable<CourseOfferingWithCourse>
                rows={rows}
                rowKey={(offering) => offering._id}
                error={error}
                onRetry={reload}
                noun="offering"
                pageSize={10}
                resetKey={JSON.stringify(filters)}
                minWidth={860}
                onRowClick={(offering) => navigate(`/course-offerings/${offering._id}`)}
                rowLabel={(offering) => `Open ${offering.course?.courseCode ?? "this"} offering`}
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
                        render: ({ course }) => {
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
                        key: "instructors",
                        header: "Instructors",
                        render: (offering) => instructorNames(offering.assignedInstructors ?? []) || "—",
                    },
                    {
                        key: "term",
                        header: "Academic term",
                        render: (offering) =>
                            terms?.find((term) => term._id === offering.term)?.name ?? "—",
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
                        render: (offering) => offering.slots.length,
                    },
                    {
                        key: "status",
                        header: "Published",
                        render: (offering) => {
                            const published = isPublishedNow(offering);
                            return (
                                // Stop the click here so toggling does not also open the offering.
                                <Box
                                    onClick={(event) => event.stopPropagation()}
                                    style={{ display: "inline-flex" }}
                                >
                                    <Tooltip
                                        label={published ? "Published · click to unpublish" : "Unpublished · click to publish"}
                                        withArrow
                                    >
                                        <Switch
                                            aria-label={`${published ? "Unpublish" : "Publish"} ${offering.course?.courseCode ?? "offering"}`}
                                            color="green"
                                            checked={published}
                                            disabled={togglingId === offering._id}
                                            onChange={(event) =>
                                                void togglePublished(offering, event.currentTarget.checked)
                                            }
                                        />
                                    </Tooltip>
                                </Box>
                            );
                        },
                    },
                ]}
            />
        </Stack>
    );
}
