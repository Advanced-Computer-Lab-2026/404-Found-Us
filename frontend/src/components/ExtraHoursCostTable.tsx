import { Table, Text } from "@mantine/core";
import type { ApprovedPaymentRequest } from "../api/payments.ts";

const money = (amount: number) =>
    `EGP ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Req 88: what an approved extra-hours request costs, course by course. Only the
 * extra hours are charged, which can be fewer than the course's credit hours.
 */
export function ExtraHoursCostTable({ request }: { request: ApprovedPaymentRequest }) {
    return (
        <Table.ScrollContainer minWidth={520} type="native">
            <Table verticalSpacing={8} horizontalSpacing="sm" aria-label="Courses and cost">
                <Table.Thead>
                    <Table.Tr>
                        <Table.Th>Course</Table.Th>
                        <Table.Th>Credit hours</Table.Th>
                        <Table.Th>Extra hours</Table.Th>
                        <Table.Th>Price per hour</Table.Th>
                        <Table.Th>Subtotal</Table.Th>
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {request.courses.map((line, index) => {
                        // Not filled in when the course has left the catalogue.
                        const course =
                            line.course && typeof line.course === "object" ? line.course : null;
                        return (
                            <Table.Tr key={course?._id ?? index}>
                                <Table.Td>
                                    <Text fz="sm" fw={600}>
                                        {course?.courseCode ?? "Unavailable course"}
                                    </Text>
                                    <Text fz="xs" c="dimmed">
                                        {[course?.courseName, line.isRepeated ? "Repeated" : "New"]
                                            .filter(Boolean)
                                            .join(" · ")}
                                    </Text>
                                </Table.Td>
                                <Table.Td>{course?.creditHours ?? "—"}</Table.Td>
                                <Table.Td>{line.hours}</Table.Td>
                                <Table.Td style={{ whiteSpace: "nowrap" }}>
                                    {money(line.pricePerHour)}
                                </Table.Td>
                                <Table.Td style={{ whiteSpace: "nowrap" }}>
                                    {money(line.subtotal)}
                                </Table.Td>
                            </Table.Tr>
                        );
                    })}
                </Table.Tbody>
                <Table.Tfoot>
                    <Table.Tr
                        style={{
                            borderTop: "2px solid var(--mantine-color-gray-3)",
                            borderBottom: 0,
                        }}
                    >
                        <Table.Th colSpan={2}>Total cost</Table.Th>
                        <Table.Th>{request.totalHours}</Table.Th>
                        <Table.Th />
                        <Table.Th style={{ whiteSpace: "nowrap" }}>
                            {money(request.totalCost)}
                        </Table.Th>
                    </Table.Tr>
                </Table.Tfoot>
            </Table>
        </Table.ScrollContainer>
    );
}
