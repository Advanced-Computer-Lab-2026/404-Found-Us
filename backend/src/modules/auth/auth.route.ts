import { randomInt } from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import {
    loginSchema,
    forgotPasswordRequestSchema,
    forgotPasswordVerifySchema,
} from "@404-found-us/shared";
import { User } from "../users/User.js";
import { OtpCode } from "./OtpCode.js";
import { validate } from "../../middleware/validate.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { hashSecret, verifySecret } from "../../utils/hash.js";
import { sendOtpEmail } from "../../utils/mailer.js";

export const authRouter = Router();

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

authRouter.post("/login", validate({ body: loginSchema }), async (req, res, next) => {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select("+password");
    if (!user || !(await verifySecret(password, user.password))) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
    }

    if (!user.isActive) {
        res.status(403).json({ error: "Account is inactive" });
        return;
    }

    req.session.regenerate((err) => {
        if (err) return next(err);
        req.session.userId = user._id.toString();
        req.session.save((saveErr) => {
            if (saveErr) return next(saveErr);
            res.json({
                message: "Logged in",
                user: { id: user._id, fullName: user.fullName, email: user.email, role: user.role },
            });
        });
    });
});

authRouter.post("/logout", requireAuth, (req, res, next) => {
    // Clearing a cookie needs the same domain it was set with.
    const { domain } = req.session.cookie;
    req.session.destroy((err) => {
        if (err) return next(err);
        res.clearCookie("sid", { domain });
        res.json({ message: "Logged out" });
    });
});

authRouter.post(
    "/forgot-password/request",
    validate({ body: forgotPasswordRequestSchema }),
    async (req, res) => {
        const { email } = req.body;

        const user = await User.findOne({ email });
        if (user) {
            const otp = randomInt(100000, 1000000).toString();
            const codeHash = await hashSecret(otp);

            // Invalidate any existing unused OTP codes for this user
            await OtpCode.deleteMany({ userId: user._id, usedAt: { $exists: false } });

            await OtpCode.create({
                userId: user._id,
                codeHash,
                expiresAt: new Date(Date.now() + OTP_TTL_MS),
            });

            await sendOtpEmail(user.email, otp);
        }

        res.json({ message: "If that email exists, an OTP has been sent." });
    },
);

authRouter.post(
    "/forgot-password/verify",
    validate({ body: forgotPasswordVerifySchema }),
    async (req, res) => {
        const { email, otp, newPassword } = req.body;

        const user = await User.findOne({ email }).select("+password");
        if (!user) {
            res.status(400).json({ error: "Invalid or expired OTP" });
            return;
        }

        const otpRecord = await OtpCode.findOne({
            userId: user._id,
            usedAt: { $exists: false },
            expiresAt: { $gt: new Date() },
        }).sort({ createdAt: -1 });

        if (!otpRecord || otpRecord.attempts >= MAX_OTP_ATTEMPTS) {
            res.status(400).json({ error: "Invalid or expired OTP" });
            return;
        }

        otpRecord.attempts += 1;

        const isValid = await verifySecret(otp, otpRecord.codeHash);
        if (!isValid) {
            await otpRecord.save();
            res.status(400).json({ error: "Invalid or expired OTP" });
            return;
        }

        otpRecord.usedAt = new Date();
        await otpRecord.save();

        user.password = await hashSecret(newPassword);
        await user.save();

        // Sign the user out everywhere: a reset must invalidate sessions that
        // were opened with the old (possibly compromised) password.
        await mongoose.connection
            .collection("sessions")
            .deleteMany({ session: { $regex: `"userId":"${user._id.toString()}"` } });

        res.json({ message: "Password updated" });
    },
);
