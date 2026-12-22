import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  issueResetCode,
  linkEmployeeByVerifiedEmail,
  MAX_ATTEMPTS,
  MAX_CODES_PER_WINDOW,
  redeemResetCode,
} from "./password-reset.server.ts";

const migration = (name: string) =>
  readFile(new URL(`../../migrations/${name}`, import.meta.url), "utf8");

async function setup() {
  const db = new PGlite();
  for (const name of ["0001_auth.sql", "0002_roles.sql", "0012_password_reset_hardening.sql"]) {
    await db.exec(await migration(name));
  }
  await db.exec(`
    create table employee (id text primary key, email text not null default '', account_user_id text);
    insert into "user" (id, name, email, "emailVerified") values
      ('real', 'r', 'boss@x.com', true), ('fake', 'f', 'staff@x.com', false);
    insert into employee (id, email) values ('e1', 'Boss@x.com'), ('e2', 'staff@x.com'), ('e3', '');
  `);
  const sql = async <T>(strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.reduce((out, part, i) => out + (i ? `$${i}` : "") + part, "");
    return (await db.query<T>(text, values)).rows;
  };
  return { db, sql };
}

async function issue(sql: Awaited<ReturnType<typeof setup>>["sql"]) {
  const result = await issueResetCode(sql, "boss@x.com");
  assert.equal(result.status, "issued");
  return (result as { code: string }).code;
}
const wrong = (code: string) => (code === "111111" ? "222222" : "111111");

test("a correct code works exactly once", async () => {
  const { sql } = await setup();
  const code = await issue(sql);
  assert.equal(await redeemResetCode(sql, "boss@x.com", code), true);
  assert.equal(await redeemResetCode(sql, "boss@x.com", code), false);
});

test("the correct code stops working after too many wrong guesses", async () => {
  const { sql } = await setup();
  const code = await issue(sql);
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    assert.equal(await redeemResetCode(sql, "boss@x.com", wrong(code)), false);
  }
  assert.equal(await redeemResetCode(sql, "boss@x.com", code), false);
});

test("a new code retires the previous one, and issuing is limited", async () => {
  const { sql } = await setup();
  const first = await issue(sql);
  let last = first;
  for (let i = 1; i < MAX_CODES_PER_WINDOW; i++) last = await issue(sql);
  assert.equal((await issueResetCode(sql, "boss@x.com")).status, "too_many");
  if (first !== last) assert.equal(await redeemResetCode(sql, "boss@x.com", first), false);
  assert.equal(await redeemResetCode(sql, "boss@x.com", last), true);
});

test("an expired code, another account's code and an unknown account all fail", async () => {
  const { db, sql } = await setup();
  const code = await issue(sql);
  assert.equal(await redeemResetCode(sql, "staff@x.com", code), false);
  await db.exec("update password_reset set expires_at = now() - interval '1 minute'");
  assert.equal(await redeemResetCode(sql, "boss@x.com", code), false);
  assert.equal((await issueResetCode(sql, "nobody@x.com")).status, "no_account");
});

test("the migration kills codes issued before it", async () => {
  const { db, sql } = await setup();
  const code = await issue(sql);
  await db.exec(await migration("0012_password_reset_hardening.sql"));
  assert.equal(await redeemResetCode(sql, "boss@x.com", code), false);
});

test("team permissions attach only to a verified email", async () => {
  const { db, sql } = await setup();
  await linkEmployeeByVerifiedEmail(sql, "fake");
  await linkEmployeeByVerifiedEmail(sql, "real");
  const { rows } = await db.query("select id, account_user_id from employee order by id");
  assert.deepEqual(rows, [
    { id: "e1", account_user_id: "real" },
    { id: "e2", account_user_id: null },
    { id: "e3", account_user_id: null },
  ]);
});
