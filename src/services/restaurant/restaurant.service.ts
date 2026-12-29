import type { EntityManager } from 'typeorm';
import { RestaurantStatus } from '../../enums';
import { AppError, RESTAURANT_ERRORS } from '../../errors';
import { Menu, Restaurant } from '../../models';
import { restaurantRepository } from '../../repositories/restaurant.repository';
import {
  RankedRestaurantsInput,
  RankedRestaurantsRows,
  RegisterRestaurantInput,
  SearchRestaurantsInput,
  SearchRestaurantsRows,
  UpdateRestaurantData,
  UpdateRestaurantInput,
} from '../../types/restaurant';
import { userService } from '../user.service';

export class RestaurantService {
  async getById(restaurantId: number): Promise<Restaurant> {
    const restaurant = await restaurantRepository.findById(restaurantId);

    if (!restaurant) {
      throw AppError.notFound(RESTAURANT_ERRORS.NOT_FOUND);
    }

    return restaurant;
  }

  async findActiveRestaurantsWithEnabledMenu(input: SearchRestaurantsInput): Promise<SearchRestaurantsRows> {
    return restaurantRepository.findActiveRestaurantsWithEnabledMenu(input);
  }

  async getTopRatedRestaurants(input: RankedRestaurantsInput): Promise<RankedRestaurantsRows> {
    return restaurantRepository.getTopRatedRestaurants(input);
  }

  async getActiveRestaurantById(restaurantId: number): Promise<Restaurant> {
    const restaurant = await restaurantRepository.getActiveRestaurantById(restaurantId);

    if (!restaurant) {
      throw AppError.notFound(RESTAURANT_ERRORS.NOT_FOUND);
    }

    return restaurant;
  }

  async getRestaurantAcceptingOrders(restaurantId: number): Promise<Restaurant> {
    const restaurant = await this.getActiveRestaurantById(restaurantId);

    if (restaurant.status !== RestaurantStatus.OPEN) {
      throw AppError.conflict(RESTAURANT_ERRORS.NOT_ACCEPTING_ORDERS);
    }

    return restaurant;
  }

  async getEnabledMenuOfActiveRestaurant(restaurantId: number): Promise<Menu> {
    const restaurant = await this.findActiveRestaurantWithEnabledMenu(restaurantId);

    return this.enabledMenuOrFail(restaurant);
  }

  async getByUserId(userId: number): Promise<Restaurant> {
    const restaurant = await restaurantRepository.findByUserId(userId);

    if (!restaurant) {
      throw AppError.notFound(RESTAURANT_ERRORS.NOT_FOUND);
    }

    return restaurant;
  }

  async getRestaurantMenu(restaurantId: number, menuId: number, userId: number): Promise<void> {
    const menu = await restaurantRepository.getRestaurantMenu(restaurantId, menuId, userId);

    if (!menu) {
      throw AppError.notFound(RESTAURANT_ERRORS.MENU_NOT_FOUND);
    }
  }

  async getUserOwnedRestaurant(restaurantId: number, userId: number): Promise<Restaurant> {
    return this.checkRestaurantIsOwnedByUser(restaurantId, userId);
  }

  async updateRestaurant(
    restaurantId: number,
    userId: number,
    input: UpdateRestaurantInput,
  ): Promise<Restaurant> {
    this.rejectEmptyUpdate(input);
    this.rejectUnpairedCoordinates(input);

    const restaurant = await this.checkRestaurantIsOwnedByUser(restaurantId, userId);

    return restaurantRepository.updateRestaurant(restaurant, this.mapUpdateInputToUpdateData(input));
  }

  async enableRestaurant(restaurantId: number, userId: number): Promise<Restaurant> {
    const restaurant = await this.checkRestaurantIsOwnedByUser(restaurantId, userId);

    if (restaurant.isActive) {
      return restaurant;
    }

    return restaurantRepository.setActive(restaurant, true);
  }

  async disableRestaurant(restaurantId: number, userId: number): Promise<Restaurant> {
    const restaurant = await this.checkRestaurantIsOwnedByUser(restaurantId, userId);

    if (!restaurant.isActive) {
      return restaurant;
    }

    return restaurantRepository.setActive(restaurant, false);
  }

  async updateRestaurantStatus(
    restaurantId: number,
    userId: number,
    status: RestaurantStatus,
  ): Promise<Restaurant> {
    const restaurant = await this.checkRestaurantIsOwnedByUser(restaurantId, userId);

    if (restaurant.status === status) {
      return restaurant;
    }

    return restaurantRepository.setStatus(restaurant, status);
  }

  async lockRestaurant(restaurantId: number, manager: EntityManager): Promise<void> {
    await restaurantRepository.lockById(restaurantId, manager);
  }

  async setAverageRating(
    restaurantId: number,
    averageRating: string | null,
    manager: EntityManager,
  ): Promise<void> {
    await restaurantRepository.setAverageRating(restaurantId, averageRating, manager);
  }

  async registerRestaurant(input: RegisterRestaurantInput): Promise<Restaurant> {
    await userService.checkPhoneAndEmailAreAvailable(input.owner.phoneNumber, input.owner.email);

    const restaurant = await restaurantRepository.runInTransaction(async (manager) => {
      const owner = await userService.createUserWithTypeRestaurantAdmin(input.owner, manager);

      return restaurantRepository.insertRestaurant(
        {
          userId: owner.userId,
          name: input.restaurant.name,
          email: input.restaurant.email ?? null,
          phone: input.restaurant.phone ?? null,
          logoUrl: input.restaurant.logoUrl,
          bannerUrl: input.restaurant.bannerUrl,
          coordinates: [input.restaurant.longitude, input.restaurant.latitude],
          status: RestaurantStatus.CLOSED,
          isActive: true,
        },
        manager,
      );
    });

    return restaurant;
  }

  private async findActiveRestaurantWithEnabledMenu(restaurantId: number): Promise<Restaurant> {
    const restaurant = await restaurantRepository.findActiveRestaurantWithEnabledMenu(restaurantId);

    if (!restaurant) {
      throw AppError.notFound(RESTAURANT_ERRORS.NOT_FOUND);
    }

    return restaurant;
  }

  private enabledMenuOrFail(restaurant: Restaurant): Menu {
    const menu = restaurant.menus?.[0];

    if (!menu) {
      throw AppError.notFound(RESTAURANT_ERRORS.MENU_NOT_FOUND);
    }

    return menu;
  }

  private async checkRestaurantIsOwnedByUser(restaurantId: number, userId: number): Promise<Restaurant> {
    const restaurant = await this.getById(restaurantId);

    if (restaurant.userId !== userId) {
      throw AppError.forbidden(RESTAURANT_ERRORS.NOT_OWNER);
    }

    return restaurant;
  }

  private rejectEmptyUpdate(input: UpdateRestaurantInput): void {
    if (this.hasUpdateField(input)) {
      return;
    }

    throw AppError.badRequest(RESTAURANT_ERRORS.EMPTY_UPDATE);
  }

  private rejectUnpairedCoordinates(input: UpdateRestaurantInput): void {
    if ((input.latitude === undefined) === (input.longitude === undefined)) {
      return;
    }

    throw AppError.badRequest(RESTAURANT_ERRORS.INVALID_COORDINATES);
  }

  private hasUpdateField(input: UpdateRestaurantInput): boolean {
    return (
      input.name !== undefined ||
      input.logoUrl !== undefined ||
      input.bannerUrl !== undefined ||
      input.latitude !== undefined ||
      input.longitude !== undefined
    );
  }

  private mapUpdateInputToUpdateData(input: UpdateRestaurantInput): UpdateRestaurantData {
    const data: UpdateRestaurantData = {};

    if (input.name !== undefined) {
      data.name = input.name;
    }

    if (input.logoUrl !== undefined) {
      data.logoUrl = input.logoUrl;
    }

    if (input.bannerUrl !== undefined) {
      data.bannerUrl = input.bannerUrl;
    }

    if (input.latitude !== undefined && input.longitude !== undefined) {
      data.coordinates = [input.longitude, input.latitude];
    }

    return data;
  }
}

export const restaurantService = new RestaurantService();
