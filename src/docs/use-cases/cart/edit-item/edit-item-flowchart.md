```mermaid
flowchart TD
    Start(["PATCH /cart/items/:itemId"]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> ValidateInput{Quantity from 0 to 99?}

    ValidateInput -- Invalid --> Res400[Return 400 Bad Request]
    ValidateInput -- Valid --> LoadCart[(Lock cart, then fetch the line by itemId)]

    LoadCart --> CartFound{Cart exists?}
    CartFound -- No --> Res404Cart[Return 404 Cart not found]
    CartFound -- Yes --> CheckItem{Item in this cart?}
    CheckItem -- No --> Res404[Return 404 Item not in cart]
    CheckItem -- Yes --> CheckZero{quantity == 0?}

    CheckZero -- Yes --> FilterOut[Remove cart line]
    CheckZero -- No --> CheckTotal{Line total over 99,999,999.99?}
    CheckTotal -- Yes --> Res400Total[Return 400 Line total too large]
    CheckTotal -- No --> UpdateQty[Set line quantity]

    FilterOut --> BuildResponse[Load lines + compute subtotal]
    UpdateQty --> BuildResponse
    BuildResponse --> Res200([Return 200 OK + Updated Cart])
```
