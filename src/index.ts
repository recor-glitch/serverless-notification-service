import express, { Request, Response } from "express";
import bodyParser from "body-parser";
import AWS from "aws-sdk";
import dotenv from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { notifications } from "./db";

dotenv.config();

const db = drizzle(process.env.DATABASE_URL!);

const app = express();
app.use(bodyParser.json());

// Configure AWS SDK
// AWS.config.update({ region: process.env.AWS_REGION });
const sqs = new AWS.SQS({ apiVersion: "2012-11-05" });

// Health check
app.get("/", (_, res) => {
  res.send("✅ Notification Producer Service is running!");
});

// Send message to SQS
app.post("/send", async (req: Request, res: Response): Promise<void> => {
  try {
    const { channel, to, template, template_data } = req.body;

    if (!channel || !to || !template) {
      res.status(400).json({ error: "channel, to, and template are required" });
      return; // ✅ Explicit return
    }

    const [newNotification] = await db
      .insert(notifications)
      .values({
        channel,
        to,
        template,
        templateData: JSON.stringify(template_data),
      })
      .returning();

    const payload = {
      channel, // 'sms' | 'email'
      to,
      template,
      template_data,
      timestamp: new Date().toISOString(),
    };

    const params = {
      QueueUrl: process.env.SQS_QUEUE_URL!,
      MessageBody: JSON.stringify(payload),
    };

    const result = await sqs.sendMessage(params).promise();

    res.status(200).json({
      message: "Event sent to SQS successfully!",
      messageId: result.MessageId,
    });
    return; // ✅ Explicit return after success
  } catch (err) {
    console.error("Error sending message to SQS:", err);
    res.status(500).json({ error: "Failed to send message" });
    return; // ✅ Explicit return after error
  }
});

app.listen(process.env.PORT || 4000, () => {
  console.log(`Server is running on port ${process.env.PORT || 4000}`);
});
