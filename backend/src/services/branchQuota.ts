import { Prisma } from '@prisma/client';
import { NotFoundError } from '../middleware/errorHandler';

// All branch allocations and quota edits lock the same headquarters row.
export async function lockBranchQuota(tx: Prisma.TransactionClient, rootId: string) {
  const [root] = await tx.$queryRaw<{id: string; name: string; max_branches: number; is_saas_active: boolean}[]>`
    SELECT id, name, max_branches, is_saas_active FROM businesses
    WHERE id = ${rootId}::uuid AND parent_business_id IS NULL FOR NO KEY UPDATE`;
  if (!root) throw new NotFoundError('Headquarters business not found.');
  const currentBranches = 1 + await tx.business.count({where: {parent_business_id: rootId}});
  return { root, currentBranches };
}
