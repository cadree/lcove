// Message reactions and multi-photo messages on a throwaway Postgres (PGlite),
// with prod's chat, block and project-chat rules (item-invites fixture): who
// sees and leaves reactions, blocks, the pending-member gate, the realtime
// publication, the photo list shape, unsend, re-applying, and the rollback.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { addUser, as, inviteDb } from "./item-invites-fixture.mjs";

const MIGRATION = "supabase/migrations/20261128150000_message_reactions_and_photos.sql";
const ROLLBACK = "supabase/rollbacks/20261128150000_message_reactions_and_photos.down.sql";

const { db } = await inviteDb();
await db.exec(`
 CREATE TABLE public.test_pending(user_id uuid PRIMARY KEY);
 CREATE FUNCTION public.ether_member_approved() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
   SELECT NOT EXISTS (SELECT 1 FROM public.test_pending WHERE user_id = auth.uid()) $$;
 GRANT EXECUTE ON FUNCTION public.ether_member_approved() TO authenticated;
 CREATE PUBLICATION supabase_realtime;
 GRANT DELETE ON public.messages TO authenticated;
`);
const migration = await readFile(MIGRATION, "utf8");
await db.exec(migration);
await db.exec(migration);

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ME = id(1), PEER = id(2), OUTSIDER = id(3), BLOCKER = id(4), OWNER = id(5), PENDING = id(6);
for (const [uid, name] of [[ME, "Cadre"], [PEER, "Kofi"], [OUTSIDER, "Sol"], [BLOCKER, "Rae"], [OWNER, "Jade"], [PENDING, "New"]]) {
  await addUser(db, uid, name);
}
await db.query("INSERT INTO public.test_pending VALUES($1)", [PENDING]);

let checks = 0;
const ok = (label) => console.log(`ok ${++checks} - ${label}`);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const root = async () => db.exec("RESET ROLE");
const fails = async (sql, args, pattern) => {
  await assert.rejects(db.query(sql, args), pattern);
};

await root();
const group = (await one("INSERT INTO public.conversations(type,name,created_by) VALUES('group','Lighting crew',$1) RETURNING id", [ME])).id;
for (const uid of [ME, PEER, BLOCKER, PENDING]) {
  await q("INSERT INTO public.conversation_participants(conversation_id,user_id) VALUES($1,$2)", [group, uid]);
}
const project = (await one("INSERT INTO public.projects(creator_id,title) VALUES($1,'Night Shoot') RETURNING id", [OWNER])).id;
await q("INSERT INTO public.project_applications(project_id,applicant_id,status) VALUES($1,$2,'accepted'),($1,$3,'accepted')", [project, ME, PEER]);
const projectChat = (await one("SELECT id FROM public.conversations WHERE project_id=$1 AND parent_conversation_id IS NULL", [project])).id;
// The owner reads the project chat as its owner; drop any participant row so this
// checks the read-only owner view.
await q("DELETE FROM public.conversation_participants WHERE conversation_id=$1 AND user_id=$2", [projectChat, OWNER]);
const fromPeer = (await one("INSERT INTO public.messages(conversation_id,sender_id,content) VALUES($1,$2,'Who has the extension cord?') RETURNING id", [group, PEER])).id;
const fromMe = (await one("INSERT INTO public.messages(conversation_id,sender_id,content) VALUES($1,$2,'I do') RETURNING id", [group, ME])).id;
const inProject = (await one("INSERT INTO public.messages(conversation_id,sender_id,content) VALUES($1,$2,'Call time 6') RETURNING id", [projectChat, PEER])).id;

const react = (message, emoji) => q("INSERT INTO public.message_reactions(message_id,user_id,emoji) VALUES($1,auth.uid(),$2) RETURNING id, conversation_id", [message, emoji]);
const visible = async () => (await q("SELECT user_id, emoji FROM public.message_reactions ORDER BY created_at, emoji")).map((r) => `${r.user_id.slice(-1)}${r.emoji}`);

await as(db, "authenticated", ME);
const [heart] = await react(fromPeer, "❤️");
assert.equal(heart.conversation_id, group);
await react(fromPeer, "👍");
await react(inProject, "🔥");
ok("a participant reacts to a live message; the chat id is filled from the message");
await fails("INSERT INTO public.message_reactions(message_id,user_id,emoji) VALUES($1,auth.uid(),'❤️')", [fromPeer], /duplicate key|message_reactions_once/);
ok("the same emoji once per member and message");
await fails("INSERT INTO public.message_reactions(message_id,user_id,emoji) VALUES($1,auth.uid(),'💩')", [fromPeer], /check constraint/);
await fails("INSERT INTO public.message_reactions(message_id,user_id,emoji) VALUES($1,auth.uid(),'like')", [fromPeer], /check constraint/);
ok("only the fixed emoji set is accepted");
await fails("INSERT INTO public.message_reactions(message_id,user_id,emoji,conversation_id) VALUES($1,auth.uid(),'😂',$2)", [fromPeer, projectChat], /permission denied/);
await fails("INSERT INTO public.message_reactions(message_id,user_id,emoji) VALUES($1,$2,'😂')", [fromPeer, PEER], /row-level security/);
ok("members cannot file a reaction under another chat or as someone else");
await fails("UPDATE public.message_reactions SET emoji='😂' WHERE id=$1", [heart.id], /permission denied/);
ok("reactions cannot be edited in place (remove and add instead)");

await as(db, "authenticated", OUTSIDER);
assert.deepEqual(await visible(), []);
await fails("INSERT INTO public.message_reactions(message_id,user_id,emoji) VALUES($1,auth.uid(),'❤️')", [fromPeer], /row-level security/);
ok("someone outside the chat sees no reactions and cannot react");

await as(db, "authenticated", PEER);
assert.deepEqual(await visible(), ["1❤️", "1👍", "1🔥"]);
await react(fromMe, "😂");
await react(fromPeer, "😮");
const deleted = await q("DELETE FROM public.message_reactions WHERE user_id=$1 RETURNING id", [ME]);
assert.equal(deleted.length, 0);
ok("the other participant sees my reactions, reacts back, and cannot remove mine");

await as(db, "authenticated", OWNER);
assert.deepEqual(await visible(), ["1🔥"]);
await fails("INSERT INTO public.message_reactions(message_id,user_id,emoji) VALUES($1,auth.uid(),'❤️')", [inProject], /row-level security/);
ok("a project owner reading the project chat sees its reactions but cannot react without joining");

await as(db, "authenticated", PENDING);
assert.deepEqual(await visible(), []);
await fails("INSERT INTO public.message_reactions(message_id,user_id,emoji) VALUES($1,auth.uid(),'❤️')", [fromPeer], /row-level security/);
ok("a member still pending approval sees and leaves no reactions");

await root();
await q("INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES($1,$2)", [BLOCKER, ME]);
await as(db, "authenticated", BLOCKER);
assert.deepEqual(await visible(), ["2😮"]);
ok("after a block, the blocker sees neither the blocked member's reactions nor any on their messages");
await as(db, "authenticated", ME);
assert.deepEqual(await visible(), ["1❤️", "1👍", "1🔥", "2😂", "2😮"]);
await fails("INSERT INTO public.message_reactions(message_id,user_id,emoji) VALUES($1,auth.uid(),'😢')", [fromPeer], /row-level security/);
ok("a member blocked by someone in the chat cannot react there (same rule as sending)");
await root();
await q("DELETE FROM public.user_blocks");

await as(db, "authenticated", ME);
assert.equal((await q("DELETE FROM public.message_reactions WHERE id=$1 RETURNING id", [heart.id])).length, 1);
assert.deepEqual(await visible(), ["1👍", "1🔥", "2😂", "2😮"]);
ok("a member removes their own reaction (tap again to toggle)");

// Photos
const photo = (n) => `https://x.supabase.co/storage/v1/object/public/media/${ME}/${group}/p${n}.jpg`;
const photos = (n) => Array.from({ length: n }, (_, i) => photo(i + 1));
const sendPhotos = (urls, first = urls[0], type = "image") =>
  q("INSERT INTO public.messages(conversation_id,sender_id,media_url,media_urls,media_type) VALUES($1,auth.uid(),$2,$3,$4) RETURNING id", [group, first, urls, type]);
const album = (await sendPhotos(photos(4)))[0].id;
await sendPhotos(photos(10));
await sendPhotos(photos(1));
ok("a message carries 1 to 10 photos with the first one in media_url");
await fails("INSERT INTO public.messages(conversation_id,sender_id,media_url,media_urls,media_type) VALUES($1,auth.uid(),$2,$3,'image')", [group, photo(1), photos(11)], /messages_media_urls_shape/);
await fails("INSERT INTO public.messages(conversation_id,sender_id,media_url,media_urls,media_type) VALUES($1,auth.uid(),$2,$3,'image')", [group, photo(2), photos(3)], /messages_media_urls_shape/);
await fails("INSERT INTO public.messages(conversation_id,sender_id,media_url,media_urls,media_type) VALUES($1,auth.uid(),$2,$3,'video')", [group, photo(1), photos(2)], /messages_media_urls_shape/);
await fails("INSERT INTO public.messages(conversation_id,sender_id,media_url,media_urls,media_type) VALUES($1,auth.uid(),$2,$3,'image')", [group, photo(1), [photo(1), null]], /messages_media_urls_shape/);
await fails("INSERT INTO public.messages(conversation_id,sender_id,media_url,media_urls,media_type) VALUES($1,auth.uid(),$2,'{}','image')", [group, photo(1)], /messages_media_urls_shape/);
ok("no more than 10 photos, no empty list or gaps, images only, and media_url must be the first");
const single = await one("INSERT INTO public.messages(conversation_id,sender_id,media_url,media_type) VALUES($1,auth.uid(),$2,'image') RETURNING media_urls", [group, photo(9)]);
assert.equal(single.media_urls, null);
ok("one-photo messages from older builds are unchanged (media_urls stays empty)");

await as(db, "authenticated", PEER);
assert.deepEqual((await one("SELECT media_urls FROM public.messages WHERE id=$1", [album])).media_urls, photos(4));
await react(album, "🔥");
await as(db, "authenticated", ME);
await q("UPDATE public.messages SET deleted_at=now() WHERE id=$1", [album]);
await as(db, "authenticated", PEER);
const tomb = await one("SELECT content, media_url, media_urls, media_type FROM public.messages WHERE id=$1", [album]);
assert.deepEqual(tomb, { content: null, media_url: null, media_urls: null, media_type: null });
assert.ok(!(await visible()).some((r) => r === "2🔥"));
ok("unsending a photo message empties all its photos for everyone and drops its reactions");
await fails("INSERT INTO public.message_reactions(message_id,user_id,emoji) VALUES($1,auth.uid(),'❤️')", [album], /row-level security/);
ok("nobody can react to an unsent message");

await root();
const pub = await q("SELECT tablename FROM pg_publication_tables WHERE pubname='supabase_realtime' AND tablename='message_reactions'");
assert.equal(pub.length, 1);
ok("reactions are in the realtime publication (and re-applying the migration is harmless)");

await db.exec(await readFile(ROLLBACK, "utf8"));
assert.equal((await one("SELECT to_regclass('public.message_reactions') t")).t, null);
assert.equal((await q("SELECT 1 FROM information_schema.columns WHERE table_name='messages' AND column_name='media_urls'")).length, 0);
await as(db, "authenticated", ME);
const left = await one("INSERT INTO public.messages(conversation_id,sender_id,content,media_url,media_type) VALUES($1,auth.uid(),'bye',$2,'image') RETURNING id", [group, photo(1)]);
await q("UPDATE public.messages SET deleted_at=now() WHERE id=$1", [left.id]);
await root();
assert.deepEqual(await one("SELECT content, media_url FROM public.messages WHERE id=$1", [left.id]), { content: null, media_url: null });
ok("rollback drops reactions and media_urls, and unsend still works as before");

console.log(`1..${checks}`);
