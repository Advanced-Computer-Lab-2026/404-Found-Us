import { Anchor, Breadcrumbs, Group, Select, Text } from "@mantine/core";
import { Link, useLocation, useNavigate } from "react-router";

const destinations = [
    { value: "/profile", label: "Dashboard" },
    { value: "/bachelor-topics", label: "Bachelor topics" },
    { value: "/advisors", label: "Advisors" },
    { value: "/advisor-assignments", label: "Advisor assignments" },
    { value: "/students", label: "Student directory" },
    { value: "/schedule", label: "Schedules" },
    { value: "/swap-requests", label: "Swap requests" },
    { value: "/slot-change-review", label: "Slot-change requests" },
    { value: "/extra-hours-requests", label: "Extra-hours requests" },
    { value: "/schedule-templates", label: "Schedule templates" },
    { value: "/pending-work", label: "Pending work" },
    { value: "/notifications", label: "Notifications" },
    { value: "/advising-history", label: "Advising history" },
    { value: "/schedule-history", label: "Schedule history" },
    { value: "/financial-records", label: "Financial records" },
    { value: "/removal-requests", label: "Removal requests" },
];

export function CoordinatorNavigation() {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const current = destinations.find(
        (item) => pathname === item.value || pathname.startsWith(`${item.value}/`),
    );
    return (
        <Group
            component="nav"
            aria-label="Coordinator navigation"
            className="coordinator-navigation"
            justify="space-between"
        >
            <Breadcrumbs separator="/" fz={12}>
                <Anchor component={Link} to="/profile" fz={12}>
                    Coordinator portal
                </Anchor>
                <Text fz={12} c="dimmed">
                    {current?.label ?? "Student workspace"}
                </Text>
                {current && pathname !== current.value && (
                    <Text fz={12} c="dimmed">
                        Details
                    </Text>
                )}
            </Breadcrumbs>
            <Select
                className="coordinator-mobile-navigation"
                aria-label="Go to coordinator page"
                placeholder="Go to page"
                data={destinations}
                value={current?.value ?? null}
                allowDeselect={false}
                searchable
                onChange={(value) => {
                    if (value) navigate(value);
                }}
            />
        </Group>
    );
}
