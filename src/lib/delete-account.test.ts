import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { DELETED_FACTORY_NAME, deleteAccountData } from "./delete-account.server.ts";

const dir = new URL("../../migrations/", import.meta.url);

async function setup() {
  const db = new PGlite();
  for (const name of (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(name, dir), "utf8"));
  }
  await db.exec(`
    insert into "user" (id, name, email, "emailVerified") values
      ('u1', 'صاحب', 'u1@x.com', true), ('u2', 'تاني', 'u2@x.com', true), ('boss', 'b', 'b@x.com', true);
    insert into app_role (user_id, role) values ('u1','factory'), ('u2','factory'), ('boss','admin');
    insert into "session" (id, "expiresAt", token, "updatedAt", "userId") values ('s1', now(), 't1', now(), 'u1');
    insert into factory (id, section_id, owner_user_id, name, area, address, phone, cover) values
      ('f-new','clothes','u1','جديد','a','b','010','/x'), ('f-old','clothes','u1','قديم','a','b','011','/x'),
      ('f-other','clothes','u2','غيره','a','b','012','/x');
    insert into product (id, factory_id, name, category, fabric, image) values ('p1','f-old','م','ك','ق','/x');
    insert into "order" (id, factory_id, factory_name, product_name, quantity, mode, unit_price, buyer_name, phone)
      values ('o1','f-old','قديم','م',5,'listed',10,'عميل','015');
  `);
  const sql = async <T>(strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.reduce((out, part, i) => out + (i ? `$${i}` : "") + part, "");
    return (await db.query<T>(text, values)).rows;
  };
  return { db, sql };
}

test("removes the account, its sessions and its personal data", async () => {
  const { db, sql } = await setup();
  assert.equal(await deleteAccountData(sql, "u1"), "deleted");
  for (const q of [
    `select 1 from "user" where id = 'u1'`,
    `select 1 from "session" where "userId" = 'u1'`,
    `select 1 from app_role where user_id = 'u1'`,
    `select 1 from factory where id = 'f-new'`,
    `select 1 from product where id = 'p1'`,
  ]) assert.equal((await db.query(q)).rows.length, 0, q);
});

test("keeps the buyer's order but nothing that identifies the factory", async () => {
  const { db, sql } = await setup();
  await deleteAccountData(sql, "u1");
  const f = (await db.query(`select name, phone, address, status, owner_user_id from factory where id='f-old'`)).rows[0];
  assert.deepEqual(f, { name: DELETED_FACTORY_NAME, phone: "", address: "", status: "suspended", owner_user_id: null });
  const o = (await db.query(`select factory_name, buyer_name from "order" where id='o1'`)).rows[0];
  assert.deepEqual(o, { factory_name: DELETED_FACTORY_NAME, buyer_name: "عميل" });
});

test("leaves other accounts alone, and refuses the platform owner", async () => {
  const { db, sql } = await setup();
  await deleteAccountData(sql, "u1");
  assert.equal((await db.query(`select name from factory where id='f-other' and owner_user_id='u2'`)).rows.length, 1);
  assert.equal(await deleteAccountData(sql, "boss"), "admin_blocked");
  assert.equal((await db.query(`select 1 from "user" where id='boss'`)).rows.length, 1);
  assert.equal(await deleteAccountData(sql, "u1"), "not_found");
});
