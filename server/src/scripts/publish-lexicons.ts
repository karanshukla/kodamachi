/**
 * Publishes the app's lexicons to the AT Protocol network: app.navyfragen.message and
 * the inbox space (app.kodamachi.inbox and its question and answer records).
 *
 * Each NSID is resolved through a DNS TXT record on its authority domain (the NSID
 * without its last segment, reversed, under `_lexicon.`), so set the records this
 * prints (`_lexicon.<authority> TXT "did=<your-DID>"`) or a PDS cannot resolve them.
 * A PDS that supports spaces refuses the `space:app.kodamachi.inbox` OAuth scope
 * ("Unable to retrieve space declarations") until the space type resolves.
 *
 * Usage:
 *   LEXICON_AUTHORITY_HANDLE=you.bsky.social \
 *   LEXICON_AUTHORITY_PASSWORD=your-app-password \
 *   LEXICON_AUTHORITY_PDS=https://bsky.social \
 *   npm run publish-lexicons
 *
 * LEXICON_AUTHORITY_PDS defaults to https://bsky.social.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { AtpAgent } from "@atproto/api";

async function main() {
  const handle = process.env.LEXICON_AUTHORITY_HANDLE;
  const password = process.env.LEXICON_AUTHORITY_PASSWORD;
  const pdsUrl = process.env.LEXICON_AUTHORITY_PDS ?? "https://bsky.social";

  if (!handle || !password) {
    console.error(
      "Error: LEXICON_AUTHORITY_HANDLE and LEXICON_AUTHORITY_PASSWORD must be set.\n" +
        "See the script header for usage."
    );
    process.exit(1);
  }

  const agent = new AtpAgent({ service: pdsUrl });
  await agent.login({ identifier: handle, password });

  const did = agent.did;
  console.log(`Logged in as ${handle} (${did})`);

  const lexiconsDir = join(fileURLToPath(import.meta.url), "../../../lexicons");
  // The records go first so the space type never names a collection that
  // does not resolve yet.
  const files = [
    "message.json",
    "space/app.kodamachi.inbox.question.json",
    "space/app.kodamachi.inbox.answer.json",
    "space/app.kodamachi.inbox.json",
  ];
  const authorities = new Set<string>();

  for (const file of files) {
    const lexicon = JSON.parse(readFileSync(join(lexiconsDir, file), "utf-8"));
    const nsid = lexicon.id as string;
    authorities.add(nsid.split(".").slice(0, -1).reverse().join("."));

    await agent.com.atproto.repo.putRecord({
      repo: did!,
      collection: "com.atproto.lexicon.schema",
      rkey: nsid,
      record: { $type: "com.atproto.lexicon.schema", ...lexicon },
      validate: false,
    });
    console.log(`Published ${nsid} → at://${did}/com.atproto.lexicon.schema/${nsid}`);
  }

  console.log("\nDNS records to have in place:");
  for (const authority of authorities) {
    console.log(`  _lexicon.${authority}  TXT  "did=${did}"`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
