import { Request, Response, RequestHandler } from 'express';
import { HttpStatus } from '../../enums';
import {
  toOrderDetailsResponse,
  toOrderItemInputs,
  toRestaurantOrderHistory,
  toRestaurantResponse,
} from '../../mappers';
import { asyncHandler } from '../../middlewares';
import { restaurantOrderService, restaurantService } from '../../services';
import { ok } from '../../shared';

export class RestaurantController {
  public listOrders: RequestHandler = asyncHandler(async (req: Request, res: Response) => {
    const { params, query } = req.validated!;
    const history = await restaurantOrderService.listOrders(
      params.restaurantId,
      query,
      req.userId!,
    );

    res.status(HttpStatus.OK).json(ok(toRestaurantOrderHistory(history)));
  });

  public cancelOrder: RequestHandler = asyncHandler(async (req: Request, res: Response) => {
    const { params, body } = req.validated!;
    const order = await restaurantOrderService.cancelOrder(
      params.restaurantId,
      params.orderId,
      req.userId!,
      body?.reason,
    );

    res
      .status(HttpStatus.OK)
      .json(ok(toOrderDetailsResponse(order, toOrderItemInputs(order.orderItems)), 'Order canceled'));
  });

  public updateOrderStatus: RequestHandler = asyncHandler(async (req: Request, res: Response) => {
    const { params, body } = req.validated!;
    const order = await restaurantOrderService.updateOrderStatus(
      params.restaurantId,
      params.orderId,
      req.userId!,
      body.status,
    );

    res
      .status(HttpStatus.OK)
      .json(
        ok(toOrderDetailsResponse(order, toOrderItemInputs(order.orderItems)), 'Order status updated'),
      );
  });

  public viewRestaurant: RequestHandler = asyncHandler(async (req: Request, res: Response) => {
    const { params } = req.validated!;
    const restaurant = await restaurantService.getUserOwnedRestaurant(params.restaurantId, req.userId!);

    res.status(HttpStatus.OK).json(ok(toRestaurantResponse(restaurant)));
  });

  public updateRestaurant: RequestHandler = asyncHandler(async (req: Request, res: Response) => {
    const { params, body } = req.validated!;
    const restaurant = await restaurantService.updateRestaurant(
      params.restaurantId,
      req.userId!,
      body,
    );

    res.status(HttpStatus.OK).json(ok(toRestaurantResponse(restaurant), 'Restaurant updated'));
  });

  public enableRestaurant: RequestHandler = asyncHandler(async (req: Request, res: Response) => {
    const { params } = req.validated!;
    const restaurant = await restaurantService.enableRestaurant(params.restaurantId, req.userId!);

    res.status(HttpStatus.OK).json(ok(toRestaurantResponse(restaurant), 'Restaurant enabled'));
  });

  public disableRestaurant: RequestHandler = asyncHandler(async (req: Request, res: Response) => {
    const { params } = req.validated!;
    const restaurant = await restaurantService.disableRestaurant(params.restaurantId, req.userId!);

    res.status(HttpStatus.OK).json(ok(toRestaurantResponse(restaurant), 'Restaurant disabled'));
  });

  public updateRestaurantStatus: RequestHandler = asyncHandler(async (req: Request, res: Response) => {
    const { params, body } = req.validated!;
    const restaurant = await restaurantService.updateRestaurantStatus(
      params.restaurantId,
      req.userId!,
      body.status,
    );

    res.status(HttpStatus.OK).json(ok(toRestaurantResponse(restaurant), 'Restaurant status updated'));
  });

  public registerRestaurant: RequestHandler = asyncHandler(async (req: Request, res: Response) => {
    const { body } = req.validated!;
    const restaurant = await restaurantService.registerRestaurant(body);

    res
      .status(HttpStatus.CREATED)
      .json(ok(toRestaurantResponse(restaurant), 'Restaurant registered'));
  });

}

export const restaurantController = new RestaurantController();
