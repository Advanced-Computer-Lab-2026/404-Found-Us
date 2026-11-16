import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Center,
    Loader,
    Paper,
    Stack,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import { IconArrowRight, IconSearch } from "@tabler/icons-react";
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

    useEffect(() => {
        async function loadStudents() {
            try {
                setLoading(true);
                setError(null);

                const data = await getAdvisingStudentsForHistory();
                setStudents(data);
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to load advising students");
            } finally {
                setLoading(false);
            }
        }

        const timer = window.setTimeout(() => void loadStudents(), 0);
        return () => window.clearTimeout(timer);
    }, []);

    const filteredStudents = students.filter((student) => {
        const query = search.toLowerCase().trim();

        if (!query) {
            return true;
        }

        return (
            student.fullName.toLowerCase().includes(query) ||
            student.studentId.toLowerCase().includes(query) ||
            student.major.toLowerCase().includes(query)
        );
    });

    function openAcademicHistory(studentId: string) {
        navigate(`/advising-history/${encodeURIComponent(studentId)}`);
    }

    if (loading) {
        return (
            <Center py={80}>
                <Stack align="center" gap="sm">
                    <Loader color="brand" />
                    <Text c="dimmed">Loading student histories…</Text>
                </Stack>
            </Center>
        );
    }

    if (error) {
        return (
            <Alert color="red" title="Unable to load academic histories">
                {error}
            </Alert>
        );
    }

    return (
        <Stack gap="lg">
            <TextInput
                aria-label="Search academic histories"
                placeholder="Search by name, student ID or major"
                leftSection={<IconSearch size={17} />}
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
                maw={520}
            />

            <Paper withBorder p={0} style={{ overflow: "hidden" }}>
                <Table.ScrollContainer minWidth={760}>
                    <Table verticalSpacing="sm" highlightOnHover>
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>Student</Table.Th>
                                <Table.Th>Major</Table.Th>
                                <Table.Th>Semester</Table.Th>
                                <Table.Th>GPA</Table.Th>
                                <Table.Th>Completed hours</Table.Th>
                                <Table.Th />
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {filteredStudents.map((student) => (
                                <Table.Tr key={student.studentId}>
                                    <Table.Td>
                                        <Text fw={650}>{student.fullName}</Text>
                                        <Text size="xs" c="dimmed">{student.studentId}</Text>
                                    </Table.Td>
                                    <Table.Td><Badge variant="light">{student.major}</Badge></Table.Td>
                                    <Table.Td>{student.currentSemester}</Table.Td>
                                    <Table.Td>{student.gpa?.toFixed(2) ?? "—"}</Table.Td>
                                    <Table.Td>{student.completedHours ?? "—"}</Table.Td>
                                    <Table.Td>
                                        <Button
                                            size="compact-sm"
                                            variant="subtle"
                                            rightSection={<IconArrowRight size={15} />}
                                            onClick={() => openAcademicHistory(student.studentId)}
                                        >
                                            View history
                                        </Button>
                                    </Table.Td>
                                </Table.Tr>
                            ))}
                        </Table.Tbody>
                    </Table>
                </Table.ScrollContainer>

                {filteredStudents.length === 0 && (
                    <Stack align="center" gap={4} p={42}>
                        <Text fw={650}>No matching students</Text>
                        <Text size="sm" c="dimmed">Try a different name, ID or major.</Text>
                    </Stack>
                )}
            </Paper>
        </Stack>
    );
}
