```mermaid
flowchart TD
    Start([POST /customers/reset-password]) --> CheckInput{Valid phoneNumber, otp, and password?}
    CheckInput -- No --> Res400[Return 400 Bad Request]
    CheckInput -- Yes --> LoadUser[(Load user by phone)]

    LoadUser --> Eligible{Active verified customer?}
    Eligible -- No --> Res400Code[Return 400 Bad Request: Incorrect verification code]

    Eligible -- Yes --> VerifyOtp{Latest unused code valid?}
    VerifyOtp -- Missing, expired, or just used --> Res400New[Return 400 Bad Request: Request a new code]
    VerifyOtp -- Too many attempts --> Res429[Return 429 Too Many Requests]
    VerifyOtp -- Incorrect --> Res400Code

    VerifyOtp -- Correct --> Save[(Replace password hash and revoke every refresh token)]
    Save --> Res200([Return 200 OK: password updated, no session])
```
