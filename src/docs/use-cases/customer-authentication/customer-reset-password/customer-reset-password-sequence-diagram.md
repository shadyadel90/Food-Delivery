```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant App
    participant API as Auth Controller
    participant Auth as Customer Auth Service
    participant Users as User Service
    participant OTP as OTP Service
    participant Refresh as Refresh Token Service

    Customer->>App: Enters phone, code, and new password
    App->>API: POST /customers/reset-password { phoneNumber, otp, password }
    API->>Auth: resetPassword(input)
    Auth->>Users: findUserByPhone(phoneNumber)

    alt Unknown, unverified, deactivated, or not a customer
        Auth-->>API: 400 Incorrect verification code
        API-->>App: 400 Bad Request
    else Active verified customer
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
            Auth->>Users: replacePassword(userId, password)
            Auth->>Refresh: revokeAllForUser(userId)
            Note over Auth,Refresh: Same database transaction
            Auth-->>API: done
            API-->>App: 200 OK password updated
            App-->>Customer: Ask them to log in
        end
    end
```
