/**
 * Utility functions for Menu Item & POS Item ordering with:
 * 1. Sequential / gap-free position enforcement (e.g. cannot set 5 if 1..4 do not exist)
 * 2. Conflict detection with cascading shifts (e.g. 1st goes to 2nd, 2nd goes to 3rd)
 */

export interface OrderItemEntry {
  id: string;
  name?: string;
  order: number; // 0 or positive integer
}

/**
 * Formats a clear, actionable error message when a user tries to assign a position
 * that skips empty slots.
 */
export function formatGapErrorMessage(
  firstEmpty: number,
  targetOrder: number,
  scopeLabel: string
): string {
  if (firstEmpty === 1) {
    return `Position #1 in ${scopeLabel} is empty. Numbering must start at #1 before assigning position #${targetOrder}.`;
  }
  if (targetOrder === firstEmpty + 1) {
    return `Position #${firstEmpty} in ${scopeLabel} is not filled yet. Please assign position #${firstEmpty} before setting position #${targetOrder}.`;
  }
  return `Positions #${firstEmpty} to #${targetOrder - 1} in ${scopeLabel} are not filled yet. The next available position is #${firstEmpty}. Please fill empty positions sequentially.`;
}

/**
 * Validates whether targetOrder is allowed without skipping any empty positions.
 * E.g. If positions 1 & 2 exist, setting 3 is allowed. Setting 4 or 5 is blocked with:
 * "Positions #3 to #4 in POS Screen are not filled yet. The next available position is #3. Please fill empty positions sequentially."
 *
 * @param targetOrder The positive position number the user is trying to set (e.g. 1, 2, 3...)
 * @param existingOrders The current positive positions assigned to other items in the same scope
 * @param scopeLabel Human-readable label for error message (e.g. "POS Screen" or category name)
 */
export function validateSequentialOrder(
  targetOrder: number,
  existingOrders: number[],
  scopeLabel: string = 'this section',
  currentConfirmedOrder?: number
): { valid: boolean; maxAllowed: number; firstMissing: number; message?: string } {
  if (targetOrder <= 0) {
    return { valid: true, maxAllowed: 1, firstMissing: 1 };
  }

  const positiveSet = new Set(existingOrders.filter((o) => o > 0));
  if (currentConfirmedOrder && currentConfirmedOrder > 0) {
    positiveSet.add(currentConfirmedOrder);
  }

  // Find the first empty position starting from 1
  let firstEmpty = 1;
  while (positiveSet.has(firstEmpty)) {
    firstEmpty++;
  }

  // If targetOrder is greater than the first empty position, user skipped an empty slot!
  if (targetOrder > firstEmpty) {
    return {
      valid: false,
      maxAllowed: firstEmpty,
      firstMissing: firstEmpty,
      message: formatGapErrorMessage(firstEmpty, targetOrder, scopeLabel),
    };
  }

  return { valid: true, maxAllowed: firstEmpty, firstMissing: firstEmpty };
}

/**
 * Checks if targetOrder is already occupied by another item in the list.
 */
export function findConflictingItem<T extends { id: string; name?: string; order: number }>(
  targetOrder: number,
  items: T[],
  currentItemId?: string
): T | undefined {
  if (targetOrder <= 0) return undefined;
  return items.find((it) => it.id !== currentItemId && it.order === targetOrder);
}

/**
 * Applies a cascading shift to items so that:
 * - targetId gets targetOrder
 * - Any conflicting item at targetOrder moves to targetOrder + 1, that to targetOrder + 2, etc.
 * - If targetId had an old position, items between old and new shift cleanly without gaps.
 * - If targetOrder is 0 (unassigned), items above the old position shift down to close the gap.
 *
 * Returns a map of itemId -> newOrder (all >= 1, or 0 if unassigned).
 */
export function applyCascadingShift(
  items: Array<{ id: string; order: number }>,
  targetId: string,
  targetOrder: number
): Record<string, number> {
  const currentItem = items.find((i) => i.id === targetId);
  const oldOrder = currentItem ? currentItem.order : 0;
  const resultMap: Record<string, number> = {};

  if (targetOrder <= 0) {
    // Clearing item position
    items.forEach((it) => {
      if (it.id === targetId) {
        resultMap[it.id] = 0;
      } else if (oldOrder > 0 && it.order > oldOrder) {
        // Shift items above oldOrder down by 1 to close gap
        resultMap[it.id] = Math.max(0, it.order - 1);
      } else {
        resultMap[it.id] = it.order;
      }
    });
    return resultMap;
  }

  // Assigning positive targetOrder
  items.forEach((it) => {
    if (it.id === targetId) {
      resultMap[it.id] = targetOrder;
    } else if (oldOrder === 0) {
      // Item was previously unassigned
      if (it.order >= targetOrder) {
        resultMap[it.id] = it.order + 1;
      } else {
        resultMap[it.id] = it.order;
      }
    } else if (targetOrder < oldOrder) {
      // Moving up (e.g. 3 -> 1)
      if (it.order >= targetOrder && it.order < oldOrder) {
        resultMap[it.id] = it.order + 1;
      } else {
        resultMap[it.id] = it.order;
      }
    } else if (targetOrder > oldOrder) {
      // Moving down (e.g. 1 -> 3)
      if (it.order > oldOrder && it.order <= targetOrder) {
        resultMap[it.id] = Math.max(1, it.order - 1);
      } else {
        resultMap[it.id] = it.order;
      }
    } else {
      // targetOrder === oldOrder
      resultMap[it.id] = it.order;
    }
  });

  return resultMap;
}
