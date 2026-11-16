import { useEffect, useState } from "react";
import {
    Text,
    Group,
    Button,
    Table,
    Badge,
    Checkbox,
    Pagination,
    Select,
    SimpleGrid,
    VisuallyHidden,
} from "@mantine/core";
import { IconPlus, IconEye, IconBook } from "@tabler/icons-react";
import { getOfferings, type CourseOffering } from "../api/offerings";
import { useNavigate } from "react-router";
import {
    EmptyState,
    ErrorState,
    FilterPanel,
    LoadingState,
    Panel,
    PageStack,
    RowAction,
    TableFrame,
} from "../components/ui/index.tsx";
import { statusColor } from "../components/ui/status.ts";
import { listCourses, type Course } from "../api/courses";
import { listTerms, type Term } from "../api/terms";
import { DuplicateOfferingsModal } from "../components/offerings/DuplicateOfferingsModal";
import { useAuth } from "../context/AuthContext";

const OFFERINGS_PER_PAGE = 10;

export default function CourseOfferingsPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const isAdmin = user?.role === "Administrator";

    const [offerings, setOfferings] = useState<CourseOffering[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isPublishedOnly, setIsPublishedOnly] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const [courses, setCourses] = useState<Course[]>([]);
    const [terms, setTerms] = useState<Term[]>([]);
    const [termId, setTermId] = useState<string | null>(null);
    const [page, setPage] = useState(1);

    const totalPages = Math.max(1, Math.ceil(offerings.length / OFFERINGS_PER_PAGE));
    const paginatedOfferings = offerings.slice(
        (page - 1) * OFFERINGS_PER_PAGE,
        page * OFFERINGS_PER_PAGE,
    );
    const showingOfferingsFrom = (page - 1) * OFFERINGS_PER_PAGE + 1;
    const showingOfferingsTo = Math.min(page * OFFERINGS_PER_PAGE, offerings.length);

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

    useEffect(() => {
        let isCurrent = true;

        const loadOfferings = async () => {
            try {
                setError(null);

                const data = await getOfferings({
                    ...(isPublishedOnly ? { isPublished: true } : {}),
                    ...(termId ? { termId } : {}),
                });

                if (isCurrent) {
                    setOfferings(data);
                    setPage(1);
                }
            } catch (err: unknown) {
                if (isCurrent) {
                    setError(
                        err instanceof Error ? err.message : "Failed to load course offerings",
                    );
                }
            } finally {
                if (isCurrent) {
                    setLoading(false);
                }
            }
        };

        void loadOfferings();

        return () => {
            isCurrent = false;
        };
    }, [isPublishedOnly, refreshKey, termId]);

    const refreshOfferings = () => {
        setLoading(true);
        setRefreshKey((key) => key + 1);
    };

    const refreshAfterDuplicate = () => {
        setRefreshKey((key) => key + 1);
    };

    const hasFilters = isPublishedOnly || termId !== null;
    const termName = (id: string) => terms.find((term) => term._id === id)?.name ?? "—";

    /* -------------------- MAIN PAGE -------------------- */

    return (
        <PageStack>
            <FilterPanel
                active={hasFilters}
                onClear={() => {
                    setLoading(true);
                    setPage(1);
                    setIsPublishedOnly(false);
                    setTermId(null);
                }}
            >
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={12}>
                    <Select
                        label="Academic term"
                        placeholder="All academic terms"
                        clearable
                        searchable
                        data={terms.map((term) => ({ value: term._id, label: term.name }))}
                        value={termId}
                        onChange={(value) => {
                            setLoading(true);
                            setPage(1);
                            setTermId(value);
                        }}
                        nothingFoundMessage="No academic terms found"
                    />
                    <Checkbox
                        label="Published only"
                        checked={isPublishedOnly}
                        onChange={(event) => {
                            setLoading(true);
                            setPage(1);
                            setIsPublishedOnly(event.currentTarget.checked);
                        }}
                        style={{ alignSelf: "end" }}
                        mb={10}
                    />
                </SimpleGrid>
            </FilterPanel>

            <Panel
                flush
                title="Course offerings"
                description={
                    loading || error
                        ? undefined
                        : `${offerings.length} ${offerings.length === 1 ? "offering" : "offerings"}`
                }
                actions={
                    <>
                        {isAdmin && <DuplicateOfferingsModal onCompleted={refreshAfterDuplicate} />}
                        <Button
                            color="brand"
                            leftSection={<IconPlus size={16} />}
                            onClick={() => navigate("/course-offerings/new")}
                        >
                            Create Offering
                        </Button>
                    </>
                }
            >
                {loading ? (
                    <LoadingState label="Loading course offerings…" />
                ) : error ? (
                    <ErrorState message={error} onRetry={refreshOfferings} />
                ) : offerings.length === 0 ? (
                    <EmptyState
                        icon={IconBook}
                        title="No course offerings found"
                        description={
                            isPublishedOnly
                                ? "There are no published offerings for the current term."
                                : "Create a course offering to start managing its scheduled slots."
                        }
                    />
                ) : (
                    <>
                        <TableFrame>
                            <Table className="ui-table" highlightOnHover miw={720}>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th pl={20}>Course</Table.Th>
                                        <Table.Th>Academic term</Table.Th>
                                        <Table.Th>Status</Table.Th>
                                        <Table.Th>Eligible majors</Table.Th>
                                        <Table.Th ta="right">Slots</Table.Th>
                                        <Table.Th className="ui-actions-cell" pr={20}>
                                            <VisuallyHidden>Actions</VisuallyHidden>
                                        </Table.Th>
                                    </Table.Tr>
                                </Table.Thead>

                                <Table.Tbody>
                                    {paginatedOfferings.map((offering) => {
                                        const course = courses.find(
                                            (item) => item._id === offering.course,
                                        );
                                        const majors = [
                                            ...new Set(
                                                offering.eligibleGroups.map(([major]) => major),
                                            ),
                                        ];
                                        return (
                                            <Table.Tr key={offering._id}>
                                                <Table.Td pl={20}>
                                                    <Text size="sm" fw={600} className="ui-nowrap">
                                                        {course?.courseCode ?? "Course unavailable"}
                                                    </Text>
                                                    <Text size="xs" c="dimmed" truncate maw={280}>
                                                        {course?.courseName ?? ""}
                                                    </Text>
                                                </Table.Td>

                                                <Table.Td className="ui-nowrap">
                                                    {termName(offering.term)}
                                                </Table.Td>

                                                <Table.Td>
                                                    <Badge
                                                        variant="light"
                                                        color={statusColor(
                                                            offering.isPublished
                                                                ? "Published"
                                                                : "Draft",
                                                        )}
                                                    >
                                                        {offering.isPublished
                                                            ? "Published"
                                                            : "Draft"}
                                                    </Badge>
                                                </Table.Td>

                                                <Table.Td>
                                                    <Group gap={4} wrap="nowrap">
                                                        {majors.map((major) => (
                                                            <Badge
                                                                key={major}
                                                                variant="light"
                                                                color="gray"
                                                            >
                                                                {major}
                                                            </Badge>
                                                        ))}
                                                    </Group>
                                                </Table.Td>

                                                <Table.Td ta="right">
                                                    {offering.slots.length}
                                                </Table.Td>

                                                <Table.Td className="ui-actions-cell" pr={20}>
                                                    <RowAction
                                                        leftSection={<IconEye size={14} />}
                                                        onClick={() =>
                                                            navigate(
                                                                `/course-offerings/${offering._id}`,
                                                            )
                                                        }
                                                    >
                                                        View details
                                                    </RowAction>
                                                </Table.Td>
                                            </Table.Tr>
                                        );
                                    })}
                                </Table.Tbody>
                            </Table>
                        </TableFrame>

                        {offerings.length > OFFERINGS_PER_PAGE && (
                            <Group justify="space-between" px={20} py={12} gap={12} wrap="wrap">
                                <Text size="sm" c="dimmed">
                                    Showing {showingOfferingsFrom}–{showingOfferingsTo} of{" "}
                                    {offerings.length}
                                </Text>
                                <Pagination total={totalPages} value={page} onChange={setPage} />
                            </Group>
                        )}
                    </>
                )}
            </Panel>
        </PageStack>
    );
}
