```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Cart Controller
    participant Auth as requireCustomerAuth
    participant Cart as Cart Service
    participant Store as Cart Repository

    Client->>API: POST /cart/items { itemId, quantity }<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>Cart: addItem(customerId, itemId, quantity)
        Note over Cart,Store: One transaction
        Cart->>Store: lockByCustomerId(customerId)
        Store-->>Cart: locked cart or null

        alt no cart
            Cart->>Store: insertCustomerCart(customerId)
            Cart->>Store: lockByCustomerId(customerId)
            Store-->>Cart: locked cart
        end

        Note over Cart: Unknown dish: 404. Unavailable, disabled menu or category, other restaurant: 409. Over 99 or a line total over 99,999,999.99: 400
        Cart->>Store: add or increment line
        Cart->>Store: getCartItems(cartId)
        Store-->>Cart: lines
        Cart-->>API: cart + lines
        API-->>Client: 200 OK { cart }
    end
```
