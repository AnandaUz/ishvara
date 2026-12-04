export interface IEdgeRedirectValue {
  targetUrl: string;
  projectId: number;
}

export interface IEdgeSyncResult {
  synced: boolean;
  reason?: string;
}

interface EdgeConfigPatchItem {
  operation: "upsert" | "delete";
  key: string;
  value?: IEdgeRedirectValue;
}

function getEdgeConfigCredentials(): {
  edgeConfigId: string;
  apiToken: string;
  teamId?: string;
} | null {
  const edgeConfigId = process.env.VERCEL_EDGE_CONFIG_ID?.trim();
  const apiToken = process.env.VERCEL_API_TOKEN?.trim();
  if (!edgeConfigId || !apiToken) return null;

  const teamId = process.env.VERCEL_TEAM_ID?.trim();
  return { edgeConfigId, apiToken, ...(teamId && { teamId }) };
}

export function isEdgeConfigConfigured(): boolean {
  return getEdgeConfigCredentials() !== null;
}

/**
 * Applies a batch of upsert/delete operations to Vercel Edge Config.
 */
export async function patchEdgeConfigItems(
  items: EdgeConfigPatchItem[],
): Promise<IEdgeSyncResult> {
  if (items.length === 0) return { synced: true };

  const creds = getEdgeConfigCredentials();
  if (!creds) {
    console.warn("[EdgeConfig] Missing VERCEL_EDGE_CONFIG_ID or VERCEL_API_TOKEN");
    return { synced: false, reason: "missing_env" };
  }

  const query = creds.teamId ? `?teamId=${encodeURIComponent(creds.teamId)}` : "";
  const url = `https://api.vercel.com/v1/edge-config/${encodeURIComponent(creds.edgeConfigId)}/items${query}`;

  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${creds.apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ items }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Vercel Edge Config sync failed (${response.status}): ${text}`);
  }

  return { synced: true };
}
