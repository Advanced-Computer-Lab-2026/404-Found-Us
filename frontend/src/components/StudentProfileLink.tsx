import { UnstyledButton } from "@mantine/core";
import { Link, useLocation } from "react-router";
import type { ReactNode } from "react";

export function StudentProfileLink({
    studentId,
    children,
    directory = "advising-students",
    className,
}: {
    studentId: string;
    children: ReactNode;
    directory?: "students" | "advising-students";
    className?: string;
}) {
    const location = useLocation();
    const returnTo = `${location.pathname}${location.search}`;

    return (
        <UnstyledButton
            component={Link}
            to={`/${directory}/${encodeURIComponent(studentId)}`}
            state={{ returnTo }}
            className={className}
            onClick={(event) => event.stopPropagation()}
        >
            {children}
        </UnstyledButton>
    );
}
