```mermaid
flowchart TD
    Start([POST /cart/items]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> ValidateInput{Valid itemId and quantity 1 to 99?}

    ValidateInput -- Invalid --> Res400[Return 400 Bad Request]
    ValidateInput -- Valid --> LoadCart[(Get or create cart and lock its row)]

    LoadCart --> CheckDish{Dish exists?}
    CheckDish -- No --> Res404[Return 404 Item not found]
    CheckDish -- Yes --> CheckVisible{Dish available, menu enabled and a category active?}
    CheckVisible -- No --> Res409[Return 409 Item is unavailable]
    CheckVisible -- Yes --> CheckRestMatch{Cart has items from different restaurant?}
    CheckRestMatch -- Yes --> ResError[Return 409 Conflict]
    CheckRestMatch -- No --> CheckItemInCart{Item already in cart?}

    CheckItemInCart -- Yes --> CheckMax{New quantity over 99?}
    CheckMax -- Yes --> Res400Max[Return 400 At most 99 of one item]
    CheckMax -- No --> CheckTotal{Line total over 99,999,999.99?}
    CheckItemInCart -- No --> CheckTotal
    CheckTotal -- Yes --> Res400Total[Return 400 Line total too large]
    CheckTotal -- No, item in cart --> IncrQty[Increment item quantity]
    CheckTotal -- No, new item --> PushItem[Insert new cart line]

    IncrQty --> BuildResponse[Load lines + compute subtotal]
    PushItem --> BuildResponse
    BuildResponse --> Res200([Return 200 OK + Updated Cart])
```
