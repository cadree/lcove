import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("application rules accept social or website, including Instagram handles, and require a photo and a real name", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz);
      CREATE TABLE public.profiles (
        user_id uuid PRIMARY KEY,
        display_name text,
        avatar_url text,
        access_status text DEFAULT 'pending',
        onboarding_completed boolean NOT NULL DEFAULT false,
        social_links jsonb DEFAULT '{}'::jsonb
      );
    `);
    await db.exec(await readFile(
      "supabase/migrations/20261130033000_application_links_handles_and_profile_rules.sql",
      "utf8",
    ));

    const id = "00000000-0000-4000-8000-000000000201";
    await db.query(
      "INSERT INTO auth.users VALUES($1,'ada@example.com',now())",
      [id],
    );
    await db.query(
      "INSERT INTO profiles(user_id, display_name) VALUES($1, 'Ada')",
      [id],
    );

    const finish = (links, extras = {}) => {
      const name = extras.display_name ?? "Ada";
      const photo = extras.avatar_url === undefined ? "https://cdn.example/ada.jpg" : extras.avatar_url;
      return db.query(
        "UPDATE profiles SET onboarding_completed=true, access_status='pending', display_name=$2, avatar_url=$3, social_links=$4::jsonb WHERE user_id=$1",
        [id, name, photo, JSON.stringify(links)],
      );
    };

    await assert.rejects(finish({}), /social profile OR website\/portfolio URL is required/);
    await assert.rejects(finish({ social_profile: "@ada" }, { avatar_url: null }), /Add a photo to continue/);
    await assert.rejects(finish({ social_profile: "@ada" }, { display_name: "ada@example.com" }), /not your email/);
    await assert.rejects(finish({ social_profile: "javascript:alert(1)" }), /Instagram handle or a public social URL/);
    await assert.rejects(finish({ website: "@ada" }), /valid website or portfolio URL/);

    await finish({ social_profile: "@ada" });
    let row = (await db.query("SELECT social_links, avatar_url, display_name FROM profiles WHERE user_id=$1", [id])).rows[0];
    assert.equal(row.social_links.social_profile, "https://instagram.com/ada");
    assert.equal(row.display_name, "Ada");

    await db.query("UPDATE profiles SET onboarding_completed=false, social_links='{}', avatar_url=NULL WHERE user_id=$1", [id]);
    await finish({ social_profile: "ada.loves" });
    row = (await db.query("SELECT social_links->>'social_profile' AS social FROM profiles WHERE user_id=$1", [id])).rows[0];
    assert.equal(row.social, "https://instagram.com/ada.loves");

    await db.query("UPDATE profiles SET onboarding_completed=false, social_links='{}' WHERE user_id=$1", [id]);
    await finish({ instagram: "instagram.com/ada" });
    row = (await db.query("SELECT social_links->>'instagram' AS instagram FROM profiles WHERE user_id=$1", [id])).rows[0];
    assert.equal(row.instagram, "https://instagram.com/ada");

    await db.query("UPDATE profiles SET onboarding_completed=false, social_links='{}' WHERE user_id=$1", [id]);
    await finish({ social_profile: "https://www.instagram.com/ada" });

    await db.query("UPDATE profiles SET onboarding_completed=false, social_links='{}' WHERE user_id=$1", [id]);
    await finish({ website: "https://portfolio.example.com/" });
    row = (await db.query("SELECT social_links->>'website' AS website FROM profiles WHERE user_id=$1", [id])).rows[0];
    assert.equal(row.website, "https://portfolio.example.com/");

    const unverified = "00000000-0000-4000-8000-000000000202";
    await db.query("INSERT INTO auth.users VALUES($1,'late@example.com',NULL)", [unverified]);
    await db.query("INSERT INTO profiles(user_id, display_name) VALUES($1, 'Lou')", [unverified]);
    await assert.rejects(
      db.query(
        "UPDATE profiles SET onboarding_completed=true, avatar_url=$3, social_links=$2::jsonb WHERE user_id=$1",
        [unverified, JSON.stringify({ website: "https://portfolio.example.com/" }), "https://cdn.example/lou.jpg"],
      ),
      /Verify your account email/,
    );

    await assert.rejects(
      db.query("UPDATE profiles SET display_name='jobs@example.com' WHERE user_id=$1", [id]),
      /not your email/,
    );
    await db.query("UPDATE profiles SET display_name='Studio Alias' WHERE user_id=$1", [id]);
  } finally {
    await db.close();
  }
});
