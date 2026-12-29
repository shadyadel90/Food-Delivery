```mermaid
flowchart TD
    Start([POST /customers/login/verify-otp]) --> CheckInput{Valid phoneNumber and otp?}
    CheckInput -- No --> Res400[Return 400 Bad Request]
    CheckInput -- Yes --> LoadUser[(Load user by phone)]

    LoadUser --> Eligible{Active verified customer?}
    Eligible -- No --> Res400Code[Return 400 Incorrect verification code]

    Eligible -- Yes --> LoadOtp[(Load latest unused OTP)]
    LoadOtp --> HasOtp{OTP exists and not expired?}
    HasOtp -- No --> Res400New[Return 400 Request a new code]
    HasOtp -- Yes --> Claim[(Count one attempt if fewer than 5, in one update)]
    Claim --> Claimed{Attempt counted?}
    Claimed -- No, 5 guesses made --> Res429[Return 429 Request a new code]
    Claimed -- No, used or expired meanwhile --> Res400New
    Claimed -- Yes --> Match{Code matches?}
    Match -- No --> Res400Code
    Match -- Yes --> Consume[(Mark OTP used if still unused, in one update)]
    Consume --> First{Marked by this request?}
    First -- No --> Res400New
    First -- Yes --> Session[(Sign tokens and store refresh token)]
    Session --> Res200([Return 200 OK with access and refresh tokens])
```
