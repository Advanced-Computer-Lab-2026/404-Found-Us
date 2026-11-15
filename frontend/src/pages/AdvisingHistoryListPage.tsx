import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Center,
    Group,
    Loader,
    Paper,
    Stack,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import { IconArrowUpRight, IconSearch } from "@tabler/icons-react";
import { getAdvisingStudentsForHistory } from "../api/advisors";

interface AdvisingStudent {
    studentId: string;
    fullName: string;
    major: string;
    currentSemester: number;
    gpa: number | null;
    completedHours: number | null;
}

export function AdvisingHistoryListPage() {
    const navigate = useNavigate();
    const [students, setStudents] = useState<AdvisingStudent[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(null);
        getAdvisingStudentsForHistory()
            .then((data) => {
                if (!cancelled) setStudents(data);
            })
            .catch((err) => {
                if (!cancelled)
                    setError(
                        err instanceof Error ? err.message : "Failed to load advising students",
                    );
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [attempt]);

    const query = search.toLowerCase().trim();
    const filtered = students.filter((student) =>
        `${student.fullName} ${student.studentId} ${student.major}`.toLowerCase().includes(query),
    );
    return (
        <Paper withBorder p="lg" radius="lg">
            <Stack gap={20}>
                <Group justify="space-between">
                    <Group gap={10}>
                        <Text fw={700} fz={19}>
                            Academic history
                        </Text>
                        <Badge variant="light">{filtered.length} students</Badge>
                    </Group>
                    <Text fz={13} c="dimmed">
                        Select a student to view their advising record.
                    </Text>
                </Group>
                <TextInput
                    aria-label="Search advising history"
                    placeholder="Search by name, ID, or major"
                    leftSection={<IconSearch size={17} />}
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                />
                {error && (
                    <Alert color="red">
                        {error}
                        <Button variant="subtle" onClick={() => setAttempt((value) => value + 1)}>
                            Try again
                        </Button>
                    </Alert>
                )}
                {loading ? (
                    <Center py={48}>
                        <Loader aria-label="Loading advising history" />
                    </Center>
                ) : (
                    !error &&
                    (filtered.length ? (
                        <Table.ScrollContainer minWidth={760}>
                            <Table highlightOnHover>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Student</Table.Th>
                                        <Table.Th>ID</Table.Th>
                                        <Table.Th>Major</Table.Th>
                                        <Table.Th>Semester</Table.Th>
                                        <Table.Th>GPA</Table.Th>
                                        <Table.Th>Completed hours</Table.Th>
                                        <Table.Th>Actions</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {filtered.map((student) => (
                                        <Table.Tr key={student.studentId}>
                                            <Table.Td fw={600}>{student.fullName}</Table.Td>
                                            <Table.Td>{student.studentId}</Table.Td>
                                            <Table.Td>{student.major}</Table.Td>
                                            <Table.Td>{student.currentSemester}</Table.Td>
                                            <Table.Td>{student.gpa ?? "—"}</Table.Td>
                                            <Table.Td>{student.completedHours ?? "—"}</Table.Td>
                                            <Table.Td>
                                                <Button
                                                    variant="light"
                                                    size="xs"
                                                    aria-label={`View academic history for ${student.fullName}`}
                                                    rightSection={<IconArrowUpRight size={14} />}
                                                    onClick={() =>
                                                        navigate(
                                                            `/advising-history/${encodeURIComponent(student.studentId)}`,
                                                        )
                                                    }
                                                >
                                                    View history
                                                </Button>
                                            </Table.Td>
                                        </Table.Tr>
                                    ))}
                                </Table.Tbody>
                            </Table>
                        </Table.ScrollContainer>
                    ) : (
                        <Center py={48}>
                            <Stack align="center" gap={8}>
                                <Text fw={600}>No advising students found</Text>
                                <Text fz={13} c="dimmed">
                                    {query
                                        ? "Try another name, student ID, or major."
                                        : "Advising student records will appear here."}
                                </Text>
                                {query && (
                                    <Button variant="subtle" onClick={() => setSearch("")}>
                                        Clear search
                                    </Button>
                                )}
                            </Stack>
                        </Center>
                    ))
                )}
            </Stack>
        </Paper>
    );
}
