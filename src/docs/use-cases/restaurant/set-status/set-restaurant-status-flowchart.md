```mermaid
flowchart TD
    Start(["PATCH /restaurants/:restaurantId/status"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid restaurantId and status?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Load[(Load restaurant by id)]

    Load --> Found{Restaurant exists?}
    Found -- No --> Res404[Return 404 Restaurant not found]
    Found -- Yes --> Owner{Caller owns this restaurant?}
    Owner -- No --> Res403[Return 403 Forbidden]
    Owner -- Yes --> Same{Already in this status?}
    Same -- Yes --> Map[Map response including latitude and longitude]
    Same -- No --> Save[(Set status and leave isActive unchanged)]
    Save --> Map
    Map --> Res200([Return 200 OK + Restaurant])
```
