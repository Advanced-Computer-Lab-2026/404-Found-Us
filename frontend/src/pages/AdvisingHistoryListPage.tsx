import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Badge, Table, Text, TextInput, VisuallyHidden } from "@mantine/core";
import { IconArrowRight, IconSearch } from "@tabler/icons-react";
import { getAdvisingStudentsForHistory } from "../api/advisors";
import {
    EmptyState,
    ErrorState,
    FilterPanel,
    LoadingState,
    PageStack,
    Panel,
    RowAction,
    TableFrame,
} from "../components/ui/index.tsx";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";
import { StudentProfileLink } from "../components/StudentProfileLink.tsx";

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
    const pagination = useListPagination(filteredStudents, search);

    function openAcademicHistory(studentId: string) {
        navigate(`/advising-history/${encodeURIComponent(studentId)}`);
    }

    return (
        <PageStack>
            <FilterPanel active={search !== ""} onClear={() => setSearch("")}>
                <TextInput
                    aria-label="Search academic histories"
                    placeholder="Search by name, student ID or major"
                    leftSection={<IconSearch size={16} />}
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                />
            </FilterPanel>

            <Panel
                flush
                title="Students"
                description={
                    loading || error
                        ? undefined
                        : `${filteredStudents.length} ${filteredStudents.length === 1 ? "student" : "students"}`
                }
            >
                {loading ? (
                    <LoadingState label="Loading student histories…" />
                ) : error ? (
                    <ErrorState message={`Unable to load academic histories. ${error}`} />
                ) : filteredStudents.length === 0 ? (
                    <EmptyState
                        title="No matching students"
                        description="Try a different name, ID or major."
                    />
                ) : (
                    <>
                    <TableFrame>
                        <Table highlightOnHover miw={720}>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th pl={20}>Student</Table.Th>
                                    <Table.Th>Major</Table.Th>
                                    <Table.Th>Semester</Table.Th>
                                    <Table.Th ta="right">GPA</Table.Th>
                                    <Table.Th ta="right">Completed hours</Table.Th>
                                    <Table.Th className="ui-actions-cell" pr={20}>
                                        <VisuallyHidden>Action</VisuallyHidden>
                                    </Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {pagination.items.map((student) => (
                                    <Table.Tr key={student.studentId}>
                                        <Table.Td pl={20}>
                                            <StudentProfileLink studentId={student.studentId}>
                                            <Text fw={600} fz={14}>
                                                {student.fullName}
                                            </Text>
                                            <Text fz={13} c="dimmed" className="ui-nowrap">
                                                {student.studentId}
                                            </Text>
                                            </StudentProfileLink>
                                        </Table.Td>
                                        <Table.Td>
                                            <Badge variant="light" color="gray">
                                                {student.major}
                                            </Badge>
                                        </Table.Td>
                                        <Table.Td>{student.currentSemester}</Table.Td>
                                        <Table.Td ta="right">
                                            {student.gpa?.toFixed(2) ?? "—"}
                                        </Table.Td>
                                        <Table.Td ta="right">
                                            {student.completedHours ?? "—"}
                                        </Table.Td>
                                        <Table.Td className="ui-actions-cell" pr={20}>
                                            <RowAction
                                                rightSection={<IconArrowRight size={14} />}
                                                onClick={() =>
                                                    openAcademicHistory(student.studentId)
                                                }
                                            >
                                                View history
                                            </RowAction>
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </TableFrame>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                    </>
                )}
            </Panel>
        </PageStack>
    );
}
