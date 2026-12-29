```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant App
    participant API as Auth Controller
    participant Auth as Customer Auth Service
    participant Refresh as Refresh Token Service
    participant Customers as Customer Service

    App->>API: POST /customers/refresh { refreshToken }
    API->>Auth: createrefreshToken(input)
    Auth->>Auth: Verify refresh JWT

    alt Invalid or expired JWT
        Auth-->>API: 401 Unauthorized
        API-->>App: 401 Unauthorized
    else Valid JWT
        Auth->>Refresh: consumeRefreshToken(refreshToken)
        Refresh->>Refresh: Set revoked_at in one UPDATE where hash matches, not revoked, not expired

        alt No row changed (missing, expired, or already used)
            Refresh-->>Auth: 401 Unauthorized
            Auth-->>API: 401 Unauthorized
        else One row changed (token consumed)
            Auth->>Customers: getActiveCustomer({ userId })

            alt Missing, deactivated, or unverified
                Customers-->>Auth: 401 or 403
                Auth-->>API: error
            else Active verified customer
                Auth->>Auth: Issue new access and refresh tokens
                Auth-->>API: session
                API-->>App: 200 OK { accessToken, refreshToken, customerId }
            end
        end
    end
```
