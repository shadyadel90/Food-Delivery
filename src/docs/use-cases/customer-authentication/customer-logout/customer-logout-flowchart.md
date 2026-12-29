```mermaid
flowchart TD
    Start([POST /customers/logout]) --> CheckInput{Valid refreshToken?}
    CheckInput -- No --> Res400[Return 400 Bad Request]
    CheckInput -- Yes --> VerifyJwt{Refresh JWT valid?}
    VerifyJwt -- No --> Res401[Return 401 Unauthorized]

    VerifyJwt -- Yes --> Revoke[(Set revoked_at in one UPDATE: hash and user match, not revoked, not expired)]
    Revoke --> Res200([Return 200 OK, whether or not a row changed])
```
