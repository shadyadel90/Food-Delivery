```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant Store as Restaurant Repository

    Client->>API: PATCH /restaurants/:restaurantId/status { status }<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId or status is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: updateRestaurantStatus(restaurantId, userId, status)
        Restaurants->>Store: findById(restaurantId)
        Store-->>Restaurants: restaurant or null

        alt restaurant is null
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else caller does not own the restaurant
            Restaurants-->>API: 403 Forbidden
            API-->>Client: 403 Forbidden
        else restaurant already has this status
            Restaurants-->>API: restaurant
            API-->>Client: 200 OK { restaurant, latitude, longitude, status, isActive }
        else status is different
            Restaurants->>Store: set status
            Store-->>Restaurants: restaurant
            Restaurants-->>API: restaurant
            API-->>Client: 200 OK { restaurant, latitude, longitude, status, isActive }
        end
    end
```
