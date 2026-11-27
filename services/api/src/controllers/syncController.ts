import type { Request, Response } from 'express';
import { query } from '../db.js';
import { ExpressError } from '../utils/ExpressError.js';
import { tryDb } from '../utils/dbFallback.js';

export const syncController = {
  async listOperations(req: Request, res: Response) {
    const userId = req.auth?.userId;
    if (!userId) throw new ExpressError(401, 'Unauthorized: Authentication required', 'UNAUTHORIZED');

    const since = req.query.since?.toString();
    const rows = await tryDb('Sync Operations GET', () =>
      query(
        `SELECT operation_id AS "id", entity, entity_id AS "entityId", operation,
                payload, client_updated_at AS "clientUpdatedAt", created_at AS "createdAt"
         FROM sync_operations WHERE user_id=$1 ${since ? 'AND created_at > $2' : ''}
         ORDER BY created_at ASC LIMIT 500`,
        since ? [userId, since] : [userId],
      ),
    );
    res.json({ ok: true, operations: rows ?? [], offline: rows === null });
  },
};
