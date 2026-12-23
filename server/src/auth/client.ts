import { NodeOAuthClient } from "@atproto/oauth-client-node";

import { postgresRequestLock } from "./request-lock";
import { SessionStore, StateStore } from "./storage";

import type { Database } from "#/database/db";

import { APP_NAME } from "#/lib/brand";
import { OAUTH_SCOPE } from "#/lib/contracts";
import { env } from "#/lib/env";
import { withFetchNodePatchDiagnostic } from "#/lib/assert-fetch-node-patch";

export const createClient = async (db: Database) => {
  const publicUrl = env.PUBLIC_URL;
  const url = publicUrl || `http://127.0.0.1:${env.PORT}`;

  // Production serves the API behind Caddy at /api; local dev at the root.
  const urlWithAPI = publicUrl ? `${url}/api` : url;
  const enc = encodeURIComponent;
  return withFetchNodePatchDiagnostic(
    () =>
      new NodeOAuthClient({
        // Windows DNS often fails to resolve TXT records for custom handles.
        fallbackNameservers: ["8.8.8.8", "1.1.1.1"],
        clientMetadata: {
          client_name: `${APP_NAME} App`,
          client_id: publicUrl
            ? `${url}/client-metadata.json`
            : `http://localhost?redirect_uri=${enc(`${urlWithAPI}/oauth/callback`)}&scope=${enc(OAUTH_SCOPE)}`,
          client_uri: url,
          redirect_uris: [`${urlWithAPI}/oauth/callback`],
          scope: OAUTH_SCOPE,
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          application_type: "web",
          token_endpoint_auth_method: "none",
          dpop_bound_access_tokens: true,
        },
        stateStore: new StateStore(db),
        sessionStore: new SessionStore(db),
        requestLock: env.POSTGRESQL_URL ? postgresRequestLock(db) : undefined,
      })
  );
};
