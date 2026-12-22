#!/usr/bin/env node
/**
 * Bootstrap a HAMS user from the command line (e.g. the first Main Center admin).
 *
 *   npm run user:create
 *
 * Prompts for username, full name, email, Main Center flag and password
 * (password input is hidden). The user is created ACTIVE with an Argon2id hash.
 * Uses DATABASE_URL_DIRECT from .env.local.
 */
import { config } from "dotenv";
import { hash } from "@node-rs/argon2";
import pg from "pg";
import readline from "node:readline";

config({ path: ".env.local", quiet: true });

const url = process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL_DIRECT is not set in .env.local");
  process.exit(1);
}

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => {
        if (s.includes(question)) rl.output.write(s);
        else if (!s.includes("\n") && !s.includes("\r")) rl.output.write("*");
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

const username = (await ask("Username: ")).toLowerCase();
if (!/^[a-z0-9._-]{3,80}$/.test(username)) {
  console.error("Username must be 3-80 chars: a-z, 0-9, dot, underscore, dash.");
  process.exit(1);
}
const fullName = await ask("Full name: ");
if (fullName.length < 2) {
  console.error("Full name is required.");
  process.exit(1);
}
const email = (await ask("Email (optional): ")).toLowerCase() || null;
const isMainCenter = /^y/i.test(await ask("Main Center user? (y/N): "));
const password = await ask("Password (min 10 chars): ", { hidden: true });
if (password.length < 10 || password.length > 128) {
  console.error("Password must be 10-128 characters.");
  process.exit(1);
}
const confirm = await ask("Confirm password: ", { hidden: true });
if (confirm !== password) {
  console.error("Passwords do not match.");
  process.exit(1);
}

const passwordHash = await hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1, outputLen: 32 });

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const { rows } = await client.query(
    `INSERT INTO app_users (username, full_name, email, password_hash, status, is_main_center)
     VALUES ($1, $2, $3, $4, 'ACTIVE', $5)
     RETURNING id, username, is_main_center`,
    [username, fullName, email, passwordHash, isMainCenter],
  );
  await client.query(
    `INSERT INTO audit_logs (action, entity_type, entity_id, metadata)
     VALUES ('user.created.cli', 'app_user', $1, $2)`,
    [rows[0].id, JSON.stringify({ username, isMainCenter })],
  );
  console.log(`Created user "${rows[0].username}" (main center: ${rows[0].is_main_center}).`);
} catch (err) {
  if (err.code === "23505") console.error("A user with that username or email already exists.");
  else console.error("Failed to create user:", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
