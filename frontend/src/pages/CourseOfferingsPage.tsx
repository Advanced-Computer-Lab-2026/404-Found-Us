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
    Container,
    Divider,
    ActionIcon,
    Tooltip,
} from "@mantine/core";
import {
    IconPlus,
    IconEye,
    IconRefresh,
    IconBook,
} from "@tabler/icons-react";
import { getOfferings, type CourseOffering } from "../api/offerings";
import { useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader";

export default function CourseOfferingsPage() {
    const navigate = useNavigate();

    const [offerings, setOfferings] = useState<CourseOffering[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isPublishedOnly, setIsPublishedOnly] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let isCurrent = true;

        const loadOfferings = async () => {
            try {
                setError(null);

                const data = await getOfferings(
    isPublishedOnly ? { isPublished: true } : undefined
);

                if (isCurrent) {
                    setOfferings(data);
                }
            } catch (err: unknown) {
                if (isCurrent) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load course offerings",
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
    }, [isPublishedOnly, refreshKey]);

    const refreshOfferings = () => {
        setLoading(true);
        setRefreshKey((key) => key + 1);
    };

    /* -------------------- LOADING -------------------- */

    if (loading) {
        return (
            <Container size="xl" py="md">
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
            </Container>
        );
    }

    /* -------------------- ERROR -------------------- */

    if (error) {
        return (
            <Container size="100%"
    px="md"
    py="md"
    style={{ maxWidth: "none" }}>
                <Stack gap="lg">
                    <Group
                        justify="space-between"
                        align="flex-end"
                    >
                        <AppHeader
                            title="Course Offerings"
                            subtitle="Manage course offerings and their lecture, tutorial, and lab slots"
                        />

                        <Button
                            leftSection={<IconPlus size={17} />}
                            onClick={() =>
                                navigate("/course-offerings/new")
                            }
                            radius="md"
                        >
                            Create Offering
                        </Button>
                    </Group>

                    <Alert
                        color="red"
                        title="Unable to load course offerings"
                    >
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
            </Container>
        );
    }

    /* -------------------- MAIN PAGE -------------------- */

    return (
        <Container size="100%"
    px="md"
    py="md"
    style={{ maxWidth: "none" }}>
            <Stack gap="md">

                {/* PAGE HEADER */}
                <Group
                    justify="space-between"
                    align="flex-end"
                    wrap="nowrap"
                >
                    <Box>
                        <AppHeader
                            title="Course Offerings"
                            subtitle="Manage course offerings and their lecture, tutorial, and lab slots"
                        />
                    </Box>

                    <Button
                        leftSection={<IconPlus size={17} />}
                        onClick={() =>
                            navigate("/course-offerings/new")
                        }
                        radius="md"
                        style={{
                            flexShrink: 0,
                        }}
                    >
                        Create Offering
                    </Button>
                </Group>

                {/* FILTER TOOLBAR */}
                <Paper
                    withBorder
                    radius="lg"
                    px="lg"
                    py="md"
                >
                    <Group
                        justify="space-between"
                        align="center"
                        wrap="nowrap"
                    >
                        <Group
                            gap="lg"
                            wrap="nowrap"
                        >
                            <Box>
                                <Text
                                    size="sm"
                                    fw={600}
                                >
                                    Course offerings
                                </Text>

                                <Text
                                    size="xs"
                                    c="dimmed"
                                >
                                    {offerings.length}{" "}
                                    {offerings.length === 1
                                        ? "offering"
                                        : "offerings"}{" "}
                                    found
                                </Text>
                            </Box>

                            <Divider orientation="vertical" />

                            <Checkbox
                                label="Published only"
                                checked={isPublishedOnly}
                                onChange={(event) => {
                                    setLoading(true);
                                    setIsPublishedOnly(
                                        event.currentTarget.checked,
                                    );
                                }}
                            />
                        </Group>

                        <Tooltip label="Refresh offerings">
                            <ActionIcon
                                variant="subtle"
                                size="lg"
                                onClick={refreshOfferings}
                                aria-label="Refresh offerings"
                            >
                                <IconRefresh size={18} />
                            </ActionIcon>
                        </Tooltip>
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
                            <Stack
                                align="center"
                                gap="sm"
                                maw={420}
                                ta="center"
                            >
                                <Box
                                    style={{
                                        width: 48,
                                        height: 48,
                                        borderRadius: 14,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        background:
                                            "var(--mantine-color-gray-1)",
                                    }}
                                >
                                    <IconBook
                                        size={24}
                                        stroke={1.5}
                                        color="var(--mantine-color-gray-6)"
                                    />
                                </Box>

                                <Text
                                    fw={600}
                                    size="lg"
                                >
                                    No course offerings found
                                </Text>

                                <Text
                                    size="sm"
                                    c="dimmed"
                                >
                                    {isPublishedOnly
                                        ? "There are no published offerings for the current term."
                                        : "Create a course offering to start managing its scheduled slots."}
                                </Text>

                                {!isPublishedOnly && (
                                    <Button
                                        mt="sm"
                                        leftSection={
                                            <IconPlus size={16} />
                                        }
                                        onClick={() =>
                                            navigate(
                                                "/course-offerings/new",
                                            )
                                        }
                                        radius="md"
                                    >
                                        Create Offering
                                    </Button>
                                )}
                            </Stack>
                        </Box>
                    ) : (
                        /* TABLE */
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
                                    minWidth: 760,
                                    tableLayout: "fixed",
                                }}
                            >
                                <colgroup>
                                    <col
                                        style={{
                                            width: "38%",
                                        }}
                                    />

                                    <col
                                        style={{
                                            width: "18%",
                                        }}
                                    />

                                    <col
                                        style={{
                                            width: "16%",
                                        }}
                                    />

                                    <col
                                        style={{
                                            width: "28%",
                                        }}
                                    />
                                </colgroup>

                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>
                                            Course
                                        </Table.Th>

                                        <Table.Th>
                                            Status
                                        </Table.Th>

                                        <Table.Th>
                                            Slots
                                        </Table.Th>

                                        <Table.Th ta="right">
                                            Actions
                                        </Table.Th>
                                    </Table.Tr>
                                </Table.Thead>

                                <Table.Tbody>
                                    {offerings.map(
                                        (offering) => (
                                            <Table.Tr
                                                key={
                                                    offering._id
                                                }
                                            >
                                                {/* COURSE */}
                                                <Table.Td>
                                                    <Stack
                                                        gap={2}
                                                    >
                                                        <Text
                                                            size="sm"
                                                            fw={600}
                                                        >
                                                            Course
                                                        </Text>

                                                        <Text
                                                            size="xs"
                                                            c="dimmed"
                                                            ff="monospace"
                                                            style={{
                                                                overflow:
                                                                    "hidden",
                                                                textOverflow:
                                                                    "ellipsis",
                                                                whiteSpace:
                                                                    "nowrap",
                                                            }}
                                                        >
                                                            {
                                                                offering.course
                                                            }
                                                        </Text>
                                                    </Stack>
                                                </Table.Td>

                                                {/* STATUS */}
                                                <Table.Td>
                                                    <Badge
                                                        variant="light"
                                                        color={
                                                            offering.isPublished
                                                                ? "green"
                                                                : "gray"
                                                        }
                                                        radius="sm"
                                                    >
                                                        {offering.isPublished
                                                            ? "Published"
                                                            : "Draft"}
                                                    </Badge>
                                                </Table.Td>

                                                {/* SLOTS */}
                                                <Table.Td>
                                                    <Text
                                                        size="sm"
                                                        fw={500}
                                                    >
                                                        {
                                                            offering
                                                                .slots
                                                                .length
                                                        }
                                                    </Text>

                                                    <Text
                                                        size="xs"
                                                        c="dimmed"
                                                    >
                                                        {offering
                                                            .slots
                                                            .length ===
                                                        1
                                                            ? "scheduled slot"
                                                            : "scheduled slots"}
                                                    </Text>
                                                </Table.Td>

                                                {/* ACTIONS */}
                                                <Table.Td ta="right">
                                                    <Button
                                                        variant="light"
                                                        size="sm"
                                                        leftSection={
                                                            <IconEye
                                                                size={
                                                                    16
                                                                }
                                                            />
                                                        }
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
                                        ),
                                    )}
                                </Table.Tbody>
                            </Table>
                        </Box>
                    )}
                </Paper>
            </Stack>
        </Container>
    );
}