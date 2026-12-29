import { EntityManager } from 'typeorm';
import { AppDataSource } from '../database/data-source';
import { MenuItem } from '../models';
import {
  AddMenuItemData,
  EditMenuItemInput,
  SearchAvailableMenuItemsInput,
  SearchAvailableMenuItemsRows,
} from '../types/menu-item';

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (character) => `\\${character}`);

export class MenuItemRepository {
  async insertMenuItem(data: AddMenuItemData): Promise<MenuItem> {
    return AppDataSource.transaction(async (manager) => {
      const menuItem = await this.saveMenuItem(manager, data);
      await this.linkMenuItemToCategories(manager, menuItem.itemId, data.categoryIds);
      return menuItem;
    });
  }

  private async saveMenuItem(manager: EntityManager, data: AddMenuItemData): Promise<MenuItem> {
    const menuItems = manager.getRepository(MenuItem);

    return menuItems.save(
      menuItems.create({
        restaurantId: data.restaurantId,
        menuId: data.menuId,
        name: data.name,
        price: data.price,
        imagePath: data.imagePath,
        description: data.description,
        notes: data.notes,
        isAvailable: true,
      }),
    );
  }

  async getMenuItem(
    input: { restaurantId: number; menuId: number; itemId: number },
    manager: EntityManager = AppDataSource.manager,
  ): Promise<MenuItem | null> {
    return this.getRestaurantMenuItem(input, manager).getOne();
  }

  async getMenuItemWithCategories(
    input: { restaurantId: number; menuId: number; itemId: number },
    manager: EntityManager = AppDataSource.manager,
  ): Promise<MenuItem | null> {
    return this.getRestaurantMenuItem(input, manager)
      .leftJoinAndSelect('menuItem.categories', 'category')
      .getOne();
  }

  private getRestaurantMenuItem(
    input: { restaurantId: number; menuId: number; itemId: number },
    manager: EntityManager,
  ) {
    return manager
      .getRepository(MenuItem)
      .createQueryBuilder('menuItem')
      .where('menuItem.itemId = :itemId', { itemId: input.itemId })
      .andWhere('menuItem.menuId = :menuId', { menuId: input.menuId })
      .andWhere('menuItem.restaurantId = :restaurantId', { restaurantId: input.restaurantId });
  }

  /** Lists only dishes the cart accepts, see `isOrderable`. The caller passes the enabled menu. */
  async searchAvailableItems(input: SearchAvailableMenuItemsInput): Promise<SearchAvailableMenuItemsRows> {
    const [rows, total] = await AppDataSource.getRepository(MenuItem)
      .createQueryBuilder('menuItem')
      .where('menuItem.restaurantId = :restaurantId', { restaurantId: input.restaurantId })
      .andWhere('menuItem.menuId = :menuId', { menuId: input.menuId })
      .andWhere('menuItem.isAvailable = :isAvailable', { isAvailable: true })
      .andWhere(
        `EXISTS (
          SELECT 1 FROM "category_items" "link"
          INNER JOIN "category" "category" ON "category"."category_id" = "link"."category_id"
          WHERE "link"."item_id" = "menuItem"."item_id" AND "category"."is_active" = true
        )`,
      )
      .andWhere("menuItem.name ILIKE :name ESCAPE '\\'", { name: `%${escapeLike(input.name)}%` })
      .orderBy('menuItem.name', 'ASC')
      .addOrderBy('menuItem.itemId', 'ASC')
      .skip(input.skip)
      .take(input.take)
      .getManyAndCount();

    return { rows, total };
  }

  async softDeleteMenuItem(itemId: number): Promise<void> {
    await AppDataSource.getRepository(MenuItem).softDelete({ itemId });
  }

  async enableMenuItem(itemId: number): Promise<void> {
    await AppDataSource.getRepository(MenuItem).update(
      { itemId },
      { isAvailable: true, updatedAt: new Date() },
    );
  }

  async disableMenuItem(itemId: number): Promise<void> {
    await AppDataSource.getRepository(MenuItem).update(
      { itemId },
      { isAvailable: false, updatedAt: new Date() },
    );
  }

  async updateMenuItem(input: EditMenuItemInput): Promise<MenuItem | null> {
    return AppDataSource.transaction(async (manager) => {
      await this.writeMenuItemFields(manager, input);
      if (input.categoryIds !== undefined) {
        await this.replaceCategoriesOnMenu(manager, {
          itemId: input.itemId,
          menuId: input.menuId,
          categoryIds: input.categoryIds,
        });
      }
      return this.getMenuItemWithCategories(input, manager);
    });
  }

  private async writeMenuItemFields(manager: EntityManager, input: EditMenuItemInput): Promise<void> {
    await manager.getRepository(MenuItem).update({ itemId: input.itemId }, this.menuItemChanges(input));
  }

  private menuItemChanges(input: EditMenuItemInput): {
    name?: string;
    price?: string;
    imagePath?: string;
    description?: string | null;
    notes?: string | null;
    updatedAt: Date;
  } {
    return {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.price !== undefined ? { price: input.price } : {}),
      ...(input.imagePath !== undefined ? { imagePath: input.imagePath } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      updatedAt: new Date(),
    };
  }

  private async replaceCategoriesOnMenu(
    manager: EntityManager,
    input: { itemId: number; menuId: number; categoryIds: number[] },
  ): Promise<void> {
    await this.unlinkCategoriesOnMenu(manager, input.itemId, input.menuId);
    await this.linkMenuItemToCategories(manager, input.itemId, input.categoryIds);
  }

  private async unlinkCategoriesOnMenu(
    manager: EntityManager,
    itemId: number,
    menuId: number,
  ): Promise<void> {
    await manager.query(
      `DELETE FROM "category_items"
       WHERE "item_id" = $1
         AND "category_id" IN (
           SELECT "category_id" FROM "category" WHERE "menu_id" = $2
         )`,
      [itemId, menuId],
    );
  }

  private async linkMenuItemToCategories(
    manager: EntityManager,
    itemId: number,
    categoryIds: number[],
  ): Promise<void> {
    await manager.query(
      `INSERT INTO "category_items" ("category_id", "item_id")
       SELECT category_id, $2
       FROM unnest($1::int[]) AS category_id`,
      [categoryIds, itemId],
    );
  }
}

export const menuItemRepository = new MenuItemRepository();
