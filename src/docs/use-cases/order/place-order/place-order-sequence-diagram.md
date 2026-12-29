```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant API as Order API (Controller)
    participant Orders as Order Service
    participant Chain as Place Order Chain (CoR)
    participant Cart as Cart Service
    participant Rest as Restaurant Service
    participant Addr as Address Service
    participant Pay as Payment Method Service
    participant DB as Database

    Customer->>API: POST /orders { addressId, paymentMethodId }<br/>[Header: Authorization: Bearer]

    API->>API: Validate Bearer token & request body

    alt Missing/invalid access token
        API-->>Customer: 401 Unauthorized
    else Invalid request payload
        API-->>Customer: 400 Bad Request
    else Valid request
        API->>Orders: placeOrder(customerId, input)
        Orders->>Chain: buildPlaceOrderChain().handle(ctx)

        Note over Chain,Cart: 1. CartHandler
        Chain->>Cart: getCartWithItemsByCustomerId(customerId)
        Cart-->>Chain: cartWithItems (cart, items)

        alt Cart is missing or empty
            Chain-->>API: 400 Bad Request (EMPTY_CART)
            API-->>Customer: 400 Bad Request
        else Any item unavailable
            Chain-->>API: 400 Bad Request (ITEMS_UNAVAILABLE)
            API-->>Customer: 400 Bad Request
        else Cart items valid
            Note over Chain,Rest: 2. RestaurantHandler
            Chain->>Rest: getRestaurantAcceptingOrders(restaurantId)
            Rest-->>Chain: restaurant or error

            alt Restaurant not found or inactive
                Chain-->>API: 404 Not Found (RESTAURANT_NOT_FOUND)
                API-->>Customer: 404 Not Found
            else Restaurant status is busy, pause, or closed
                Chain-->>API: 409 Conflict (NOT_ACCEPTING_ORDERS)
                API-->>Customer: 409 Conflict
            else Restaurant is active and open
                Note over Chain,Addr: 3. AddressHandler
                Chain->>Addr: getCustomerAddressById(customerId, addressId)
                Addr-->>Chain: address

                alt Address not found for customer
                    Chain-->>API: 404 Not Found (ADDRESS_NOT_FOUND)
                    API-->>Customer: 404 Not Found
                else Address is valid
                    Note over Chain,Pay: 4. PaymentMethodHandler
                    Chain->>Pay: getActivePaymentMethodById(paymentMethodId)
                    Pay-->>Chain: paymentMethod

                    alt Payment method not found or inactive
                        Chain-->>API: 404 Not Found (PAYMENT_METHOD_NOT_FOUND)
                        API-->>Customer: 404 Not Found
                    else Payment method is active
                        Note over Chain: 5. OrderCalculationHandler
                        Chain->>Chain: Compute serviceFees & totalAmount
                        Chain->>Chain: Build order item snapshot data
                        Chain-->>Orders: Populated PlaceOrderContext

                        Note over Orders,DB: Write-Only Database Transaction
                        Orders->>DB: BEGIN TRANSACTION (runInTransaction)
                        Orders->>Cart: clearCartLines(cartId, manager)
                        Cart->>DB: delete cart items
                        Note over Orders,Cart: Fewer or more lines than priced: roll back, 409 Conflict (CART_CHANGED)
                        Orders->>DB: insertOrder(PENDING, addressSnapshot, totalAmount)
                        DB-->>Orders: order (orderId)
                        Orders->>DB: insertOrderItems(orderId, orderItems)
                        Orders->>DB: insertTrackingOrder(orderId, PENDING)
                        Orders->>DB: insertPaymentTransaction(customerId, amount, idempotencyKey, PENDING)
                        Orders->>DB: COMMIT TRANSACTION
                        DB-->>Orders: Transaction committed

                        Orders-->>API: { order, items }
                        API-->>Customer: 201 Created (OrderDetailsResponseDto)
                    end
                end
            end
        end
    end
```

