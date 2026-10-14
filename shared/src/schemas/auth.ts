import { z } from "zod";

export const PASSWORD_REQUIREMENTS =
    "At least 8 characters, with an uppercase letter, a lowercase letter, and a number.";

export const passwordSchema = z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be at most 72 characters")
    .regex(/[a-z]/, "Password must contain a lowercase letter")
    .regex(/[A-Z]/, "Password must contain an uppercase letter")
    .regex(/\d/, "Password must contain a number");

export const loginSchema = z.object({
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(1),
});

export const forgotPasswordRequestSchema = z.object({
    email: z.string().trim().toLowerCase().email(),
});

export const forgotPasswordVerifySchema = z.object({
    email: z.string().trim().toLowerCase().email(),
    otp: z.string().regex(/^\d{6}$/),
    newPassword: passwordSchema,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordRequestInput = z.infer<typeof forgotPasswordRequestSchema>;
export type ForgotPasswordVerifyInput = z.infer<typeof forgotPasswordVerifySchema>;
