import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import {
    Alert,
    Anchor,
    Box,
    Button,
    Group,
    Paper,
    PasswordInput,
    Stack,
    Text,
    TextInput,
    ThemeIcon,
} from "@mantine/core";
import { IconKey, IconLock, IconMail } from "@tabler/icons-react";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { requestPasswordReset, verifyPasswordReset } from "../api/auth.ts";
import { ApiError } from "../api/client.ts";

export function ForgotPasswordPage() {
    const navigate = useNavigate();
    const [step, setStep] = useState<"request" | "verify">("request");
    const [email, setEmail] = useState("");
    const [otp, setOtp] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [info, setInfo] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    async function handleRequest(e: FormEvent) {
        e.preventDefault();
        setError(null);
        setIsSubmitting(true);
        try {
            const res = await requestPasswordReset({ email });
            setInfo(res.message);
            setStep("verify");
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Something went wrong");
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleVerify(e: FormEvent) {
        e.preventDefault();
        setError(null);
        setIsSubmitting(true);
        try {
            await verifyPasswordReset({ email, otp, newPassword });
            navigate("/login", { replace: true });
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
                <Box
                    component="form"
                    onSubmit={step === "request" ? handleRequest : handleVerify}
                >
                    <Stack gap={24}>
                        <Stack gap={16}>
                            <ThemeIcon size={52} radius="lg" color="brand" variant="light">
                                <IconKey size={24} />
                            </ThemeIcon>
                            <Stack gap={6}>
                                <Text fz={28} fw={600} lh={1.2}>
                                    Reset password
                                </Text>
                                <Text fz={13} c="dimmed" lh={1.45}>
                                    {step === "request"
                                        ? "Enter your GUC email and we'll send you a 6-digit code."
                                        : `Enter the code sent to ${email} and choose a new password.`}
                                </Text>
                            </Stack>
                        </Stack>

                        {error && (
                            <Alert color="red" radius="md">
                                {error}
                            </Alert>
                        )}
                        {info && step === "verify" && !error && (
                            <Alert color="brand" radius="md">
                                {info}
                            </Alert>
                        )}

                        {step === "request" ? (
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
                        ) : (
                            <Stack gap={16}>
                                <TextInput
                                    label="6-digit code"
                                    inputMode="numeric"
                                    maxLength={6}
                                    placeholder="123456"
                                    value={otp}
                                    onChange={(e) => setOtp(e.currentTarget.value)}
                                    leftSection={<IconKey size={18} />}
                                    size="md"
                                    required
                                    withAsterisk={false}
                                />
                                <PasswordInput
                                    label="New password"
                                    description="At least 8 characters."
                                    placeholder="New password"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.currentTarget.value)}
                                    leftSection={<IconLock size={18} />}
                                    size="md"
                                    required
                                    withAsterisk={false}
                                />
                            </Stack>
                        )}

                        <Button type="submit" fullWidth h={40} loading={isSubmitting}>
                            {step === "request" ? "Send code" : "Reset password"}
                        </Button>

                        <Group justify="center">
                            <Anchor component={Link} to="/login" fz={13} fw={500}>
                                Back to sign in
                            </Anchor>
                        </Group>
                    </Stack>
                </Box>
            </Paper>
        </AuthLayout>
    );
}
