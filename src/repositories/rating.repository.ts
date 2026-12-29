import { EntityManager, Repository } from 'typeorm';
import { AppDataSource } from '../database/data-source';
import { Rating } from '../models';
import { CreateOrderRatingData } from '../types/rating';

export class RatingRepository {
  async runInTransaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return AppDataSource.manager.transaction(work);
  }

  async findByOrderAndCustomer(
    orderId: number,
    userId: number,
    manager: EntityManager,
  ): Promise<Rating | null> {
    return this.ratings(manager).findOne({ where: { orderId, userId } });
  }

  async create(data: CreateOrderRatingData, manager: EntityManager): Promise<Rating> {
    const ratings = this.ratings(manager);

    return ratings.save(ratings.create(data));
  }

  /** Two decimals, as text like the restaurant column. Null when the restaurant has no rating. */
  async getAverageForRestaurant(
    restaurantId: number,
    manager: EntityManager,
  ): Promise<string | null> {
    const row = await this.ratings(manager)
      .createQueryBuilder('rating')
      .select('ROUND(AVG(rating.rating), 2)', 'average')
      .where('rating.restaurantId = :restaurantId', { restaurantId })
      .getRawOne<{ average: string | null }>();

    return row?.average ?? null;
  }

  private ratings(manager: EntityManager): Repository<Rating> {
    return manager.getRepository(Rating);
  }
}

export const ratingRepository = new RatingRepository();
