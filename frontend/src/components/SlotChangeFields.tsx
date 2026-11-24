import { Alert, Stack, Text } from "@mantine/core";
import {
    formatSlot,
    type SlotChangeRequest,
    type StaffSlotChangeRequest,
} from "../api/slotChanges.ts";
import { formatDateTime } from "../utils/format.ts";
import { statusColor } from "../utils/status.ts";
import { StatusBadge } from "./ui/StatusBadge.tsx";

/** One slot-change request in full. Staff also see whose it is; the student knows. */
export function SlotChangeFields({
    request,
    staff = false,
}: {
    request: SlotChangeRequest | StaffSlotChangeRequest;
    staff?: boolean;
}) {
    const people = staff && "student" in request ? request : null;

    return (
        <>
            <StatusBadge status={request.status} w="fit-content" />
            {people && (
                <>
                    <Text>
                        <b>Student:</b> {people.student?.fullName ?? "Student"} (
                        {people.student?.studentId ?? people.student?.email})
                    </Text>
                    <Text>
                        <b>Advisor:</b> {people.advisor?.fullName ?? "Not assigned"}
                    </Text>
                </>
            )}
            <Text>
                <b>Course:</b> {request.courseCode} {request.courseName}
            </Text>
            <Text>
                <b>Component:</b> {request.sessionType}
            </Text>
            <Text>
                <b>Current slot:</b> {formatSlot(request.currentSlot)}
            </Text>
            <Text>
                <b>{staff ? "Student note" : "Your note"}:</b> {request.note ?? "None"}
            </Text>
            <Text>
                <b>Submitted:</b> {formatDateTime(request.createdAt)}
            </Text>
            {request.withdrawnAt && (
                <Text>
                    <b>Withdrawn:</b> {formatDateTime(request.withdrawnAt)}
                </Text>
            )}
            {request.response && (
                <Alert
                    color={statusColor(request.status)}
                    title={staff ? "Response" : "Advisor response"}
                >
                    <Stack gap={4}>
                        {request.response.message && (
                            <Text fz="sm">{request.response.message}</Text>
                        )}
                        {request.response.replacementSlot && (
                            <Text fz="sm">
                                Replacement slot: {formatSlot(request.response.replacementSlot)}
                            </Text>
                        )}
                    </Stack>
                </Alert>
            )}
        </>
    );
}
