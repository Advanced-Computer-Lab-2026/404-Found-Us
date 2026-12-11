import { z } from "zod";

const schema = z.object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().int().positive().default(5001),
    MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
    SESSION_SECRET: z.string().min(1, "SESSION_SECRET is required"),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().positive().optional(),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    SMTP_FROM: z.string().min(1).optional(),
    MAIL_TEST_DOMAIN: z.string().min(1).optional(),
    MAIL_TEST_TO: z.email().optional(),
    CLIENT_URL: z.url().optional(),
    SESSION_COOKIE_DOMAIN: z.string().min(1).optional(),
    FORMS_URL: z.url().optional(),
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    GOOGLE_REDIRECT_URI: z.url().optional(),
    CALENDAR_TOKEN_KEY: z.string().min(1).optional(),
    PAYMOB_SECRET_KEY: z.string().optional(),
    PAYMOB_API_KEY: z.string().optional(),
    PAYMOB_PUBLIC_KEY: z.string().optional(),
    PAYMOB_INTEGRATION_ID: z.coerce.number().int().positive().optional(),
    PAYMOB_HMAC_SECRET: z.string().optional(),
    PAYMOB_NOTIFICATION_URL: z.url().optional(),
});

function loadEnv() {
    const result = schema.safeParse(process.env);

    if (!result.success) {
        const issues = result.error.issues
            .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
            .join("\n");
        throw new Error(`Invalid environment configuration:\n${issues}`);
    }

    return result.data;
}

export type Env = z.infer<typeof schema>;

export const env: Env = loadEnv();
