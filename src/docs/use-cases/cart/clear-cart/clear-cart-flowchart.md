```mermaid
flowchart TD
    Start([DELETE /cart]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> LoadCart[(Lock cart by customerId)]

    LoadCart --> CartFound{Cart exists?}
    CartFound -- No --> Res200Empty([Return 200 OK empty cart])
    CartFound -- Yes --> ClearLines[Delete cart lines]
    ClearLines --> Res200([Return 200 OK: Cart Cleared])
```
