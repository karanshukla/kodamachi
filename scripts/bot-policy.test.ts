import assert from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "bun:test";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const policy = JSON.parse(readFileSync(join(repoRoot, "anubis", "botPolicy.json"), "utf8"));

const BROWSER_UA =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36";

/** First matching rule wins, as in Anubis; `import` entries only classify non-Mozilla agents, so skipping them is safe. */
function verdict(path: string, userAgent = BROWSER_UA): string {
  for (const rule of policy.bots) {
    if (rule.import) continue;
    if (rule.path_regex && !new RegExp(rule.path_regex).test(path)) continue;
    if (rule.user_agent_regex && !new RegExp(rule.user_agent_regex).test(userAgent)) continue;
    if (!rule.path_regex && !rule.user_agent_regex) continue;
    return rule.action;
  }
  return "ALLOW";
}

describe("anubis bot policy", () => {
  // Challenged precache fetches clobber each other's Set-Cookie and fail with double_spend.
  describe("static assets versus documents", () => {
    test("allows a content-hashed bundle", () => {
      assert.equal(verdict("/assets/index-DeIhOTij.js"), "ALLOW");
      assert.equal(verdict("/assets/index-CyAS1slt.css"), "ALLOW");
    });

    test("challenges an app route", () => {
      assert.equal(verdict("/"), "CHALLENGE");
      assert.equal(verdict("/messages"), "CHALLENGE");
    });

    test("allows the precached app shell", () => {
      assert.equal(verdict("/index.html"), "ALLOW");
    });

    test("allows a mascot sprite", () => {
      assert.equal(verdict("/mascot/idle.webp"), "ALLOW");
    });

    test("challenges a webp outside the mascot directory", () => {
      assert.equal(verdict("/other/idle.webp"), "CHALLENGE");
    });

    test("challenges a profile path, which is what the OG shim answers", () => {
      assert.equal(verdict("/profile/someone.bsky.social"), "CHALLENGE");
    });
  });

  describe("generated filenames", () => {
    test("allows the manifest vite-plugin-pwa actually emits", () => {
      assert.equal(verdict("/manifest.webmanifest"), "ALLOW");
    });

    test("allows the service worker", () => {
      assert.equal(verdict("/sw.js"), "ALLOW");
    });
  });

  test("allows every file shipped in client/public", () => {
    const publicDir = join(repoRoot, "client", "public");
    const files = readdirSync(publicDir, { recursive: true, encoding: "utf8" }).filter((name) =>
      statSync(join(publicDir, name)).isFile()
    );
    const challenged = files.filter(
      (name) => verdict(`/${name}`) !== "ALLOW" && !name.endsWith(".html")
    );

    assert.deepEqual(challenged, []);
  });

  test("still allows the Bluesky card crawler by user agent", () => {
    assert.equal(verdict("/profile/someone.bsky.social", "Bluesky Cardyb/1.1"), "ALLOW");
  });

  test("denies GLM, Kimi and Qwen agents on every path, assets included", () => {
    for (const userAgent of [
      "Mozilla/5.0 (compatible; ChatGLM-Spider/1.0; +https://www.zhipuai.cn)",
      "Mozilla/5.0 (compatible; Kimi-User/1.0)",
      "Mozilla/5.0 (compatible; KimiBot/1.0)",
      "Mozilla/5.0 (compatible; MoonshotBot/1.0)",
      "Mozilla/5.0 (compatible; QwenBot/1.0)",
      "Mozilla/5.0 (compatible; TongyiBot/1.0)",
    ]) {
      assert.equal(verdict("/profile/someone.bsky.social", userAgent), "DENY", userAgent);
      assert.equal(verdict("/assets/index-DeIhOTij.js", userAgent), "DENY", userAgent);
    }
  });

  test("denies agent harnesses that name themselves, assets included", () => {
    for (const userAgent of [
      "Mozilla/5.0 (compatible; HermesAgent/1.0)",
      "hermes-agent/1.0",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OpenCode-User/1.0; +https://opencode.ai",
      "kilo",
      "kilo/7.0.0",
      "Kilo-Code/7.0.0",
      "kilocode/7.0.0",
      "qwen/0.20.0 (+https://qwenlm.github.io/qwen-code-docs/)",
      "QwenCode/0.20.0 (linux; x64)",
      "crush/1.0",
      "Mozilla./5.0 (Aider/0.86.0 +https://aider.chat)",
      "Mozilla/5.0 (compatible; AgentBot/1.0)",
      "Mozilla/5.0 (compatible; Crawl4AI/1.0)",
    ]) {
      assert.equal(verdict("/profile/someone.bsky.social", userAgent), "DENY", userAgent);
      assert.equal(verdict("/assets/index-DeIhOTij.js", userAgent), "DENY", userAgent);
    }
  });

  describe("HTTP library user agents", () => {
    const libraries = [
      "python-requests/2.32.3",
      "Python-urllib/3.12",
      "aiohttp/3.10.5",
      "python-httpx/0.27.0",
      "node",
      "axios/1.7.7",
      "Go-http-client/1.1",
      "curl/8.9.1",
      "Wget/1.24.5",
      "Bun/1.4.4",
    ];

    test("denies app routes", () => {
      for (const userAgent of libraries) {
        assert.equal(verdict("/profile/someone.bsky.social", userAgent), "DENY", userAgent);
        assert.equal(verdict("/", userAgent), "DENY", userAgent);
      }
    });

    // A PDS fetches the OAuth client metadata with a plain runtime user agent.
    test("still allows static files such as the OAuth client metadata", () => {
      for (const userAgent of libraries) {
        assert.equal(verdict("/client-metadata.json", userAgent), "ALLOW", userAgent);
        assert.equal(verdict("/robots.txt", userAgent), "ALLOW", userAgent);
      }
    });

    test("does not catch a browser or a named crawler", () => {
      assert.equal(verdict("/"), "CHALLENGE");
      assert.equal(verdict("/profile/someone.bsky.social", "Bluesky Cardyb/1.1"), "ALLOW");
    });
  });

  test("keeps serving challenges as 200, which the SW guard depends on", () => {
    assert.equal(policy.status_codes.CHALLENGE, 200);
  });
});

// Probe rules match on path alone and precede every ALLOW, so the verdict never depends on the scanner's user agent.
describe("credential and CMS probes", () => {
  const SCANNER_UA =
    "Mozilla/5.0 (compatible; Claude-User/1.0; +https://www.anthropic.com/claude-user)";

  describe("dotenv files", () => {
    test("denies the .env family wherever it is nested", () => {
      for (const path of [
        "/.env",
        "/.env.bak",
        "/.env.old",
        "/.env.swp",
        "/.env.example",
        "/app/.env",
        "/v1/.env",
        "/backend/.env",
      ]) {
        assert.equal(verdict(path), "DENY", path);
      }
    });

    test("still allows the client metadata document the OAuth flow needs", () => {
      assert.equal(verdict("/client-metadata.json"), "ALLOW");
    });
  });

  describe("path traversal", () => {
    test("denies Vite @fs traversal and /proc reads", () => {
      for (const path of [
        "/@fs/../../../../../root/.env",
        "/@fs/proc/self/environ",
        "/@fs/proc/1/environ",
        "/@vite/env",
        "/uploads../.env",
        "/img../.env",
      ]) {
        assert.equal(verdict(path), "DENY", path);
      }
    });

    test("still allows a content-hashed bundle, which has no dot-dot in it", () => {
      assert.equal(verdict("/assets/index-DeIhOTij.js"), "ALLOW");
    });
  });

  describe("version control and CMS", () => {
    test("denies .git and WordPress probes, including doubled slashes", () => {
      for (const path of [
        "/.git/config",
        "//wp-includes/ID3/license.txt",
        "//blog/wp-includes/wlwmanifest.xml",
        "/wp/wp-login.php",
        "/wp-config.php",
        "//xmlrpc.php",
        "/config.php",
        "/config.php.bak",
      ]) {
        assert.equal(verdict(path), "DENY", path);
      }
    });

    test("still allows the sitemap, whose .xml the CMS rules must not claim", () => {
      assert.equal(verdict("/sitemap.xml"), "ALLOW");
      assert.equal(verdict("/robots.txt"), "ALLOW");
    });
  });

  describe("keys and cloud credentials", () => {
    test("denies key material and provider credential files", () => {
      for (const path of [
        "/id_dsa",
        "/id_rsa",
        "/private-key",
        "/server.key",
        "/@fs/proc/self/cwd/.aws/credentials",
        "/@fs/root/.config/gcloud/credentials.db",
        "/@fs/home/ubuntu/.anthropic/config.json",
        "/@fs/root/.openai/config.json",
        "/@fs/home/ubuntu/.oci/config",
        "/config/database.yml",
        "/config/secrets.yml",
        "/bootstrap.yml",
      ]) {
        assert.equal(verdict(path), "DENY", path);
      }
    });

    test("still allows the precached app shell", () => {
      assert.equal(verdict("/index.html"), "ALLOW");
      assert.equal(verdict("/manifest.webmanifest"), "ALLOW");
    });
  });

  test("denies a probe regardless of the user agent it wears", () => {
    assert.equal(verdict("/@fs/.env", SCANNER_UA), "DENY");
    assert.equal(verdict("/@fs/.env", "Bluesky Cardyb/1.1"), "DENY");
    assert.equal(verdict("/.aws/credentials", SCANNER_UA), "DENY");
  });

  test("does not deny .well-known, which is not a probe prefix", () => {
    assert.notEqual(verdict("/.well-known/atproto-did"), "DENY");
  });

  // User-agent DENYs may sit behind the static ALLOW on purpose; see http-libraries.
  test("keeps every path DENY rule ahead of the first ALLOW, so none can be shadowed", () => {
    const named = policy.bots.filter((rule: { import?: string }) => !rule.import);
    const lastDeny = named.findLastIndex(
      (rule: { action: string; path_regex?: string }) => rule.action === "DENY" && rule.path_regex
    );
    const firstAllow = named.findIndex((rule: { action: string }) => rule.action === "ALLOW");

    assert.ok(
      lastDeny < firstAllow,
      `DENY at ${lastDeny} must precede first ALLOW at ${firstAllow}`
    );
  });
});
