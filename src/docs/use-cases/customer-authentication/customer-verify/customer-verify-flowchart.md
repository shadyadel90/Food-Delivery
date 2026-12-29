```mermaid
flowchart TD
    Start([POST /customers/verify-phone]) --> CheckInput{Valid customerId and OTP?}
    CheckInput -- No --> Res400[Return 400 Bad Request]
    CheckInput -- Yes --> LoadCustomer[(Load customer by customerId)]

    LoadCustomer --> CustomerExists{Customer exists?}
    CustomerExists -- No --> Res404[Return 404 Not Found]
    CustomerExists -- Yes --> AlreadyVerified{Phone already verified?}
    AlreadyVerified -- Yes --> Res409[Return 409 Conflict]

    AlreadyVerified -- No --> DevBypass{OTP_TEST_CODE_ENABLED is on, not production, and code is 123456?}
    DevBypass -- Yes --> MarkVerified
    DevBypass -- No --> LoadOTP[(Fetch latest unused OTP)]
    LoadOTP --> CheckOTPExists{OTP exists and not expired?}
    CheckOTPExists -- No --> Res400Expired[Return 400 Bad Request: Request a new code]

    CheckOTPExists -- Yes --> ClaimAttempt[(Count one attempt if fewer than 5, in one update)]
    ClaimAttempt --> Claimed{Attempt counted?}
    Claimed -- No, 5 guesses made --> Res429[Return 429 Too Many Requests]
    Claimed -- No, used or expired meanwhile --> Res400Expired

    Claimed -- Yes --> CheckCodeMatch{Code matches?}
    CheckCodeMatch -- No --> Res400Wrong[Return 400 Bad Request: Incorrect verification code]

    CheckCodeMatch -- Yes --> MarkUsed[(Mark OTP used if still unused, in one update)]
    MarkUsed --> FirstToUse{Marked by this request?}
    FirstToUse -- No --> Res400Expired
    FirstToUse -- Yes --> MarkVerified[(Set user.phoneVerified true)]
    MarkVerified --> CreateCart[(Create customer cart)]
    CreateCart --> IssueSession[(Sign access + refresh tokens)]
    IssueSession --> Res200([Return 200 OK + session])
```
