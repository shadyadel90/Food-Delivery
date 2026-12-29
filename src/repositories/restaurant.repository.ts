import { EntityManager, Repository } from 'typeorm';
import { AppDataSource } from '../database/data-source';
import { RestaurantStatus } from '../enums';
import { Menu, Restaurant } from '../models';
import {
  InsertRestaurantData,
  RankedRestaurantsInput,
  RankedRestaurantsRows,
  SearchRestaurantsInput,
  SearchRestaurantsRows,
  UpdateRestaurantData,
} from '../types/restaurant';

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (character) => `\\${character}`);

export class RestaurantRepository {
  private get restaurants(): Repository<Restaurant> {
    return AppDataSource.getRepository(Restaurant);
  }

  async getRestaurantMenu(
    restaurantId: number,
    menuId: number,
    userId: number,
  ): Promise<Menu | null> {
    const restaurant = await this.restaurants
      .createQueryBuilder('restaurant')
      .innerJoinAndSelect('restaurant.menus', 'menu', 'menu.menuId = :menuId', { menuId })
      .where('restaurant.restaurantId = :restaurantId', { restaurantId })
      .andWhere('restaurant.userId = :userId', { userId })
      .getOne();

    return restaurant?.menus?.[0] ?? null;
  }

  async findById(restaurantId: number): Promise<Restaurant | null> {
    return this.restaurants.findOne({ where: { restaurantId } });
  }

  async findByUserId(userId: number): Promise<Restaurant | null> {
    return this.restaurants.findOne({ where: { userId } });
  }

  async getActiveRestaurantById(restaurantId: number): Promise<Restaurant | null> {
    return this.restaurants.findOne({
      where: { restaurantId, isActive: true },
    });
  }

  async findActiveRestaurantWithEnabledMenu(restaurantId: number): Promise<Restaurant | null> {
    return this.restaurants
      .createQueryBuilder('restaurant')
      .leftJoinAndSelect('restaurant.menus', 'menu', 'menu.isActive = :menuIsActive', { menuIsActive: true })
      .where('restaurant.restaurantId = :restaurantId', { restaurantId })
      .andWhere('restaurant.isActive = :isActive', { isActive: true })
      .getOne();
  }

  async findActiveRestaurantsWithEnabledMenu(input: SearchRestaurantsInput): Promise<SearchRestaurantsRows> {
    const [rows, total] = await this.restaurants
      .createQueryBuilder('restaurant')
      .innerJoin('restaurant.menus', 'menu', 'menu.isActive = :menuIsActive', { menuIsActive: true })
      .where('restaurant.isActive = :isActive', { isActive: true })
      .andWhere("restaurant.name ILIKE :name ESCAPE '\\'", { name: `%${escapeLike(input.name)}%` })
      .orderBy('restaurant.name', 'ASC')
      .addOrderBy('restaurant.restaurantId', 'ASC')
      .skip(input.skip)
      .take(input.take)
      .getManyAndCount();

    return { rows, total };
  }

  async getTopRatedRestaurants(input: RankedRestaurantsInput): Promise<RankedRestaurantsRows> {
    const [rows, total] = await this.restaurants
      .createQueryBuilder('restaurant')
      .innerJoin('restaurant.menus', 'menu', 'menu.isActive = :menuIsActive', { menuIsActive: true })
      .where('restaurant.isActive = :isActive', { isActive: true })
      .orderBy('restaurant.averageRating', 'DESC', 'NULLS LAST')
      .addOrderBy('restaurant.restaurantId', 'ASC')
      .skip(input.skip)
      .take(input.take)
      .getManyAndCount();

    return { rows, total };
  }

  async runInTransaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return AppDataSource.manager.transaction(work);
  }

  async insertRestaurant(data: InsertRestaurantData, manager?: EntityManager): Promise<Restaurant> {
    const restaurants = (manager ?? AppDataSource.manager).getRepository(Restaurant);

    return restaurants.save(
      restaurants.create({
        userId: data.userId,
        name: data.name,
        email: data.email,
        phone: data.phone,
        logoUrl: data.logoUrl,
        bannerUrl: data.bannerUrl,
        geoLocation: {
          type: 'Point',
          coordinates: data.coordinates,
        },
        status: data.status,
        isActive: data.isActive,
      }),
    );
  }

  async setActive(restaurant: Restaurant, isActive: boolean): Promise<Restaurant> {
    restaurant.isActive = isActive;

    return this.restaurants.save(restaurant);
  }

  async setStatus(restaurant: Restaurant, status: RestaurantStatus): Promise<Restaurant> {
    restaurant.status = status;

    return this.restaurants.save(restaurant);
  }

  /** Holds the row until the transaction ends. Does not block new orders, menus or cart lines. */
  async lockById(restaurantId: number, manager: EntityManager): Promise<void> {
    await manager
      .getRepository(Restaurant)
      .createQueryBuilder('restaurant')
      .select('restaurant.restaurantId', 'restaurantId')
      .where('restaurant.restaurantId = :restaurantId', { restaurantId })
      .setLock('for_no_key_update')
      .getRawOne();
  }

  async setAverageRating(
    restaurantId: number,
    averageRating: string | null,
    manager: EntityManager,
  ): Promise<void> {
    await manager.getRepository(Restaurant).update(
      { restaurantId },
      // Keeps updated_at, which TypeORM would otherwise change: the owner edited nothing.
      { averageRating, updatedAt: () => '"updated_at"' },
    );
  }

  async updateRestaurant(restaurant: Restaurant, data: UpdateRestaurantData): Promise<Restaurant> {
    this.applyRestaurantChanges(restaurant, data);

    return this.restaurants.save(restaurant);
  }

  private applyRestaurantChanges(restaurant: Restaurant, data: UpdateRestaurantData): void {
    if (data.name !== undefined) {
      restaurant.name = data.name;
    }

    if (data.logoUrl !== undefined) {
      restaurant.logoUrl = data.logoUrl;
    }

    if (data.bannerUrl !== undefined) {
      restaurant.bannerUrl = data.bannerUrl;
    }

    if (data.coordinates !== undefined) {
      restaurant.geoLocation = {
        type: 'Point',
        coordinates: data.coordinates,
      };
    }
  }
}

export const restaurantRepository = new RestaurantRepository();
