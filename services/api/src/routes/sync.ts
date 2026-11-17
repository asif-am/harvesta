import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db.js';

const router = Router();

const operationSchema = z.object({
  id: z.string().uuid(),
  entity: z.enum(['farm', 'field', 'crop', 'soil']),
  operation: z.enum(['upsert', 'delete']),
  entityId: z.string().uuid(),
  updatedAt: z.string().datetime().optional(),
  payload: z.record(z.string(), z.unknown()).default({}),
});

const batchSchema = z.object({
  operations: z.array(operationSchema).min(1).max(100),
});

async function ownsEntity(entity: string, id: string, userId: string) {
  const rows = entity === 'farm'
    ? await query(`SELECT id FROM farms WHERE id=$1 AND owner_id=$2`, [id, userId])
    : entity === 'field'
      ? await query(`SELECT f.id FROM fields f JOIN farms fm ON fm.id=f.farm_id WHERE f.id=$1 AND fm.owner_id=$2`, [id, userId])
      : entity === 'crop'
        ? await query(`SELECT c.id FROM crops c JOIN fields f ON f.id=c.field_id JOIN farms fm ON fm.id=f.farm_id WHERE c.id=$1 AND fm.owner_id=$2`, [id, userId])
        : await query(`SELECT s.id FROM soil_tests s JOIN fields f ON f.id=s.field_id JOIN farms fm ON fm.id=f.farm_id WHERE s.id=$1 AND fm.owner_id=$2`, [id, userId]);
  return rows.length > 0;
}

router.post('/batch', async (req, res, next) => {
  try {
    const { operations } = batchSchema.parse(req.body);
    const userId = req.auth!.userId;
    const results: Array<{ id: string; status: string; serverUpdatedAt?: string }> = [];

    await withTransaction(async (client) => {
      for (const op of operations) {
        const prior = await client.query<{ operation_id: string }>(
          `SELECT operation_id FROM sync_operations WHERE operation_id=$1`, [op.id]);
        if (prior.rows.length) { results.push({ id: op.id, status: 'already_applied' }); continue; }

        if (op.operation === 'delete' && !(await ownsEntity(op.entity, op.entityId, userId))) {
          results.push({ id: op.id, status: 'rejected_not_owned' }); continue;
        }

        await client.query(
          `INSERT INTO sync_operations(operation_id,user_id,entity,entity_id,operation,payload,client_updated_at)
           VALUES($1,$2,$3,$4,$5,$6,$7)`,
          [op.id, userId, op.entity, op.entityId, op.operation, JSON.stringify(op.payload), op.updatedAt ?? null]
        );
        results.push({ id: op.id, status: 'accepted' });
      }
    });

    res.json({ ok: true, results });
  } catch (error) { next(error); }
});

router.get('/operations', async (req, res, next) => {
  try {
    const since = req.query.since?.toString();
    const rows = await query(
      `SELECT operation_id AS "id", entity, entity_id AS "entityId", operation,
              payload, client_updated_at AS "clientUpdatedAt", created_at AS "createdAt"
       FROM sync_operations WHERE user_id=$1 ${since ? 'AND created_at > $2' : ''}
       ORDER BY created_at ASC LIMIT 500`,
      since ? [req.auth!.userId, since] : [req.auth!.userId]
    );
    res.json({ ok: true, operations: rows });
  } catch (error) { next(error); }
});

export default router;
