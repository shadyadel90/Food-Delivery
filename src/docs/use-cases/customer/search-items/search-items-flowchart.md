```mermaid
flowchart TD
    Start(["GET /restaurants/:restaurantId/menu/items/search?name&page&limit"]) --> Validate{Valid restaurant id, name, page, and limit?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Active{Restaurant exists and is active?}
    Active -- No --> Res404[Return 404 Restaurant not found]
    Active -- Yes --> Menu{Enabled menu exists?}
    Menu -- No --> Res404b[Return 404 Menu not found]
    Menu -- Yes --> Search[(Available items in an active category whose name contains the text)]
    Search --> Res200([Return 200 OK + page])
```
