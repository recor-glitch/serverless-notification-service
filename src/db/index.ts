import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import dotenv from "dotenv";
import path, { join } from "path";
import { readFileSync } from "fs";

dotenv.config();

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set in environment variables");
}

let sslConfig: any = false;

if (process.env.NODE_ENV === "prod") {
  try {
    // For Lambda (when running in AWS)
    const certPath = process.env.LAMBDA_TASK_ROOT
      ? join(process.env.LAMBDA_TASK_ROOT, "certs/global-bundle.pem")
      : join(__dirname, "../../certs/global-bundle.pem");

    sslConfig = {
      rejectUnauthorized: true,
      ca: readFileSync(certPath).toString(),
    };
  } catch (error) {
    console.error("Error loading SSL certificate:", error);
    throw error;
  }
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: sslConfig,
  connectionTimeoutMillis: 5000,
  query_timeout: 5000,
  statement_timeout: 5000,
});

export const db = drizzle(pool, { schema });
export * from "./schema";
