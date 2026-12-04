import { onSchedule } from "firebase-functions/v2/scheduler";
import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import nodemailer from "nodemailer";
import crypto from "crypto";

const smtpUser = defineSecret("SMTP_USER");
const smtpPass = defineSecret("SMTP_PASS");

initializeApp();
const db = getFirestore();

function getParentEmails() {
  return (process.env.PARENT_EMAILS || "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
}

function getStudentName() {
  return (process.env.STUDENT_NAME || "Student").trim();
}

function getStudentId() {
  return (process.env.STUDENT_ID || "student_1").trim();
}

function getAppUrl() {
  if (process.env.APP_URL) return process.env.APP_URL.trim();
  const projectId = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "";
  return projectId ? `https://${projectId}.web.app` : "https://your-project.web.app";
}

function maskEmail(email) {
  const [name, domain] = email.split("@");
  if (!domain) return email;
  const maskedName = name.length > 2 ? `${name[0]}***${name[name.length - 1]}` : `${name[0]}*`;
  return `${maskedName}@${domain}`;
}

function getMaskedParentEmails() {
  return getParentEmails().map(maskEmail);
}
const GLOBAL_COOLDOWN_DOC_ID = "_global_cooldown";

/**
 * Sanitize client deviceId so it cannot traverse paths, collide with the
 * global cooldown doc, or match Firestore's reserved `/^__.*__$/` doc IDs.
 */
export function sanitizeDeviceId(raw) {
  const cleaned = (raw || "")
    .toString()
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 64)
    .replace(/^_+/, "")
    .replace(/_+$/, "");
  if (!cleaned || cleaned === "global_cooldown") {
    return "default_device";
  }
  return cleaned;
}

// Grade 5 Fluency Benchmarks
const BENCHMARKS = {
  mult_facts: { name: "Multiplication Facts (1-12)", targetMs: 3500, goal: "≤ 3.5s" },
  div_facts: { name: "Division Facts", targetMs: 4000, goal: "≤ 4.0s" },
  add_2digit: { name: "Multi-Digit Addition", targetMs: 8000, goal: "≤ 8.0s" },
  sub_2digit: { name: "Multi-Digit Subtraction", targetMs: 9000, goal: "≤ 9.0s" },
  round_nums: { name: "Round Numbers & Base-10", targetMs: 5000, goal: "≤ 5.0s" },
  mult_decomp: { name: "Multi-Digit Multiplication", targetMs: 9000, goal: "≤ 9.0s" },
  dec_addsub: { name: "Decimal Add & Subtract", targetMs: 11000, goal: "≤ 11.0s" },
  dec_muldiv: { name: "Decimal Multiply & Divide", targetMs: 14000, goal: "≤ 14.0s" },
  frac_pct: { name: "Fractions & Percents", targetMs: 5000, goal: "≤ 5.0s" },
  order_ops: { name: "Order of Operations", targetMs: 10000, goal: "≤ 10.0s" },
};

/**
 * Compile weekly calculation data from Firestore
 */
async function generateWeeklyAnalytics() {
  const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  
  // 1. Fetch recent sessions
  const sessionsSnap = await db.collection("sessions")
    .where("createdAt", ">=", oneWeekAgo)
    .orderBy("createdAt", "desc")
    .get();

  const sessions = sessionsSnap.docs.map(doc => doc.data());
  const totalSessions = sessions.length;
  const totalQuestions = sessions.reduce((sum, s) => sum + (s.totalQuestions || 25), 0);
  const totalCorrect = sessions.reduce((sum, s) => sum + (s.correctCount || 0), 0);
  const overallAccuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
  const avgLatencyMs = totalSessions > 0
    ? Math.round(sessions.reduce((sum, s) => sum + (s.avgLatencyMs || 0), 0) / totalSessions)
    : 0;

  // 2. Fetch specific attempt bottlenecks
  const attemptsSnap = await db.collection("attempts")
    .where("timestamp", ">=", oneWeekAgo)
    .get();

  const attempts = attemptsSnap.docs.map(doc => doc.data());
  
  // Group by category
  const categoryStats = {};
  for (const cat of Object.keys(BENCHMARKS)) {
    const catAttempts = attempts.filter(a => a.category === cat);
    if (catAttempts.length > 0) {
      const catLatency = catAttempts.reduce((sum, a) => sum + (a.latencyMs || 0), 0);
      const catCorrect = catAttempts.filter(a => a.isCorrect).length;
      categoryStats[cat] = {
        attempts: catAttempts.length,
        correct: catCorrect,
        accuracy: Math.round((catCorrect / catAttempts.length) * 100),
        avgLatencyMs: Math.round(catLatency / catAttempts.length),
        slowItems: catAttempts
          .filter(a => a.latencyMs > BENCHMARKS[cat].targetMs * 1.4 || !a.isCorrect)
          .slice(0, 3)
          .map(a => `${a.questionText} (${(a.latencyMs / 1000).toFixed(1)}s)`)
      };
    }
  }

  return {
    studentName: getStudentName(),
    reportDate: new Date().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "America/Los_Angeles",
    }),
    totalSessions,
    totalQuestions,
    overallAccuracy,
    avgLatencyMs,
    categoryStats,
  };
}

/**
 * Build rich HTML email body
 */
function buildHtmlEmail(data) {
  const formatS = (ms) => (ms ? (ms / 1000).toFixed(1) : "0.0");

  let categoryRows = "";
  for (const [catId, stat] of Object.entries(data.categoryStats)) {
    const bench = BENCHMARKS[catId] || { name: catId, goal: "≤ 3.0s", targetMs: 3000 };
    const isFast = stat.avgLatencyMs <= bench.targetMs * 1.2;
    const badgeColor = isFast ? "#10b981" : "#f59e0b";
    const statusText = isFast ? "Fluent" : "Focus Needed";

    categoryRows += `
      <tr style="border-bottom: 1px solid #f1f5f9;">
        <td style="padding: 12px 8px; font-weight: bold; color: #1e293b;">${bench.name}</td>
        <td style="padding: 12px 8px; text-align: center; font-family: monospace; font-weight: bold; color: ${badgeColor};">${formatS(stat.avgLatencyMs)}s</td>
        <td style="padding: 12px 8px; text-align: center; color: #64748b;">${bench.goal}</td>
        <td style="padding: 12px 8px; text-align: center; color: #1e293b;">${stat.accuracy}%</td>
        <td style="padding: 12px 8px; font-size: 12px; color: #64748b;">${stat.slowItems.length > 0 ? stat.slowItems.join(", ") : "None (Smooth)"}</td>
      </tr>
    `;
  }

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 620px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 20px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #2563eb, #4f46e5); padding: 32px 24px; text-align: center; color: #ffffff;">
        <div style="font-size: 36px; margin-bottom: 8px;">⚡️</div>
        <h1 style="margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">Math Stride Weekly Progress Report</h1>
        <p style="margin: 6px 0 0 0; font-size: 14px; opacity: 0.9;">Grade 5 Mental Math & Speed Training · ${data.reportDate}</p>
      </div>

      <div style="padding: 24px;">
        <p style="font-size: 15px; color: #334155; line-height: 1.6;">
          Dear Parents,<br/><br/>
          Here is ${data.studentName}'s weekly mental math fluency and calculation speed summary. Daily 5-minute sprints (25 questions) continue to build instant long-term memory recall and phase out finger counting!
        </p>

        <!-- KPI Grid -->
        <table style="width: 100%; border-collapse: separate; border-spacing: 8px; margin: 20px 0;">
          <tr>
            <td style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px; text-align: center; width: 33%;">
              <div style="font-size: 12px; color: #64748b; font-weight: 600;">Workouts</div>
              <div style="font-size: 24px; font-weight: 800; color: #0f172a; margin-top: 4px;">${data.totalSessions}</div>
              <div style="font-size: 11px; color: #94a3b8;">${data.totalQuestions} questions</div>
            </td>
            <td style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px; text-align: center; width: 33%;">
              <div style="font-size: 12px; color: #64748b; font-weight: 600;">Avg Speed</div>
              <div style="font-size: 24px; font-weight: 800; color: #2563eb; margin-top: 4px;">${formatS(data.avgLatencyMs)}<span style="font-size: 14px; font-weight: 500;">s</span></div>
              <div style="font-size: 11px; color: #10b981;">Facts ≤ 3.5s · Per-skill goals below</div>
            </td>
            <td style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px; text-align: center; width: 33%;">
              <div style="font-size: 12px; color: #64748b; font-weight: 600;">Accuracy</div>
              <div style="font-size: 24px; font-weight: 800; color: #10b981; margin-top: 4px;">${data.overallAccuracy}%</div>
              <div style="font-size: 11px; color: #94a3b8;">Overall precision</div>
            </td>
          </tr>
        </table>

        <!-- Category Table -->
        <h3 style="font-size: 16px; font-weight: 700; color: #0f172a; margin: 24px 0 12px 0;">Skill Breakdown vs. Grade 5 Benchmarks</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <thead>
            <tr style="border-bottom: 2px solid #e2e8f0; color: #64748b; text-align: left;">
              <th style="padding: 8px;">Category</th>
              <th style="padding: 8px; text-align: center;">Speed</th>
              <th style="padding: 8px; text-align: center;">Standard</th>
              <th style="padding: 8px; text-align: center;">Accuracy</th>
              <th style="padding: 8px;">Friction Items</th>
            </tr>
          </thead>
          <tbody>
            ${categoryRows || '<tr><td colspan="5" style="padding: 16px; text-align: center; color: #94a3b8;">Keep practicing this week to build detailed category metrics!</td></tr>'}
          </tbody>
        </table>

        <!-- Adaptive Plan Box -->
        <div style="background-color: #eff6ff; border-left: 4px solid #3b82f6; border-radius: 8px; padding: 16px; margin: 24px 0;">
          <h4 style="margin: 0 0 6px 0; color: #1e40af; font-size: 14px; font-weight: 700;">🤖 Adaptive Weighting for Next Week</h4>
          <p style="margin: 0; font-size: 13px; color: #1e3a8a; line-height: 1.5;">
            The engine has automatically boosted problem weights for identified friction facts (e.g. 7×8, 8×9 and subtraction across zeros). The next 25-question workouts will dynamically feature more of these specific items until response latency consistently meets each skill's Grade 5 fluency benchmark!
          </p>
        </div>

        <div style="text-align: center; margin: 28px 0 12px 0;">
          <a href="${getAppUrl()}" style="background-color: #2563eb; color: #ffffff; text-decoration: none; padding: 14px 28px; border-radius: 12px; font-weight: 700; font-size: 14px; display: inline-block;">
            Open Math Stride (iPad & Laptop) →
          </a>
        </div>
      </div>

      <div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px; text-align: center; font-size: 12px; color: #94a3b8;">
        Math Stride · Fully Automated Weekly Summary · Sent to ${getParentEmails().join(", ")}
      </div>
    </div>
  `;
}

/**
 * Core function to send email via configured transport or log
 */
async function sendReportEmail(analytics) {
  const parentEmails = getParentEmails();
  const studentId = getStudentId();
  const fallbackSender = `reports@${process.env.GCLOUD_PROJECT || "math-stride"}.firebaseapp.com`;
  const htmlContent = buildHtmlEmail(analytics);
  const subject = `[Math Stride] ${analytics.studentName}'s Weekly Mental Math Progress Report - ${analytics.reportDate}`;

  // 1. Save record to Firestore
  let reportDocRef = null;
  try {
    reportDocRef = await db.collection("weekly_reports").add({
      studentId,
      createdAt: Timestamp.now(),
      reportDate: analytics.reportDate,
      totalSessions: analytics.totalSessions,
      totalQuestions: analytics.totalQuestions,
      overallAccuracy: analytics.overallAccuracy,
      avgLatencyMs: analytics.avgLatencyMs,
      recipients: parentEmails,
      emailDelivered: false,
      summary: analytics
    });
    console.log("✅ Weekly report saved to Firestore 'weekly_reports' collection.");
  } catch (err) {
    console.warn("Could not save report to Firestore:", err);
  }

  // 2. Transport setup
  const user = process.env.SMTP_USER || smtpUser.value();
  const pass = process.env.SMTP_PASS || smtpPass.value();

  let transporter;
  if (user && pass) {
    transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: user,
        pass: pass,
      },
    });
  } else if (process.env.RESEND_API_KEY) {
    transporter = nodemailer.createTransport({
      host: "smtp.resend.com",
      port: 465,
      secure: true,
      auth: {
        user: "resend",
        pass: process.env.RESEND_API_KEY,
      }
    });
  }

  if (transporter && parentEmails.length > 0) {
    try {
      for (const recipient of parentEmails) {
        await transporter.sendMail({
          from: `"Math Stride Progress" <${user || fallbackSender}>`,
          to: recipient,
          subject: subject,
          html: htmlContent,
        });
        console.log(`✅ Weekly email delivered to ${recipient}`);
      }
      if (reportDocRef) {
        try {
          await reportDocRef.update({ emailDelivered: true, deliveredAt: Timestamp.now() });
        } catch {
          // ignore non-fatal metadata update failure
        }
      }
      return { success: true, emailDelivered: true, recipients: parentEmails, reportDate: analytics.reportDate };
    } catch (err) {
      if (reportDocRef) {
        try {
          await reportDocRef.update({ emailDelivered: false, deliveryError: err.message });
        } catch {
          // ignore non-fatal metadata update failure
        }
      }
      throw err;
    }
  } else {
    console.log("ℹ️ No external SMTP or parent recipients configured yet. Report rendered & saved in Firestore.");
    console.log(`Recipients configured: ${parentEmails.join(", ")}`);
    return {
      success: true,
      emailDelivered: false,
      message: "Report archived to Firestore. Outbound email dispatch requires PARENT_EMAILS and SMTP credentials in Cloud Functions.",
      recipients: parentEmails,
      reportDate: analytics.reportDate,
    };
  }
}

/**
 * 1. Cloud Scheduler: Runs every Sunday evening at 7:00 PM Pacific Time
 */
export const weeklyParentReport = onSchedule({
  schedule: "every sunday 19:00",
  timeZone: "America/Los_Angeles",
  memory: "256MiB",
  secrets: [smtpUser, smtpPass],
}, async (event) => {
  console.log("🚀 Starting scheduled weekly parent report execution...");
  const analytics = await generateWeeklyAnalytics();
  await sendReportEmail(analytics);
  console.log("🎉 Weekly parent report task completed successfully.");
});

/**
 * 2. On-Demand HTTP Trigger: Can be called anytime to preview or trigger on demand
 */
export const sendWeeklyReportNow = onRequest({
  cors: true,
  memory: "256MiB",
  secrets: [smtpUser, smtpPass],
}, async (req, res) => {
  try {
    const analytics = await generateWeeklyAnalytics();
    const result = await sendReportEmail(analytics);
    res.status(200).json({
      status: "success",
      message: `Weekly report generated for ${getParentEmails().join(", ")}`,
      data: analytics,
      result: result,
    });
  } catch (err) {
    console.error("Error generating report:", err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * 3. Send 4-Digit Parent OTP to Parent Emails
 */
export const sendParentOtp = onRequest({
  cors: true,
  memory: "256MiB",
  secrets: [smtpUser, smtpPass],
}, async (req, res) => {
  if (req.method !== "POST") {
    res.set("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  try {
    const parentEmails = getParentEmails();
    if (parentEmails.length === 0) {
      console.error("Missing PARENT_EMAILS configuration");
      return res.status(503).json({ error: "Parent email recipients are not configured on server" });
    }
    const maskedRecipients = getMaskedParentEmails();
    const deviceId = sanitizeDeviceId(req.body?.deviceId);
    const now = Date.now();

    // 1. Global anti-bombing cooldown (15s minimum across all devices to protect parent inboxes)
    const globalLimitRef = db.collection("parent_otp").doc(GLOBAL_COOLDOWN_DOC_ID);
    const globalSnap = await globalLimitRef.get();
    if (globalSnap.exists) {
      const lastGlobal = globalSnap.data()?.lastSentAt?.toMillis() || 0;
      if (now - lastGlobal < 15 * 1000) {
        const remaining = Math.ceil((15 * 1000 - (now - lastGlobal)) / 1000);
        return res.status(200).json({
          status: "cooldown",
          message: "A verification code was recently sent. Please check your email inbox.",
          cooldownSeconds: remaining,
          recipients: maskedRecipients,
          deviceId,
        });
      }
    }

    // 2. Per-device rate limit: 30 seconds cooldown
    const otpDocRef = db.collection("parent_otp").doc(deviceId);
    const docSnap = await otpDocRef.get();
    if (docSnap.exists) {
      const data = docSnap.data();
      const lastCreated = data.createdAt ? data.createdAt.toMillis() : 0;
      if (now - lastCreated < 30 * 1000) {
        const cooldownRemaining = Math.ceil((30 * 1000 - (now - lastCreated)) / 1000);
        return res.status(200).json({
          status: "cooldown",
          message: "A verification code was just sent. Please check your email inbox.",
          cooldownSeconds: cooldownRemaining,
          recipients: maskedRecipients,
          deviceId,
        });
      }
    }

    // 3. Generate cryptographically secure 4-digit code (1000 - 9999)
    const code = crypto.randomInt(1000, 10000).toString();
    const expiresAtMs = now + 10 * 60 * 1000; // 10 minutes

    // 4. Send email via Gmail
    const user = process.env.SMTP_USER || smtpUser.value();
    const pass = process.env.SMTP_PASS || smtpPass.value();

    if (!user || !pass) {
      console.error("Missing SMTP credentials");
      return res.status(503).json({ error: "Email delivery service unavailable" });
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user, pass },
    });

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 20px; background-color: #ffffff;">
        <div style="text-align: center; margin-bottom: 20px;">
          <div style="font-size: 36px; margin-bottom: 8px;">⚡️</div>
          <h2 style="color: #0f172a; margin: 0; font-size: 20px; font-weight: 800;">Math Stride Parent Verification</h2>
          <p style="color: #64748b; font-size: 13px; margin: 6px 0 0 0;">Enter this 4-digit code to access Parent Analytics</p>
        </div>
        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; text-align: center; margin: 20px 0;">
          <div style="font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase; letter-spacing: 1px;">One-Time Security Code</div>
          <div style="font-family: monospace; font-size: 42px; font-weight: 900; color: #2563eb; letter-spacing: 10px; margin: 12px 0;">${code}</div>
          <div style="font-size: 12px; color: #dc2626; font-weight: 600;">⏱️ Valid for 10 minutes (5 attempts)</div>
        </div>
        <p style="font-size: 12px; color: #94a3b8; line-height: 1.5; margin: 0; text-align: center;">
          This security code was requested from Math Stride. If you or your child did not request this, you can safely ignore this email.
        </p>
      </div>
    `;

    await transporter.sendMail({
      from: `"Math Stride Security" <${user}>`,
      to: parentEmails.join(", "),
      subject: `[Math Stride] Your Parent Access Code is ${code}`,
      html,
    });
    console.log(`✅ Sent parent OTP code to ${parentEmails.join(", ")} for device ${deviceId}`);

    // 5. Commit OTP & Global Cooldown only after successful email dispatch
    await Promise.all([
      otpDocRef.set({
        code,
        deviceId,
        createdAt: Timestamp.fromMillis(now),
        expiresAt: Timestamp.fromMillis(expiresAtMs),
        attemptsLeft: 5,
      }),
      globalLimitRef.set({
        lastSentAt: Timestamp.fromMillis(now),
      }),
    ]);

    res.status(200).json({
      status: "success",
      message: "4-digit verification code sent to parent emails",
      recipients: maskedRecipients,
      expiresAt: expiresAtMs,
      deviceId,
      cooldownSeconds: 30,
    });
  } catch (err) {
    console.error("Error sending parent OTP:", err);
    res.status(500).json({ error: "Failed to dispatch verification email. Please try again." });
  }
});

/**
 * 4. Verify 4-Digit Parent OTP (Atomic Transaction, Constant-Time Compare & Option B 7-day token)
 */
export const verifyParentOtp = onRequest({
  cors: true,
  memory: "256MiB",
}, async (req, res) => {
  if (req.method !== "POST") {
    res.set("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  try {
    const inputCode = (req.body?.code || "").toString().trim();
    const deviceId = sanitizeDeviceId(req.body?.deviceId);

    if (!/^\d{4}$/.test(inputCode)) {
      return res.status(400).json({ status: "error", message: "Please enter a valid 4-digit code" });
    }

    const otpDocRef = db.collection("parent_otp").doc(deviceId);
    const now = Date.now();

    let txResult;
    await db.runTransaction(async (t) => {
      const docSnap = await t.get(otpDocRef);
      if (!docSnap.exists) {
        txResult = {
          httpStatus: 400,
          body: { status: "error", message: "No active code found for this device. Please request a new code." },
        };
        return;
      }

      const data = docSnap.data();
      const expiresAt = data.expiresAt ? data.expiresAt.toMillis() : 0;

      if (now > expiresAt) {
        txResult = {
          httpStatus: 400,
          body: { status: "expired", message: "Code has expired (10 mins). Please request a new code." },
        };
        return;
      }

      if ((data.attemptsLeft || 0) <= 0) {
        txResult = {
          httpStatus: 403,
          body: { status: "locked", message: "Too many incorrect attempts. Please request a new code." },
        };
        return;
      }

      // Timing-safe constant-time string comparison to prevent timing attacks
      const codeBuffer = Buffer.from(data.code || "");
      const inputBuffer = Buffer.from(inputCode);
      const isMatch = codeBuffer.length === inputBuffer.length && crypto.timingSafeEqual(codeBuffer, inputBuffer);

      if (isMatch) {
        // Success: invalidate code to prevent replays
        t.update(otpDocRef, {
          attemptsLeft: 0,
          usedAt: Timestamp.fromMillis(now),
        });

        // Option B: 7-day device authorization token
        const sessionToken = `parent_sess_${crypto.randomBytes(24).toString("hex")}`;
        const expiresAtMs = now + 7 * 24 * 60 * 60 * 1000; // 7 days

        txResult = {
          httpStatus: 200,
          body: {
            status: "success",
            message: "Parent verified successfully",
            token: sessionToken,
            expiresAt: expiresAtMs,
            deviceId,
          },
        };
      } else {
        const remaining = Math.max(0, (data.attemptsLeft || 5) - 1);
        t.update(otpDocRef, {
          attemptsLeft: remaining,
        });

        txResult = {
          httpStatus: 401,
          body: {
            status: "invalid",
            message: remaining > 0
              ? `Incorrect code. ${remaining} attempt(s) remaining.`
              : "Incorrect code. Maximum attempts reached. Please request a new code.",
            attemptsLeft: remaining,
          },
        };
      }
    });

    return res.status(txResult.httpStatus).json(txResult.body);
  } catch (err) {
    console.error("Error verifying parent OTP:", err);
    res.status(500).json({ error: "Verification failed. Please try again." });
  }
});

