import assert from "node:assert";
import { test, describe, beforeEach, mock } from "bun:test";

import type { Agent } from "@atproto/lex-client";
import type { SpaceRefString } from "@atproto/lex-space";

import { InboxSpaceProvisioner, type SpaceApi } from "../services/inbox-space-provisioner";
import { MemoryInboxSpaceDirectory, spaceOf } from "./helpers/memory-inbox-space-directory";

const ALICE = "did:plc:alice";
const BOT = "did:plc:bot";
const agent = {} as Agent;

describe("InboxSpaceProvisioner", () => {
  let directory: MemoryInboxSpaceDirectory;
  let existing: SpaceRefString | undefined;
  let api: { [K in keyof SpaceApi]: ReturnType<typeof mock<SpaceApi[K]>> };
  let provisioner: InboxSpaceProvisioner;

  beforeEach(() => {
    directory = new MemoryInboxSpaceDirectory();
    existing = undefined;
    api = {
      findExisting: mock(async () => existing),
      create: mock(async () => spaceOf(ALICE)),
      addWriter: mock(async () => {}),
    };
    provisioner = new InboxSpaceProvisioner(directory, async () => BOT, api);
  });

  test("creates a space and adds the bot", async () => {
    const space = await provisioner.ensure(ALICE, agent);

    assert.strictEqual(space, spaceOf(ALICE));
    assert.strictEqual(api.create.mock.calls.length, 1);
    assert.deepStrictEqual(api.addWriter.mock.calls[0].slice(1), [spaceOf(ALICE), BOT]);
    assert.strictEqual(await directory.spaceFor(ALICE), spaceOf(ALICE));
  });

  test("reuses an existing space", async () => {
    existing = spaceOf(ALICE);

    await provisioner.ensure(ALICE, agent);

    assert.strictEqual(api.create.mock.calls.length, 0);
    assert.strictEqual(api.addWriter.mock.calls.length, 1);
    assert.strictEqual(await directory.spaceFor(ALICE), spaceOf(ALICE));
  });

  test("returns a recorded space without calling the space host", async () => {
    directory.spaces.set(ALICE, spaceOf(ALICE));

    assert.strictEqual(await provisioner.ensure(ALICE, agent), spaceOf(ALICE));
    assert.strictEqual(api.findExisting.mock.calls.length, 0);
    assert.strictEqual(api.addWriter.mock.calls.length, 0);
  });

  test("returns the space a racing sign-in recorded first", async () => {
    api.create.mockImplementationOnce(async () => {
      directory.spaces.set(ALICE, spaceOf("did:plc:winner"));
      return spaceOf(ALICE);
    });

    assert.strictEqual(await provisioner.ensure(ALICE, agent), spaceOf("did:plc:winner"));
  });

  test("records nothing when adding the bot fails, so the next login retries", async () => {
    api.addWriter.mockImplementationOnce(async () => {
      throw new Error("space host down");
    });

    await assert.rejects(() => provisioner.ensure(ALICE, agent));
    assert.strictEqual(await directory.spaceFor(ALICE), undefined);
  });
});
