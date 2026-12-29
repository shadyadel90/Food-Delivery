```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Cart Controller
    participant Auth as requireCustomerAuth
    participant Cart as Cart Service
    participant Store as Cart Repository

    Client->>API: PATCH /cart/items/:itemId { quantity }<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>Cart: editItem(customerId, itemId, quantity)
        Note over Cart,Store: One transaction
        Cart->>Store: lockByCustomerId(customerId)
        Cart->>Store: findCartItem(cartId, itemId)
        Store-->>Cart: cart + line or missing

        alt cart not found
            Cart-->>API: 404 Cart not found
            API-->>Client: 404 Cart not found
        else item not in cart
            Cart-->>API: 404 Item not in cart
            API-->>Client: 404 Item not in cart
        else quantity is 0
            Cart->>Store: removeItem(cartItemId)
            Cart->>Store: getCartItems(cartId)
            Cart-->>API: cart + lines
            API-->>Client: 200 OK { cart }
        else line total over 99,999,999.99
            Cart-->>API: 400 Line total too large
            API-->>Client: 400 Bad Request
        else quantity greater than 0
            Cart->>Store: updateItemQuantity(cartItemId, quantity)
            Cart->>Store: getCartItems(cartId)
            Cart-->>API: cart + lines
            API-->>Client: 200 OK { cart }
        end
    end
```
