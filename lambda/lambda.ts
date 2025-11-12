import { SQSHandler } from "aws-lambda";
import Twilio from "twilio";
import sgMail from "@sendgrid/mail";

// Initialize clients once (for warm Lambda)
const twilioClient = Twilio(
  process.env.TWILIO_ACCOUNT_SID!,
  process.env.TWILIO_AUTH_TOKEN!
);
sgMail.setApiKey(process.env.SENDGRID_API_KEY!);

export const handler: SQSHandler = async (event) => {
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
};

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
