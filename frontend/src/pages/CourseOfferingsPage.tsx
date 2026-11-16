import { useEffect, useState } from "react";
import {
    Paper,
    Text,
    Group,
    Button,
    Table,
    Badge,
    Checkbox,
    Loader,
    Alert,
    Stack,
    Box,
    Divider,
    Pagination,
    Select,
} from "@mantine/core";
import { IconPlus, IconEye, IconRefresh, IconBook, IconFilter } from "@tabler/icons-react";
import { getOfferings, type CourseOffering } from "../api/offerings";
import { useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader";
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
    const [referenceError, setReferenceError] = useState<string | null>(null);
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
                setReferenceError(
                    err instanceof Error ? err.message : "The course catalogue could not be loaded.",
                );
            });

        return () => {
            isCurrent = false;
        };
    }, []);

    useEffect(() => {
        listTerms()
            .then(setTerms)
            .catch((err: unknown) =>
                setReferenceError(
                    err instanceof Error ? err.message : "Academic term filters could not be loaded.",
                ),
            );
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

    /* -------------------- LOADING -------------------- */

    if (loading) {
        return (
            <Stack gap={24} style={{ flex: 1 }}>
                <AppHeader title="Course Offerings" subtitle="" />
                <Paper
                    withBorder
                    radius="lg"
                    p={40}
                    style={{
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                    }}
                >
                    <Stack align="center" gap="sm">
                        <Loader size="md" />
                        <Text size="sm" c="dimmed">
                            Loading course offerings...
                        </Text>
                    </Stack>
                </Paper>
            </Stack>
        );
    }

    /* -------------------- ERROR -------------------- */

    if (error) {
        return (
            <Stack gap={24} style={{ flex: 1 }}>
                <AppHeader
                    title="Course Offerings"
                    subtitle="Manage course offerings and their lecture, tutorial, and lab slots"
                />

                <Alert color="red" title="Unable to load course offerings">
                    {error}
                </Alert>

                <Button
                    variant="light"
                    leftSection={<IconRefresh size={16} />}
                    onClick={refreshOfferings}
                    w="fit-content"
                >
                    Retry
                </Button>
            </Stack>
        );
    }

    /* -------------------- MAIN PAGE -------------------- */

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            {/* PAGE HEADER */}
            <AppHeader
                title="Course Offerings"
                subtitle="Manage course offerings and their lecture, tutorial, and lab slots"
            />

            {referenceError && (
                <Alert
                    color="orange"
                    title="Some filters are unavailable"
                    withCloseButton
                    onClose={() => setReferenceError(null)}
                >
                    Course offerings are still available. {referenceError}
                </Alert>
            )}

            {/* FILTER TOOLBAR */}
            <Paper withBorder radius="lg" px="lg" py="md">
                <Group justify="space-between" align="center" wrap="nowrap">
                    <Group gap="lg" wrap="nowrap">
                        <Box>
                            <Text size="sm" fw={600}>
                                Course offerings
                            </Text>

                            <Text size="xs" c="dimmed">
                                {offerings.length}{" "}
                                {offerings.length === 1 ? "offering" : "offerings"} found
                            </Text>
                        </Box>

                        <Divider orientation="vertical" />

                        <Checkbox
                            label="Published only"
                            checked={isPublishedOnly}
                            onChange={(event) => {
                                setLoading(true);
                                setPage(1);
                                setIsPublishedOnly(event.currentTarget.checked);
                            }}
                        />

                        <Select
                            placeholder="Filter by academic term"
                            aria-label="Academic term"
                            leftSection={<IconFilter size={16} />}
                            clearable
                            searchable
                            data={terms.map((term) => ({ value: term._id, label: term.name }))}
                            value={termId}
                            onChange={(value) => {
                                setLoading(true);
                                setPage(1);
                                setTermId(value);
                            }}
                            w={220}
                            nothingFoundMessage="No academic terms found"
                        />
                    </Group>

                    <Group gap="sm" wrap="nowrap">
                        {isAdmin && <DuplicateOfferingsModal onCompleted={refreshAfterDuplicate} />}
                        <Button
                            leftSection={<IconPlus size={17} />}
                            onClick={() => navigate("/course-offerings/new")}
                            radius="md"
                        >
                            Create Offering
                        </Button>
                    </Group>
                </Group>
            </Paper>

            {/* OFFERINGS TABLE / EMPTY STATE */}
            <Paper
                withBorder
                radius="lg"
                style={{
                    overflow: "hidden",
                }}
            >
                {offerings.length === 0 ? (
                    /* EMPTY STATE */
                    <Box
                        py={32}
                        px="xl"
                        style={{
                            display: "flex",
                            justifyContent: "center",
                            alignItems: "center",
                        }}
                    >
                        <Stack align="center" gap="sm" maw={420} ta="center">
                            <Box
                                style={{
                                    width: 48,
                                    height: 48,
                                    borderRadius: 14,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    background: "var(--mantine-color-gray-1)",
                                }}
                            >
                                <IconBook
                                    size={24}
                                    stroke={1.5}
                                    color="var(--mantine-color-gray-6)"
                                />
                            </Box>

                            <Text fw={600} size="lg">
                                No course offerings found
                            </Text>

                            <Text size="sm" c="dimmed">
                                {isPublishedOnly
                                    ? "There are no published offerings for the current term."
                                    : "Create a course offering to start managing its scheduled slots."}
                            </Text>

                            {!isPublishedOnly && (
                                <Button
                                    mt="sm"
                                    leftSection={<IconPlus size={16} />}
                                    onClick={() => navigate("/course-offerings/new")}
                                    radius="md"
                                >
                                    Create Offering
                                </Button>
                            )}
                        </Stack>
                    </Box>
                ) : (
                    /* TABLE */
                    <>
                        <Box
                            style={{
                                overflowX: "auto",
                            }}
                        >
                            <Table
                                verticalSpacing="md"
                                horizontalSpacing="lg"
                                highlightOnHover
                                style={{
                                    minWidth: 1_050,
                                    tableLayout: "fixed",
                                }}
                            >
                                <colgroup>
                                    <col
                                        style={{
                                            width: "25%",
                                        }}
                                    />

                                    <col
                                        style={{
                                            width: "18%",
                                        }}
                                    />

                                    <col
                                        style={{
                                            width: "12%",
                                        }}
                                    />

                                    <col
                                        style={{
                                            width: "18%",
                                        }}
                                    />

                                    <col
                                        style={{
                                            width: "10%",
                                        }}
                                    />

                                    <col
                                        style={{
                                            width: "17%",
                                        }}
                                    />
                                </colgroup>

                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Course</Table.Th>

                                        <Table.Th>Academic term</Table.Th>

                                        <Table.Th ta="center">Status</Table.Th>

                                        <Table.Th ta="center">Eligible major</Table.Th>

                                        <Table.Th ta="center" style={{ whiteSpace: "nowrap" }}>
                                            Scheduled Slots
                                        </Table.Th>

                                        <Table.Th ta="center">Actions</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>

                                <Table.Tbody>
                                    {paginatedOfferings.map((offering) => (
                                        <Table.Tr key={offering._id}>
                                            {/* COURSE */}
                                            <Table.Td style={{ verticalAlign: "middle" }}>
                                                {(() => {
                                                    const course = courses.find(
                                                        (item) => item._id === offering.course,
                                                    );

                                                    return (
                                                        <Stack gap={2}>
                                                            <Text size="sm" fw={600}>
                                                                {course?.courseCode ??
                                                                    "Course unavailable"}
                                                            </Text>

                                                            <Text size="xs" c="dimmed">
                                                                {course?.courseName ?? ""}
                                                            </Text>
                                                        </Stack>
                                                    );
                                                })()}
                                            </Table.Td>

                                            {/* ACADEMIC TERM */}
                                            <Table.Td style={{ verticalAlign: "middle" }}>
                                                <Text size="sm">
                                                    {terms.find(
                                                        (term) => term._id === offering.term,
                                                    )?.name ?? "—"}
                                                </Text>
                                            </Table.Td>

                                            {/* STATUS */}
                                            <Table.Td
                                                ta="center"
                                                style={{ verticalAlign: "middle" }}
                                            >
                                                <Badge
                                                    variant="light"
                                                    color={offering.isPublished ? "green" : "gray"}
                                                    radius="sm"
                                                >
                                                    {offering.isPublished ? "Published" : "Draft"}
                                                </Badge>
                                            </Table.Td>

                                            {/* ELIGIBLE MAJORS */}
                                            <Table.Td style={{ verticalAlign: "middle" }}>
                                                <Group gap={4} justify="center" wrap="wrap">
                                                    {[
                                                        ...new Set(
                                                            offering.eligibleGroups.map(
                                                                ([major]) => major,
                                                            ),
                                                        ),
                                                    ].map((major) => (
                                                        <Badge
                                                            key={major}
                                                            variant="light"
                                                            color="blue"
                                                        >
                                                            {major}
                                                        </Badge>
                                                    ))}
                                                </Group>
                                            </Table.Td>

                                            {/* SLOTS */}
                                            <Table.Td
                                                ta="center"
                                                style={{ verticalAlign: "middle" }}
                                            >
                                                <Text size="sm" fw={500}>
                                                    {offering.slots.length}
                                                </Text>
                                            </Table.Td>

                                            {/* ACTIONS */}
                                            <Table.Td
                                                ta="center"
                                                style={{ verticalAlign: "middle" }}
                                            >
                                                <Button
                                                    variant="light"
                                                    size="sm"
                                                    leftSection={<IconEye size={16} />}
                                                    onClick={() =>
                                                        navigate(
                                                            `/course-offerings/${offering._id}`,
                                                        )
                                                    }
                                                >
                                                    View details
                                                </Button>
                                            </Table.Td>
                                        </Table.Tr>
                                    ))}
                                </Table.Tbody>
                            </Table>
                        </Box>

                        {offerings.length > OFFERINGS_PER_PAGE && (
                            <Group
                                justify="center"
                                p="md"
                                style={{ borderTop: "1px solid var(--mantine-color-gray-3)" }}
                            >
                            <Text size="sm" c="dimmed">
                                Showing {showingOfferingsFrom}–{showingOfferingsTo} of {offerings.length}
                            </Text>
                                <Pagination total={totalPages} value={page} onChange={setPage} />
                            </Group>
                        )}
                    </>
                )}
            </Paper>
        </Stack>
    );
}
