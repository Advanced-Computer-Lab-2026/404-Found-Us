import { useEffect, type ReactNode } from "react";
import { Box, Group, Stack, Text, ThemeIcon, Paper } from "@mantine/core";
import { IconSchool } from "@tabler/icons-react";
import authArcsLight from "../assets/auth-arcs-light.svg";
import { startVisits } from "../utils/pageHistory.ts";

/** The pages before signing in: a card over the arcs, with the university around it. */
export function AuthLayout({
    children,
    onLogoDoubleClick,
}: {
    children: ReactNode;
    onLogoDoubleClick?: () => void;
}) {
    useEffect(startVisits, []);

    return (
        <Box pos="relative" mih="100vh" style={{ overflow: "hidden" }}>
            <img
                src={authArcsLight}
                alt=""
                style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    zIndex: 0,
                }}
            />

            <Group
                gap={12}
                align="center"
                pos="absolute"
                top={40}
                left={48}
                style={{ zIndex: 2, userSelect: "none" }}
                onDoubleClick={onLogoDoubleClick}
                className="auth-logo"
            >
                <ThemeIcon size={44} radius="md" color="brand">
                    <IconSchool size={20} />
                </ThemeIcon>
                <Text fz="lg" fw={600} lh={1.25}>
                    GUC Schedule
                </Text>
            </Group>

            <Stack gap={2} pos="absolute" bottom={40} left={48} style={{ zIndex: 1 }}>
                <Text fz="xs" fw={500}>
                    German University in Cairo
                </Text>
                <Text fz="xs" c="gray.8">
                    Media Engineering and Technology
                </Text>
            </Stack>

            <Text fz="xs" c="gray.8" pos="absolute" bottom={40} right={48} style={{ zIndex: 1 }}>
                © {new Date().getFullYear()} German University in Cairo
            </Text>

            <Box
                pos="relative"
                mih="100vh"
                display="flex"
                style={{ alignItems: "center", justifyContent: "center", zIndex: 1 }}
            >
                <Paper
                    p={48}
                    w={496}
                    style={{
                        boxShadow:
                            "0px 3px 10px 0px rgba(31,71,140,0.07), 0px 24px 60px -14px rgba(31,71,140,0.14)",
                    }}
                >
                    {children}
                </Paper>
            </Box>
        </Box>
    );
}
