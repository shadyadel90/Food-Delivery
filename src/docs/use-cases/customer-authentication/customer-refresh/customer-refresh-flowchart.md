```mermaid
flowchart TD
    Start([POST /customers/refresh]) --> CheckInput{Valid refreshToken?}
    CheckInput -- No --> Res400[Return 400 Bad Request]
    CheckInput -- Yes --> VerifyJwt{Refresh JWT valid?}
    VerifyJwt -- No --> Res401[Return 401 Unauthorized]

    VerifyJwt -- Yes --> Consume[(Revoke stored token in one UPDATE: hash matches, not revoked, not expired)]
    Consume --> TokenFound{Did a row change?}
    TokenFound -- No --> Res401

    TokenFound -- Yes --> LoadCustomer[(Load active verified customer by userId)]
    LoadCustomer --> CustomerOk{Customer active and phone verified?}
    CustomerOk -- No --> Res403[Return 403 Forbidden]

    CustomerOk -- Yes --> IssueSession[(Sign new access + refresh tokens)]
    IssueSession --> Res200([Return 200 OK + session])
```
