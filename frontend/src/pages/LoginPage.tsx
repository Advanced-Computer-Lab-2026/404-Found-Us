import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import {
    Alert,
    Anchor,
    Box,
    Button,
    Group,
    Modal,
    Paper,
    PasswordInput,
    Stack,
    Text,
    TextInput,
    ThemeIcon,
} from "@mantine/core";
import { IconLock, IconMail } from "@tabler/icons-react";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";

const DEV_TEST_PASSWORD = "Password123!";

const DEV_TEST_ACCOUNTS = [
    { email: "admin@guc.edu.eg", role: "Administrator" },
    { email: "coordinator@guc.edu.eg", role: "Coordinator" },
    { email: "advisor1@guc.edu.eg", role: "Advisor" },
    { email: "advising1@student.guc.edu.eg", role: "Advising Student" },
    { email: "normal1@student.guc.edu.eg", role: "Normal Student" },
    { email: "inactive1@student.guc.edu.eg", role: "Normal Student (inactive)" },
];

export function LoginPage() {
    const { login } = useAuth();
    const navigate = useNavigate();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showTestAccounts, setShowTestAccounts] = useState(false);

    function fillTestAccount(accountEmail: string) {
        setEmail(accountEmail);
        setPassword(DEV_TEST_PASSWORD);
        setShowTestAccounts(false);
    }

    async function handleSubmit(e: FormEvent) {
        e.preventDefault();
        setError(null);
        setIsSubmitting(true);
        try {
            await login({ email, password });
            navigate("/profile");
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Something went wrong");
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <AuthLayout>
            <Paper
                radius="xl"
                p={48}
                w={496}
                style={{
                    boxShadow:
                        "0px 3px 10px 0px rgba(31,71,140,0.07), 0px 24px 60px -14px rgba(31,71,140,0.14)",
                }}
            >
                <Box component="form" onSubmit={handleSubmit}>
                    <Stack gap={24}>
                        <Stack gap={16}>
                            <ThemeIcon
                                size={52}
                                radius="lg"
                                color="brand"
                                variant="light"
                                onDoubleClick={() =>
                                    import.meta.env.DEV && setShowTestAccounts(true)
                                }
                            >
                                <IconLock size={24} />
                            </ThemeIcon>
                            <Stack gap={6}>
                                <Text fz={28} fw={600} lh={1.2}>
                                    Welcome back
                                </Text>
                                <Text fz={13} c="dimmed" lh={1.45}>
                                    Sign in with your GUC email and password.
                                </Text>
                            </Stack>
                        </Stack>

                        {error && (
                            <Alert color="red" radius="md">
                                {error}
                            </Alert>
                        )}

                        <Stack gap={16}>
                            <TextInput
                                label="GUC email"
                                type="email"
                                placeholder="you@student.guc.edu.eg"
                                value={email}
                                onChange={(e) => setEmail(e.currentTarget.value)}
                                leftSection={<IconMail size={18} />}
                                size="md"
                                required
                                withAsterisk={false}
                            />
                            <PasswordInput
                                label="Password"
                                placeholder="Your password"
                                value={password}
                                onChange={(e) => setPassword(e.currentTarget.value)}
                                leftSection={<IconLock size={18} />}
                                size="md"
                                withAsterisk={false}
                                required
                            />
                            <Group justify="flex-end">
                                <Anchor component={Link} to="/forgot-password" fz={13} fw={500}>
                                    Forgot password?
                                </Anchor>
                            </Group>
                        </Stack>

                        <Button type="submit" fullWidth h={40} loading={isSubmitting}>
                            Sign in
                        </Button>

                        <Group
                            gap={10}
                            align="flex-start"
                            wrap="nowrap"
                            bg="gray.0"
                            p={12}
                            style={{ borderRadius: 12 }}
                        >
                            <IconLock size={16} color="var(--mantine-color-gray-7)" />
                            <Text fz={12} c="gray.6" lh={1.35}>
                                Accounts are issued by the university. If you can&rsquo;t sign in,
                                contact your administrator.
                            </Text>
                        </Group>
                    </Stack>
                </Box>
            </Paper>
            <Modal
                opened={showTestAccounts}
                onClose={() => setShowTestAccounts(false)}
                title="Test accounts"
                centered
                radius="lg"
            >
                <Stack gap={8}>
                    {DEV_TEST_ACCOUNTS.map((account) => (
                        <Button
                            key={account.email}
                            variant="default"
                            fullWidth
                            h="auto"
                            py={10}
                            justify="flex-start"
                            onClick={() => fillTestAccount(account.email)}
                        >
                            <Stack gap={2} align="flex-start">
                                <Text fz={14} fw={500}>
                                    {account.email}
                                </Text>
                                <Text fz={12} c="dimmed">
                                    {account.role}
                                </Text>
                            </Stack>
                        </Button>
                    ))}
                </Stack>
            </Modal>
        </AuthLayout>
    );
}
