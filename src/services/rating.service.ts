import type { EntityManager } from 'typeorm';
import { OrderStatus } from '../enums';
import { AppError, RATING_ERRORS } from '../errors';
import { Rating } from '../models';
import { ratingRepository } from '../repositories/rating.repository';
import { CreateOrderRatingData, OrderRatingResult, RateDeliveredOrderInput } from '../types/rating';
import { orderService } from './order.service';
import { restaurantService } from './restaurant/restaurant.service';

export class RatingService {
  async rateDeliveredOrder(
    customerId: number,
    userId: number,
    input: RateDeliveredOrderInput,
  ): Promise<OrderRatingResult> {
    const order = await orderService.getOrderDetails(customerId, input.orderId);

    if (order.status !== OrderStatus.DELIVERED) {
      throw AppError.conflict(RATING_ERRORS.ORDER_NOT_DELIVERED);
    }

    const created = await ratingRepository.runInTransaction((manager) =>
      this.saveRatingAndAverage(
        {
          userId,
          restaurantId: order.restaurantId,
          orderId: order.orderId,
          rating: input.rating,
          comment: input.comment ?? null,
        },
        manager,
      ),
    );

    return {
      ratingId: created.ratingId,
      customerId,
      orderId: created.orderId,
      restaurantId: created.restaurantId,
      rating: created.rating,
      comment: created.comment,
      createdAt: created.createdAt,
    };
  }

  private async saveRatingAndAverage(
    data: CreateOrderRatingData,
    manager: EntityManager,
  ): Promise<Rating> {
    // The lock comes first, so ratings of one restaurant are saved one after the other and each
    // average includes the ratings before it.
    await restaurantService.lockRestaurant(data.restaurantId, manager);

    const existing = await ratingRepository.findByOrderAndCustomer(
      data.orderId,
      data.userId,
      manager,
    );

    if (existing) {
      throw AppError.conflict(RATING_ERRORS.ALREADY_RATED);
    }

    const created = await ratingRepository.create(data, manager);
    const average = await ratingRepository.getAverageForRestaurant(data.restaurantId, manager);
    await restaurantService.setAverageRating(data.restaurantId, average, manager);

    return created;
  }
}

export const ratingService = new RatingService();
