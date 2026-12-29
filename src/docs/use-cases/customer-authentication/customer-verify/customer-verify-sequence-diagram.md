```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant App
    participant API as Auth Controller
    participant Auth as Customer Auth Service
    participant OTP as OTP Service
    participant Users as User Service
    participant Cart as Cart Service

    Customer->>App: Enters verification code
    App->>API: POST /customers/verify-phone { customerId, otp }
    API->>Auth: verifyPhone(input)
    Auth->>Auth: Load customer by customerId

    alt Customer not found
        Auth-->>API: 404 Not Found
        API-->>App: 404 Not Found
    else Phone already verified
        Auth-->>API: 409 Conflict
        API-->>App: 409 Conflict
    else Unverified customer
        Auth->>OTP: verifyOtp(userId, otp)

        alt Missing, expired, or just used code
            OTP-->>Auth: 400 Request a new code
            Auth-->>API: 400 Bad Request
        else Too many attempts
            OTP-->>Auth: 429 Request a new code
            Auth-->>API: 429 Too Many Requests
        else Incorrect code
            OTP-->>Auth: 400 Incorrect verification code
            Auth-->>API: 400 Bad Request
        else Correct code
            Auth->>Users: markPhoneVerified(userId)
            Auth->>Cart: createCartForCustomer(customerId)
            Auth->>Auth: Issue access and refresh tokens
            Auth-->>API: session
            API-->>App: 200 OK { accessToken, refreshToken, customerId }
            App-->>Customer: Show customer home screen
        end
    end
```
