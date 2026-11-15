import type { ReactNode } from "react";
import { Box, Group, Stack, Text, ThemeIcon } from "@mantine/core";
import { IconSchool, IconInfoCircle } from "@tabler/icons-react";
import authArcsLight from "../assets/auth-arcs-light.svg";

export function AuthLayout({ children }: { children: ReactNode }) {
    return (
        <Box className="auth-shell" pos="relative" mih="100vh" style={{ overflow: "hidden" }}>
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
                className="auth-brand"
                gap={12}
                align="center"
                pos="absolute"
                top={40}
                left={48}
                style={{ zIndex: 1 }}
            >
                <ThemeIcon size={44} radius="md" color="brand">
                    <IconSchool size={20} />
                </ThemeIcon>
                <Text fz={20} fw={600} lh={1.25}>
                    GUC Schedule
                </Text>
            </Group>

            <Group
                className="auth-help"
                gap={6}
                align="center"
                pos="absolute"
                top={48}
                right={48}
                style={{ zIndex: 1 }}
            >
                <IconInfoCircle size={16} color="var(--mantine-color-gray-6)" />
                <Text fz={13} fw={500} c="gray.6">
                    Need help?
                </Text>
            </Group>

            <Stack
                className="auth-footer"
                gap={2}
                pos="absolute"
                bottom={40}
                left={48}
                style={{ zIndex: 1 }}
            >
                <Text fz={13} fw={500}>
                    German University in Cairo
                </Text>
                <Text fz={12} c="gray.6">
                    Media Engineering and Technology
                </Text>
            </Stack>

            <Text
                className="auth-copyright"
                fz={12}
                c="gray.6"
                pos="absolute"
                bottom={40}
                right={48}
                style={{ zIndex: 1 }}
            >
                © {new Date().getFullYear()} German University in Cairo
            </Text>

            <Box
                className="auth-content"
                pos="relative"
                mih="100vh"
                display="flex"
                style={{ alignItems: "center", justifyContent: "center", zIndex: 1 }}
            >
                {children}
            </Box>
        </Box>
    );
}
