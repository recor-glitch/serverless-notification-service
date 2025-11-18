import sgMail from "@sendgrid/mail";
import { EventBridgeEvent, SQSEvent } from "aws-lambda";
import Twilio from "twilio";
import { db, notifications } from "../../src/db";
import { eq } from "drizzle-orm";

// Initialize clients once (for warm Lambda)
const twilioClient = Twilio(
  process.env.TWILIO_ACCOUNT_SID!,
  process.env.TWILIO_AUTH_TOKEN!
);
sgMail.setApiKey(process.env.SENDGRID_API_KEY!);

export const handler = async (
  event: SQSEvent | EventBridgeEvent<string, any>
) => {
  console.log("Event triggered: ", event);

  if ("source" in event) {
    console.log("Event is from EventBridge", event.source);

    console.log("I am here before");
    const notificationData = await db
      .select()
      .from(notifications)
      .where(eq(notifications.status, "PENDING"));

    console.log("I am here after");
    console.log("Notification data: ", notificationData);
  }

  if ("Records" in event) {
    for (const record of event.Records) {
      try {
        console.log(record.body);
        const msg = JSON.parse(record.body);
        const { channel, to, template, template_data } = msg;

        const content = buildMessage(template, template_data);

        if (channel === "sms" || channel === "both") {
          await sendSms(to.phone, content.text);
        }

        if (channel === "email" || channel === "both") {
          await sendEmail(to.email, content.subject, content.html);
        }

        console.log("✅ Notification sent successfully:", record.messageId);
      } catch (err) {
        console.error("❌ Failed to process record:", record.messageId, err);
        throw err; // Let Lambda retry automatically
      }
    }
  }

  function buildMessage(template: string, data: any) {
    const text = `Template: ${template}\nData: ${JSON.stringify(data)}`;
    const html = `<h3>${template}</h3><p>${JSON.stringify(data)}</p>`;
    const subject = template;
    return { text, html, subject };
  }

  async function sendSms(to: string, body: string) {
    await twilioClient.messages.create({
      to,
      from: process.env.TWILIO_FROM_NUMBER!,
      body,
    });
    console.log(`📱 SMS sent to ${to}`);
  }

  async function sendEmail(to: string, subject: string, html: string) {
    await sgMail.send({
      to,
      from: process.env.EMAIL_FROM!,
      subject,
      html,
    });
    console.log(`📧 Email sent to ${to}`);
  }
};
