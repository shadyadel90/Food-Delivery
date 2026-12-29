```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Cart Controller
    participant Auth as requireCustomerAuth
    participant Cart as Cart Service
    participant Store as Cart Repository

    Client->>API: DELETE /cart<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>Cart: clearCart(customerId)
        Cart->>Store: lockByCustomerId(customerId)
        Store-->>Cart: cart or null

        alt cart exists
            Cart->>Store: clearCart(cartId)
        end

        Cart-->>API: empty cart
        API-->>Client: 200 OK { message: "Cart cleared successfully", cart: { items: [], subtotal: 0 } }
    end
```
