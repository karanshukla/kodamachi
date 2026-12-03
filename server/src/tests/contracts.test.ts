import assert from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "bun:test";

import { LEXICON_NSID, OAUTH_SCOPE } from "../lib/contracts";

const CLIENT_METADATA_PATH = join(import.meta.dir, "../../../client/public/client-metadata.json");

// Literal on purpose: composing OAUTH_SCOPE must reproduce it exactly, or every user is silently logged out.
const REGISTERED_SCOPE =
  "atproto repo:app.bsky.feed.post repo:app.navyfragen.message blob:image/* rpc:app.bsky.actor.getProfile?aud=* rpc:app.bsky.graph.getFollows?aud=* space:app.kodamachi.inbox?manage=create&manage=update";

describe("OAuth contract", () => {
  it("composes the scope byte-for-byte as registered", () => {
    assert.strictEqual(OAUTH_SCOPE, REGISTERED_SCOPE);
  });

  it("declares in client-metadata.json exactly the scope the server requests", () => {
    const metadata = JSON.parse(readFileSync(CLIENT_METADATA_PATH, "utf8"));
    assert.strictEqual(metadata.scope, OAUTH_SCOPE);
  });

  it("serves client_id and every redirect URI from the client_uri origin", () => {
    const metadata = JSON.parse(readFileSync(CLIENT_METADATA_PATH, "utf8"));
    const origin = new URL(metadata.client_uri).origin;
    assert.strictEqual(new URL(metadata.client_id).origin, origin);
    for (const uri of metadata.redirect_uris) assert.strictEqual(new URL(uri).origin, origin);
  });

  it("names the collection that existing PDS records were written under", () => {
    assert.strictEqual(LEXICON_NSID, "app.navyfragen.message");
  });
});
