import { releaseSlot } from "../advising_schedule/advisingSlots.js";
import mongoose from "mongoose";
import { PaymentRecord, DeferredCharge, StudentInstallment } from "./PaymentRecord.js";
import { PaymentError } from "./payment.service.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { Course } from "../courses/Course.js";
import { User } from "../users/User.js";
import { WalletTransaction } from "../wallet/WalletTransaction.js";
import { historyEntry } from "../advising_requests/extraHoursHistory.js";
import { formatEgp, notify } from "../notifications/notify.js";

// Cancelling the request and reversing its settlement are one atomic operation.
export async function reverseExtraHours(id: string, actor: string, reason: string) {
    if (!mongoose.isValidObjectId(id)) throw new PaymentError(400, "Invalid request ID");
    const reversed = await mongoose.connection.transaction(async (session) => {
        const request = await ExtraHoursRequest.findById(id).session(session);
        if (!request) throw new PaymentError(404, "Request not found");
        if (!["Approved", "Cancelled"].includes(request.status))
            throw new PaymentError(409, "Only an approved or cancelled request can be reversed");
        const payment = await PaymentRecord.findOne({
            _id: request.paymentId,
            request: request._id,
            student: request.student,
        }).session(session);
        if (
            !payment ||
            !payment.active ||
            payment.reversal?.reversedAt ||
            !["Paid", "Deferred"].includes(payment.status)
        )
            throw new PaymentError(
                409,
                "No eligible unreversed settlement exists for this request",
            );
        if (payment.reviewIssue)
            throw new PaymentError(409, "Reconcile the payment review issue before reversal");
        if (request.normalScheduleTemplate && request.activatedAt)
            throw new PaymentError(
                409,
                "The normal student's bachelor schedule is already applied and is not eligible for reversal",
            );
        const draft = request.normalScheduleTemplate
            ? null
            : await AdvisingSchedule.findOne({
                  studentId: request.student,
                  termId: request.term,
              }).session(session);
        const weekly = request.normalScheduleTemplate
            ? null
            : await StudentSchedule.findOne({
                  studentId: request.student,
                  termId: request.term,
              }).session(session);
        if (draft?.status === "processed" || weekly?.status === "processed")
            throw new PaymentError(409, "A processed schedule is not eligible for this reversal");
        const ids = request.courses.map((line) => String(line.course));
        if (
            await AcademicRecord.exists({
                student: request.student,
                term: request.term,
                course: { $in: ids },
                status: { $in: ["current", "completed"] },
            }).session(session)
        )
            throw new PaymentError(
                409,
                "These course additions have already been applied to an academic record",
            );
        const codes = new Set<string>();
        if (draft) {
            for (const line of [
                ...draft.mandatoryCourses,
                ...draft.additionalCourses,
                ...(draft.bachelorProject ? [draft.bachelorProject] : []),
            ])
                if (ids.includes(String(line.course))) codes.add(line.courseCode);
            draft.mandatoryCourses = draft.mandatoryCourses.filter(
                (line) => !ids.includes(String(line.course)),
            );
            draft.additionalCourses = draft.additionalCourses.filter(
                (line) => !ids.includes(String(line.course)),
            );
            if (draft.bachelorProject && ids.includes(String(draft.bachelorProject.course)))
                draft.bachelorProject = null;
            for (const slot of draft.selectedSlots.filter(slot=>ids.includes(String(slot.course))))
                await releaseSlot(slot.offering,slot.slotId,session);
            draft.selectedSlots = draft.selectedSlots.filter(
                (line) => !ids.includes(String(line.course)),
            );
            draft.status = "draft";
            draft.lastEditedBy = new mongoose.Types.ObjectId(actor);
            draft.version += 1;
            await draft.save({ session });
        }
        if (weekly) {
            // Include catalogue codes when the course-selection draft is absent.
            for (const course of await Course.find({ _id: { $in: ids } }).session(session))
                codes.add(course.courseCode);
            weekly.registeredCourses = weekly.registeredCourses.filter(
                (line) => !codes.has(line.courseCode),
            );
            weekly.requiredSessions = weekly.requiredSessions.filter(
                (line) => !codes.has(line.courseCode),
            );
            weekly.meetings = weekly.meetings.filter((line) => !codes.has(line.courseCode));
            weekly.status = "draft";
            await weekly.save({ session });
        }
        const refund = payment.status === "Paid";
        if (refund) {
            const student = await User.findByIdAndUpdate(
                request.student,
                { $inc: { "student.walletBalance": payment.amountCents / 100 } },
                { session, returnDocument: "after" },
            );
            if (!student?.student) throw new PaymentError(409, "Student wallet is unavailable");
            await WalletTransaction.create(
                [
                    {
                        userId: request.student,
                        source: "refund",
                        amount: payment.amountCents / 100,
                        reference: `REV-${payment._id}`,
                        referenceKind: "payment",
                        requestId: request._id,
                        paymentId: payment._id,
                        balanceAfter: student.student.walletBalance,
                    },
                ],
                { session },
            );
        } else {
            const installment = await StudentInstallment.findOneAndUpdate(
                { _id: payment.installment, student: request.student, status: "Unpaid" },
                { $set: { updatedAt: new Date() } },
                { session },
            );
            if (!installment)
                throw new PaymentError(409, "Only an unpaid installment charge can be cancelled");
            const charge = await DeferredCharge.findOneAndUpdate(
                {
                    payment: payment._id,
                    request: request._id,
                    student: request.student,
                    status: "Outstanding",
                    amountCents: payment.amountCents,
                },
                { $set: { status: "Cancelled" } },
                { session },
            );
            if (!charge) throw new PaymentError(409, "The deferred charge is not outstanding");
        }
        payment.reversal = {
            kind: refund ? "Wallet Refund" : "Deferred Cancellation",
            amountCents: payment.amountCents,
            actor: new mongoose.Types.ObjectId(actor),
            reason,
            reversedAt: new Date(),
        };
        payment.active = false;
        await payment.save({ session });
        request.status = "Cancelled";
        request.settlementStatus = refund ? "Refunded to Wallet" : "Deferred Charge Cancelled";
        request.history.push(
            historyEntry(
                refund ? "Refunded" : "Cancelled",
                actor,
                refund
                    ? `Request cancelled and ${formatEgp(payment.amountCents)} refunded to the wallet. Reason: ${reason}`
                    : `Request cancelled and the ${formatEgp(payment.amountCents)} deferred charge removed. Reason: ${reason}`,
            ),
        );
        await request.save({ session });
        await User.updateOne(
            { _id: request.student },
            {
                $set: {
                    "student.workflow.status": request.normalScheduleTemplate
                        ? "Schedule Assigned"
                        : "Draft",
                    "student.workflow.updatedAt": new Date(),
                },
            },
            { session },
        );
        return {
            refund,
            student: request.student,
            paymentId: payment._id.toString(),
            amountCents: payment.amountCents,
        };
    });

    // Req 117: the student hears about the refund or the cancelled deferred charge.
    const { refund } = reversed;
    const amount = formatEgp(reversed.amountCents);
    await notify(reversed.student, {
        type: "PAYMENT",
        title: refund ? "Payment refunded to your wallet" : "Deferred charge cancelled",
        body: refund
            ? `Your extra-hours request was cancelled and ${amount} was refunded to your wallet. Reason: ${reason}`
            : `Your extra-hours request was cancelled and the ${amount} charge was removed from your installment. Reason: ${reason}`,
        link: { kind: "payment", id: reversed.paymentId },
        event: `payment-reversed:${reversed.paymentId}`,
    });

    return {
        message: refund
            ? "Request cancelled. The paid amount was refunded to the student's wallet."
            : "Request cancelled. The outstanding charge was removed from the installment without a wallet credit.",
    };
}
