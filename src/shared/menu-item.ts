import type { MenuItem } from '../models';

/**
 * A dish can be ordered only while customers can see it: it is available, its menu is
 * enabled and at least one of its categories is active. Load `menu` and `categories` first.
 */
export function isOrderable(item: MenuItem): boolean {
  return (
    item.isAvailable &&
    item.menu.isActive &&
    item.categories.some((category) => category.isActive)
  );
}
