import type { PluginContext } from "@paperclipai/plugin-sdk";
import type { Delivery, Profile } from "./contracts.js";
import type { Row, Snapshot } from "./delivery.js";

export function handoffs(db: PluginContext["db"]) {
  const table = db.namespace + ".handoffs";
  return {
    async list(companyId: string, projectId: string, profile: Profile, ids: string[]) {
      if (!ids.length) return new Map<string, Row>();
      const rows = await db.query<Row>(
        `SELECT issue_id, version, snapshot FROM ${table}
         WHERE company_id = $1 AND project_id = $2 AND profile = $3
           AND issue_id IN (${ids.map((_, index) => "$" + (index + 4)).join(", ")})`,
        [companyId, projectId, profile, ...ids],
      );
      return new Map(rows.map(row => [row.issue_id, row]));
    },

    // A single conditional write elects the sender even across multiple workers.
    async save(current: Delivery, snapshot: Snapshot) {
      const { companyId, projectId, profile, issueId, version } = current;
      // Bind as text first. Some PostgreSQL clients JSON-encode an already serialized jsonb parameter.
      const params = [companyId, projectId, profile, issueId, JSON.stringify(snapshot)];
      const result = version === 0
        ? await db.execute(
          `INSERT INTO ${table} (company_id, project_id, profile, issue_id, snapshot, version)
           VALUES ($1, $2, $3, $4, $5::text::jsonb, 1) ON CONFLICT DO NOTHING`, params)
        : await db.execute(
          `UPDATE ${table} SET snapshot = $5::text::jsonb, version = version + 1
           WHERE company_id = $1 AND project_id = $2 AND profile = $3 AND issue_id = $4 AND version = $6`,
          [...params, version]);
      if (result.rowCount !== 1) throw new Error("Handoff changed. Refresh before saving.");
      return { ...current, ...snapshot, version: version + 1 };
    },
  };
}
