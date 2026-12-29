import { Router } from 'express';
import { customerController } from '../../controllers';
import { PUBLIC_ROUTE_SECURITY, registry } from '../../docs/registry';
import {
  ErrorResponseDto,
  MenuDetailResponseDto,
  MenuItemSearchResponseDto,
  RecommendedRestaurantsQueryDto,
  RecommendedRestaurantsResponseDto,
  RestaurantIdParamsDto,
  RestaurantSearchResponseDto,
  SearchMenuItemsQueryDto,
  SearchRestaurantsQueryDto,
  TopRatedRestaurantsQueryDto,
  TopRatedRestaurantsResponseDto,
  successResponse,
} from '../../dtos';
import { validateRequest } from '../../middlewares';

const customerRestaurantRoutes = Router();

const errorContent = { 'application/json': { schema: ErrorResponseDto } };

registry.registerPath({
  method: 'get',
  path: '/restaurants/search',
  tags: ['Restaurants'],
  summary: 'Search restaurants by name',
  description:
    'Returns active restaurants whose name contains the search text, case-insensitive, and that have an enabled menu. No token is required. Results are ordered by name, then restaurant id. page defaults to 1 and limit defaults to 15, with a maximum of 50. An empty page returns 200. A missing or blank name returns 400. An invalid page or limit returns 400.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    query: SearchRestaurantsQueryDto,
  },
  responses: {
    200: {
      description: 'Matching restaurants',
      content: { 'application/json': { schema: successResponse(RestaurantSearchResponseDto) } },
    },
    400: { description: 'Invalid name, page, or limit', content: errorContent },
  },
});

customerRestaurantRoutes.get(
  '/search',
  validateRequest({ query: SearchRestaurantsQueryDto }),
  customerController.searchRestaurants,
);

registry.registerPath({
  method: 'get',
  path: '/restaurants/top-rated',
  tags: ['Restaurants'],
  summary: 'List top-rated restaurants',
  description:
    'Returns active restaurants that have an enabled menu, highest average rating first. Restaurants with no rating come last. Status is included and does not filter the list. No token is required. page defaults to 1 and limit defaults to 15, with a maximum of 50. An empty page returns 200. An invalid page or limit returns 400.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    query: TopRatedRestaurantsQueryDto,
  },
  responses: {
    200: {
      description: 'Top-rated restaurants',
      content: { 'application/json': { schema: successResponse(TopRatedRestaurantsResponseDto) } },
    },
    400: { description: 'Invalid page or limit', content: errorContent },
  },
});

customerRestaurantRoutes.get(
  '/top-rated',
  validateRequest({ query: TopRatedRestaurantsQueryDto }),
  customerController.getTopRatedRestaurants,
);

registry.registerPath({
  method: 'get',
  path: '/restaurants/recommended',
  tags: ['Restaurants'],
  summary: 'List recommended restaurants',
  description:
    'Returns the first slice of the top-rated ranking: active restaurants that have an enabled menu, highest average rating first. Restaurants with no rating come last. Status is included and does not filter the list. No token is required. limit defaults to 10 and cannot be higher than 20. An empty list returns 200. An invalid limit returns 400.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    query: RecommendedRestaurantsQueryDto,
  },
  responses: {
    200: {
      description: 'Recommended restaurants',
      content: { 'application/json': { schema: successResponse(RecommendedRestaurantsResponseDto) } },
    },
    400: { description: 'Invalid limit', content: errorContent },
  },
});

customerRestaurantRoutes.get(
  '/recommended',
  validateRequest({ query: RecommendedRestaurantsQueryDto }),
  customerController.getRecommendedRestaurants,
);

registry.registerPath({
  method: 'get',
  path: '/restaurants/{restaurantId}/menu/items/search',
  tags: ['Restaurants'],
  summary: 'Search menu items by name',
  description:
    'Returns available items on the enabled menu whose name contains the search text, case-insensitive. Removed items and items with no active category are omitted, because they cannot be ordered. No token is required. Results are ordered by name, then item id. page defaults to 1 and limit defaults to 15, with a maximum of 50. An empty page returns 200. A missing or blank name returns 400. A missing or inactive restaurant returns 404 Restaurant not found. An active restaurant with no enabled menu returns 404 Menu not found.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    params: RestaurantIdParamsDto,
    query: SearchMenuItemsQueryDto,
  },
  responses: {
    200: {
      description: 'Matching menu items',
      content: { 'application/json': { schema: successResponse(MenuItemSearchResponseDto) } },
    },
    400: { description: 'Invalid restaurant id, name, page, or limit', content: errorContent },
    404: { description: 'Restaurant or enabled menu not found', content: errorContent },
  },
});

customerRestaurantRoutes.get(
  '/:restaurantId/menu/items/search',
  validateRequest({ params: RestaurantIdParamsDto, query: SearchMenuItemsQueryDto }),
  customerController.searchMenuItems,
);

registry.registerPath({
  method: 'get',
  path: '/restaurants/{restaurantId}/menu',
  tags: ['Restaurants'],
  summary: 'View the enabled menu',
  description:
    'Returns the one enabled menu for an active restaurant, grouped by category. No token is required. Unavailable items, removed items, and inactive categories are omitted. An active category with no available items is included with an empty item list. An item in more than one category appears in each of those categories. Categories and items are oldest first. A missing or inactive restaurant returns 404 Restaurant not found. An active restaurant with no enabled menu returns 404 Menu not found.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    params: RestaurantIdParamsDto,
  },
  responses: {
    200: {
      description: 'Enabled menu',
      content: { 'application/json': { schema: successResponse(MenuDetailResponseDto) } },
    },
    400: { description: 'Invalid restaurant id', content: errorContent },
    404: { description: 'Restaurant or enabled menu not found', content: errorContent },
  },
});

customerRestaurantRoutes.get(
  '/:restaurantId/menu',
  validateRequest({ params: RestaurantIdParamsDto }),
  customerController.viewEnabledMenu,
);

export { customerRestaurantRoutes };
