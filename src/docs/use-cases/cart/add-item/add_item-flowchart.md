```mermaid
flowchart TD
    Start([POST /cart/items]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> ValidateInput{Valid itemId?}

    ValidateInput -- Invalid --> Res400[Return 400 Bad Request]
    ValidateInput -- Valid --> LoadCart[(Get or create cart by customerId)]

    LoadCart --> CheckRestMatch{Cart has items from different restaurant?}
    CheckRestMatch -- Yes --> ResError[Return 409 Conflict]
    CheckRestMatch -- No --> CheckItemInCart{Item already in cart?}

    CheckItemInCart -- Yes --> IncrQty[Increment item quantity]
    CheckItemInCart -- No --> PushItem[Insert new cart line]

    IncrQty --> BuildResponse[Load lines + compute subtotal]
    PushItem --> BuildResponse
    BuildResponse --> Res200([Return 200 OK + Updated Cart])
```
