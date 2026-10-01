import { randomInt } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { User } from "../models/User.js";
import { validate } from "../middleware/validate.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { hashSecret, verifySecret } from "../utils/hash.js";
import { sendOtpEmail } from "../utils/mailer.js";

export const authRouter = Router();

const OTP_TTL_MS = 10 * 60 * 1000;

const loginSchema = z.object({
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(1),
});

authRouter.post("/login", validate({ body: loginSchema }), async (req, res) => {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select("+password");
    if (!user || !(await verifySecret(password, user.password))) {
        return res.status(401).json({ error: "Invalid email or password" });
    }

    if (!user.isActive) {
        return res.status(403).json({ error: "Account is inactive" });
    }

    req.session.regenerate((err) => {
        if (err) throw err;
        req.session.userId = user._id.toString();
        req.session.save((saveErr) => {
            if (saveErr) throw saveErr;
            res.json({
                message: "Logged in",
                user: { id: user._id, fullName: user.fullName, email: user.email, role: user.role },
            });
        });
    });
});

authRouter.post("/logout", requireAuth, (req, res) => {
    req.session.destroy(() => {
        res.clearCookie("sid");
        res.json({ message: "Logged out" });
    });
});

const forgotPasswordRequestSchema = z.object({
    email: z.string().trim().toLowerCase().email(),
});

authRouter.post(
    "/forgot-password/request",
    validate({ body: forgotPasswordRequestSchema }),
    async (req, res) => {
        const { email } = req.body;

        const user = await User.findOne({ email });
        if (user) {
            const otp = randomInt(100000, 1000000).toString();
            user.passwordResetOtpHash = await hashSecret(otp);
            user.passwordResetOtpExpiresAt = new Date(Date.now() + OTP_TTL_MS);
            // password wasn't selected/loaded above, so skip re-validating it (and every
            // other untouched path) — only the two fields actually changed need validation.
            await user.save({ validateModifiedOnly: true });
            await sendOtpEmail(user.email, otp);
        }

        res.json({ message: "If that email exists, an OTP has been sent." });
    },
);

const forgotPasswordVerifySchema = z.object({
    email: z.string().trim().toLowerCase().email(),
    otp: z.string().regex(/^\d{6}$/),
    newPassword: z.string().min(8),
});

authRouter.post(
    "/forgot-password/verify",
    validate({ body: forgotPasswordVerifySchema }),
    async (req, res) => {
        const { email, otp, newPassword } = req.body;

        const user = await User.findOne({ email }).select(
            "+passwordResetOtpHash +passwordResetOtpExpiresAt",
        );

        const invalid =
            !user ||
            !user.passwordResetOtpHash ||
            !user.passwordResetOtpExpiresAt ||
            user.passwordResetOtpExpiresAt.getTime() < Date.now() ||
            !(await verifySecret(otp, user.passwordResetOtpHash));

        if (invalid) {
            return res.status(400).json({ error: "Invalid or expired OTP" });
        }

        user.password = await hashSecret(newPassword);
        user.passwordResetOtpHash = undefined;
        user.passwordResetOtpExpiresAt = undefined;
        await user.save();

        res.json({ message: "Password updated" });
    },
);
