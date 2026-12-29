# Use cases

Customer authentication, profile, cart, checkout, order, restaurant order history, restaurant management, restaurant browsing, payment method, and address flows for the Food Delivery API. Diagrams are Mermaid and render on GitHub, in VS Code/Cursor preview, and on any Markdown viewer with Mermaid support.

## API-wide notes

- **OpenAPI / Swagger docs:** `GET /api/v1/docs` and `GET /api/v1/docs.json` are only enabled when `NODE_ENV` is not `production`. In `production`, both paths return **404**.
- **Rate limiting:** Routes under `API_PREFIX` (excluding `/health`, `/health/*`, and non-production `/docs` paths) enforce rate limits and return **429 Too Many Requests** when exceeded. General requests are bucketed per authenticated user (or signed `fd_did` device cookie / passive device fingerprint for guests) alongside a per-IP network safety limit. Customer, restaurant, and platform admin auth routes apply additional stricter per-device, per-account+IP, and per-IP limits. Rate limiting is disabled when `NODE_ENV=test`.

## Cart

Cart endpoints use a customer Bearer access token. The cart is loaded by `customerId`. Add-item creates the cart if it does not exist. A missing cart or item returns 404.

| Use case | Endpoint | Flowchart | Sequence |
|---|---|---|---|
| [Add item](#add-item) | `POST /cart/items` | [flowchart](./cart/add-item/add_item-flowchart.md) | [sequence](./cart/add-item/add_item-sequence-diagram.md) |
| [View cart](#view-cart) | `GET /cart` | [flowchart](./cart/view-cart/view-cart-flowchart.md) | [sequence](./cart/view-cart/view-cart-sequence-diagram.md) |
| [Edit item](#edit-item) | `PATCH /cart/items/:itemId` | [flowchart](./cart/edit-item/edit-item-flowchart.md) | [sequence](./cart/edit-item/edit-item-sequence-diagram.md) |
| [Delete item](#delete-item) | `DELETE /cart/items/:itemId` | [flowchart](./cart/delete-item/delete-item-flowchart.md) | [sequence](./cart/delete-item/delete-item-sequence-diagram.md) |
| [Clear cart](#clear-cart) | `DELETE /cart` | [flowchart](./cart/clear-cart/clear-cart-flowchart.md) | [sequence](./cart/clear-cart/clear-cart-sequence-diagram.md) |

---

### Add item

`POST /cart/items` — get or create the customer cart, reject mixed-restaurant carts, dishes customers cannot see and more than 99 of one dish, then add or increment the item.

#### Flowchart

```mermaid
flowchart TD
    Start([POST /cart/items]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> ValidateInput{Valid itemId and quantity 1 to 99?}

    ValidateInput -- Invalid --> Res400[Return 400 Bad Request]
    ValidateInput -- Valid --> LoadCart[(Get or create cart and lock its row)]

    LoadCart --> CheckDish{Dish exists?}
    CheckDish -- No --> Res404[Return 404 Item not found]
    CheckDish -- Yes --> CheckVisible{Dish available, menu enabled and a category active?}
    CheckVisible -- No --> Res409[Return 409 Item is unavailable]
    CheckVisible -- Yes --> CheckRestMatch{Cart has items from different restaurant?}
    CheckRestMatch -- Yes --> ResError[Throw restaurant conflict]
    CheckRestMatch -- No --> CheckItemInCart{Item already in cart?}

    CheckItemInCart -- Yes --> CheckMax{New quantity over 99?}
    CheckMax -- Yes --> Res400Max[Return 400 At most 99 of one item]
    CheckMax -- No --> CheckTotal{Line total over 99,999,999.99?}
    CheckItemInCart -- No --> CheckTotal
    CheckTotal -- Yes --> Res400Total[Return 400 Line total too large]
    CheckTotal -- No, item in cart --> IncrQty[Increment item quantity]
    CheckTotal -- No, new item --> PushItem[Insert new cart line]

    IncrQty --> BuildResponse[Load lines + compute subtotal]
    PushItem --> BuildResponse
    BuildResponse --> Res200([Return 200 OK + Updated Cart])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Cart Controller
    participant Auth as requireCustomerAuth
    participant Cart as Cart Service
    participant Store as Cart Repository

    Client->>API: POST /cart/items { itemId, quantity }<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>Cart: addItem(customerId, itemId, quantity)
        Note over Cart,Store: One transaction
        Cart->>Store: lockByCustomerId(customerId)
        Store-->>Cart: locked cart or null

        alt no cart
            Cart->>Store: insertCustomerCart(customerId)
            Cart->>Store: lockByCustomerId(customerId)
            Store-->>Cart: locked cart
        end

        Note over Cart: Unknown dish: 404. Unavailable, disabled menu or category, other restaurant: 409. Over 99 or a line total over 99,999,999.99: 400
        Cart->>Store: add or increment line
        Cart->>Store: getCartItems(cartId)
        Store-->>Cart: lines
        Cart-->>API: cart + lines
        API-->>Client: 200 OK { cart }
    end
```

---

### View cart

`GET /cart` — return the authenticated customer cart. **401** if unauthenticated, **403** if the account is inactive, **404** if no cart exists.

#### Flowchart

```mermaid
flowchart TD
    Start([GET /cart]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> LoadCart[(Fetch cart by customerId)]

    LoadCart --> CartFound{Cart exists?}
    CartFound -- No --> Res404[Return 404 Cart not found]
    CartFound -- Yes --> BuildResponse[Load lines + compute subtotal]
    BuildResponse --> Res200([Return 200 OK + CartResponseDto])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Cart Controller
    participant Auth as requireCustomerAuth
    participant Cart as Cart Service
    participant Store as Cart Repository

    Client->>API: GET /cart<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>Cart: viewCart(customerId)
        Cart->>Store: findByCustomerId(customerId)
        Store-->>Cart: cart or null

        alt cart is null
            Cart-->>API: 404 Cart not found
            API-->>Client: 404 Cart not found
        else cart exists
            Cart->>Store: getCartItems(cartId)
            Store-->>Cart: lines
            Cart-->>API: cart + lines
            API-->>Client: 200 OK { cart }
        end
    end
```

---

### Edit item

`PATCH /cart/items/:itemId` — set quantity from 0 to 99; `quantity == 0` removes the line.

#### Flowchart

```mermaid
flowchart TD
    Start(["PATCH /cart/items/:itemId"]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> ValidateInput{Quantity from 0 to 99?}

    ValidateInput -- Invalid --> Res400[Return 400 Bad Request]
    ValidateInput -- Valid --> LoadCart[(Lock cart, then fetch the line by itemId)]

    LoadCart --> CartFound{Cart exists?}
    CartFound -- No --> Res404Cart[Return 404 Cart not found]
    CartFound -- Yes --> CheckItem{Item in this cart?}
    CheckItem -- No --> Res404[Return 404 Item not in cart]
    CheckItem -- Yes --> CheckZero{quantity == 0?}

    CheckZero -- Yes --> FilterOut[Remove cart line]
    CheckZero -- No --> CheckTotal{Line total over 99,999,999.99?}
    CheckTotal -- Yes --> Res400Total[Return 400 Line total too large]
    CheckTotal -- No --> UpdateQty[Set line quantity]

    FilterOut --> BuildResponse[Load lines + compute subtotal]
    UpdateQty --> BuildResponse
    BuildResponse --> Res200([Return 200 OK + Updated Cart])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Cart Controller
    participant Auth as requireCustomerAuth
    participant Cart as Cart Service
    participant Store as Cart Repository

    Client->>API: PATCH /cart/items/:itemId { quantity }<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>Cart: editItem(customerId, itemId, quantity)
        Note over Cart,Store: One transaction
        Cart->>Store: lockByCustomerId(customerId)
        Cart->>Store: findCartItem(cartId, itemId)
        Store-->>Cart: cart + line or missing

        alt cart not found
            Cart-->>API: 404 Cart not found
            API-->>Client: 404 Cart not found
        else item not in cart
            Cart-->>API: 404 Item not in cart
            API-->>Client: 404 Item not in cart
        else quantity is 0
            Cart->>Store: removeItem(cartItemId)
            Cart->>Store: getCartItems(cartId)
            Cart-->>API: cart + lines
            API-->>Client: 200 OK { cart }
        else line total over 99,999,999.99
            Cart-->>API: 400 Line total too large
            API-->>Client: 400 Bad Request
        else quantity greater than 0
            Cart->>Store: updateItemQuantity(cartItemId, quantity)
            Cart->>Store: getCartItems(cartId)
            Cart-->>API: cart + lines
            API-->>Client: 200 OK { cart }
        end
    end
```

---

### Delete item

`DELETE /cart/items/:itemId` — remove one line from the cart.

#### Flowchart

```mermaid
flowchart TD
    Start(["DELETE /cart/items/:itemId"]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> ValidateInput{Valid itemId?}

    ValidateInput -- No --> Res400[Return 400 Bad Request]
    ValidateInput -- Yes --> LoadCartItem[(Fetch cart line by customerId + itemId)]

    LoadCartItem --> CartFound{Cart exists?}
    CartFound -- No --> Res404Cart[Return 404 Cart not found]
    CartFound -- Yes --> ItemFound{Item in this cart?}
    ItemFound -- No --> Res404Item[Return 404 Item not in cart]
    ItemFound -- Yes --> RemoveLine[Remove cart line]
    RemoveLine --> BuildResponse[Load lines + compute subtotal]
    BuildResponse --> Res200([Return 200 OK + Updated Cart])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Cart Controller
    participant Auth as requireCustomerAuth
    participant Cart as Cart Service
    participant Store as Cart Repository

    Client->>API: DELETE /cart/items/:itemId<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>Cart: removeItem(customerId, itemId)
        Note over Cart,Store: One transaction
        Cart->>Store: lockByCustomerId(customerId)
        Cart->>Store: findCartItem(cartId, itemId)
        Store-->>Cart: cart + line or missing

        alt cart not found
            Cart-->>API: 404 Cart not found
            API-->>Client: 404 Cart not found
        else item not in cart
            Cart-->>API: 404 Item not in cart
            API-->>Client: 404 Item not in cart
        else item exists
            Cart->>Store: removeItem(cartItemId)
            Cart->>Store: getCartItems(cartId)
            Cart-->>API: cart + lines
            API-->>Client: 200 OK { cart }
        end
    end
```

---

### Clear cart

`DELETE /cart` — remove all lines from the authenticated customer cart.

#### Flowchart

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

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Cart Controller
    participant Auth as requireCustomerAuth
    participant Cart as Cart Service
    participant Store as Cart Repository

    Client->>API: DELETE /cart<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>Cart: clearCart(customerId)
        Cart->>Store: lockByCustomerId(customerId)
        Store-->>Cart: cart or null

        alt cart exists
            Cart->>Store: clearCart(cartId)
        end

        Cart-->>API: empty cart
        API-->>Client: 200 OK { message: "Cart cleared successfully", cart: { items: [], subtotal: 0 } }
    end
```

---

## Auth

Customers register with phone and password, verify the phone with an OTP, then login. A verified customer can reset a forgotten password with the same phone OTP. Protected customer routes use `Authorization: Bearer` with an access token. Refresh rotates the stored refresh token. Logout revokes the presented refresh token; the access token stays valid until it expires. SMS sending is not implemented yet; the OTP is logged in development.

An unverified phone cannot login or call protected routes (**403**). A deactivated customer cannot login, refresh, or call protected routes (**403**). `POST /customers/activate` turns that account back on with the same phone and password, and does not issue a session. Invalid credentials are **401**.

| Use case | Endpoint | Flowchart | Sequence |
|---|---|---|---|
| [Register](#register) | `POST /customers/register` | [flowchart](./customer-authentication/customer-register/customer-register-flowchart.md) | [sequence](./customer-authentication/customer-register/customer-register-sequence-diagram.md) |
| [Verify phone](#verify-phone) | `POST /customers/verify-phone` | [flowchart](./customer-authentication/customer-verify/customer-verify-flowchart.md) | [sequence](./customer-authentication/customer-verify/customer-verify-sequence-diagram.md) |
| [Resend OTP](#resend-otp) | `POST /customers/resend-otp` | [flowchart](./customer-authentication/customer-resend-otp/customer-resend-otp-flowchart.md) | [sequence](./customer-authentication/customer-resend-otp/customer-resend-otp-sequence-diagram.md) |
| [Login](#login) | `POST /customers/login` | [flowchart](./customer-authentication/customer-login/customer-login-flowchart.md) | [sequence](./customer-authentication/customer-login/customer-login-sequence-diagram.md) |
| [Forgot password](#forgot-password) | `POST /customers/forgot-password` | [flowchart](./customer-authentication/customer-forgot-password/customer-forgot-password-flowchart.md) | [sequence](./customer-authentication/customer-forgot-password/customer-forgot-password-sequence-diagram.md) |
| [Reset password](#reset-password) | `POST /customers/reset-password` | [flowchart](./customer-authentication/customer-reset-password/customer-reset-password-flowchart.md) | [sequence](./customer-authentication/customer-reset-password/customer-reset-password-sequence-diagram.md) |
| [Refresh](#refresh) | `POST /customers/refresh` | [flowchart](./customer-authentication/customer-refresh/customer-refresh-flowchart.md) | [sequence](./customer-authentication/customer-refresh/customer-refresh-sequence-diagram.md) |
| [Logout](#logout) | `POST /customers/logout` | [flowchart](./customer-authentication/customer-logout/customer-logout-flowchart.md) | [sequence](./customer-authentication/customer-logout/customer-logout-sequence-diagram.md) |
| [Activate account](#activate-account) | `POST /customers/activate` | [flowchart](./customer-authentication/customer-activate/customer-activate-flowchart.md) | [sequence](./customer-authentication/customer-activate/customer-activate-sequence-diagram.md) |

---

### Register

`POST /customers/register` — create an unverified customer (`user.phone_verified = false`) and store a hashed OTP. Email is optional. Phone or email already registered is **409**.

#### Flowchart

```mermaid
flowchart TD
    Start([POST /customers/register]) --> CheckInput{Valid fullName, phoneNumber, password, email?}
    CheckInput -- No --> Res400[Return 400 Bad Request]
    CheckInput -- Yes --> CheckAvailable[(Check phone and email are available)]

    CheckAvailable --> PhoneTaken{Phone already registered?}
    PhoneTaken -- Yes --> Res409Phone[Return 409 Conflict: Phone number already registered]
    PhoneTaken -- No --> EmailTaken{Email already registered?}
    EmailTaken -- Yes --> Res409Email[Return 409 Conflict: Email already registered]

    EmailTaken -- No --> Tx[(Create user, customer, and OTP in one transaction)]
    Tx --> QueueSms[Queue OTP SMS TODO: log code in development]
    QueueSms --> Res201([Return 201 Created + customerId])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant App
    participant API as Auth Controller
    participant Auth as Customer Auth Service
    participant Users as User Service
    participant DB as Database

    Customer->>App: Enters name, phone, password, optional email
    App->>API: POST /customers/register
    API->>Auth: registerCustomer(input)
    Auth->>Users: checkPhoneAndEmailAreAvailable(phone, email)

    alt Phone already registered
        Users-->>Auth: 409 Phone already registered
        Auth-->>API: 409 Conflict
        API-->>App: 409 Conflict
    else Email already registered
        Users-->>Auth: 409 Email already registered
        Auth-->>API: 409 Conflict
        API-->>App: 409 Conflict
    else Phone and email available
        Auth->>DB: BEGIN TRANSACTION
        Auth->>Users: createUserWithTypeCustomer(input)
        Auth->>DB: insert customer + OTP
        Auth->>DB: COMMIT
        Auth->>Auth: Queue OTP SMS (TODO; log in development)
        Auth-->>API: { customerId }
        API-->>App: 201 Created
        App-->>Customer: Show Verify Phone screen
    end
```

---

### Verify phone

`POST /customers/verify-phone` — check the latest unused OTP, set `user.phone_verified = true`, and return an access + refresh session. Already verified is **409**. A code allows five guesses; after that it is **429**. If several requests send the same code at once, one passes and the others are refused.

#### Flowchart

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

#### Sequence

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

---

### Resend OTP

`POST /customers/resend-otp` — invalidate unused codes and store a new OTP for an unverified customer. Already verified is **409**.

#### Flowchart

```mermaid
flowchart TD
    Start([POST /customers/resend-otp]) --> CheckInput{Valid customerId?}
    CheckInput -- No --> Res400[Return 400 Bad Request]
    CheckInput -- Yes --> LoadCustomer[(Load customer by customerId)]

    LoadCustomer --> CustomerExists{Customer exists?}
    CustomerExists -- No --> Res404[Return 404 Not Found]
    CustomerExists -- Yes --> AlreadyVerified{Phone already verified?}
    AlreadyVerified -- Yes --> Res409[Return 409 Conflict]

    AlreadyVerified -- No --> CreateOtp[(Invalidate unused OTP and store a new code)]
    CreateOtp --> QueueSms[Queue OTP SMS TODO: log code in development]
    QueueSms --> Res200([Return 200 OK + customerId])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant App
    participant API as Auth Controller
    participant Auth as Customer Auth Service
    participant OTP as OTP Service

    Customer->>App: Taps Resend code
    App->>API: POST /customers/resend-otp { customerId }
    API->>Auth: resendOtp(input)
    Auth->>Auth: Load customer by customerId

    alt Customer not found
        Auth-->>API: 404 Not Found
        API-->>App: 404 Not Found
    else Phone already verified
        Auth-->>API: 409 Conflict
        API-->>App: 409 Conflict
    else Unverified customer
        Auth->>OTP: createOtp(userId)
        Auth->>Auth: Queue OTP SMS (TODO; log in development)
        Auth-->>API: { customerId }
        API-->>App: 200 OK
        App-->>Customer: Show new code sent
    end
```

---

### Login

`POST /customers/login` — authenticate with phone and password. Wrong phone or password is **401**. Unverified or deactivated is **403**.

#### Flowchart

```mermaid
flowchart TD
    Start([POST /customers/login]) --> CheckInput{Valid phoneNumber and password?}
    CheckInput -- No --> Res400[Return 400 Bad Request]
    CheckInput -- Yes --> LoadUser[(Load user by phone)]

    LoadUser --> UserExists{User exists and password matches?}
    UserExists -- No --> Res401[Return 401 Unauthorized: Invalid credentials]

    UserExists -- Yes --> IsCustomer{User is an active customer type?}
    IsCustomer -- No --> Res401

    IsCustomer -- Yes --> PhoneVerified{Phone verified?}
    PhoneVerified -- No --> Res403Unverified[Return 403 Forbidden: Phone not verified]

    PhoneVerified -- Yes --> IsActive{Customer is active?}
    IsActive -- No --> Res403Deactivated[Return 403 Forbidden: Account deactivated]

    IsActive -- Yes --> IssueSession[(Sign access + refresh tokens)]
    IssueSession --> Res200([Return 200 OK + session])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant App
    participant API as Auth Controller
    participant Auth as Customer Auth Service
    participant Users as User Service

    Customer->>App: Enters phone and password
    App->>API: POST /customers/login { phoneNumber, password }
    API->>Auth: login(input)
    Auth->>Users: getUserByPhone(phoneNumber)

    alt User missing or password mismatch
        Auth-->>API: 401 Unauthorized
        API-->>App: 401 Unauthorized
    else Not a customer
        Auth-->>API: 401 Unauthorized
        API-->>App: 401 Unauthorized
    else Phone not verified
        Auth-->>API: 403 Forbidden
        API-->>App: 403 Forbidden
    else Account deactivated
        Auth-->>API: 403 Forbidden
        API-->>App: 403 Forbidden
    else Active verified customer
        Auth->>Auth: Issue access and refresh tokens
        Auth-->>API: session
        API-->>App: 200 OK { accessToken, refreshToken, customerId }
        App-->>Customer: Show customer home screen
    end
```

---

### Forgot password

`POST /customers/forgot-password` — store a reset code for an active, verified customer. Unknown, unverified, and deactivated phones get the same **200** and no code is stored.

#### Flowchart

```mermaid
flowchart TD
    Start([POST /customers/forgot-password]) --> CheckInput{Valid phoneNumber?}
    CheckInput -- No --> Res400[Return 400 Bad Request]
    CheckInput -- Yes --> LoadUser[(Load user by phone)]

    LoadUser --> Eligible{Active verified customer?}
    Eligible -- No --> Res200([Return 200 OK: same message, no code stored])

    Eligible -- Yes --> CreateOtp[(Invalidate unused OTP and store a new code)]
    CreateOtp --> QueueSms[Queue OTP SMS TODO: log code in development]
    QueueSms --> Res200
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant App
    participant API as Auth Controller
    participant Auth as Customer Auth Service
    participant Users as User Service
    participant OTP as OTP Service

    Customer->>App: Enters phone number
    App->>API: POST /customers/forgot-password { phoneNumber }
    API->>Auth: forgotPassword(input)
    Auth->>Users: findUserByPhone(phoneNumber)

    alt Unknown, unverified, deactivated, or not a customer
        Auth-->>API: no code stored
        API-->>App: 200 OK same message
        App-->>Customer: Show code sent
    else Active verified customer
        Auth->>OTP: createOtp(userId)
        Auth->>Auth: Queue OTP SMS (TODO; log in development)
        Auth-->>API: done
        API-->>App: 200 OK same message
        App-->>Customer: Show code sent
    end
```

---

### Reset password

`POST /customers/reset-password` — check the code, replace the password, and revoke every refresh token in one transaction. No session is issued. A phone that cannot reset returns the same **400** as an incorrect code.

#### Flowchart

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

#### Sequence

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

---

### Refresh

`POST /customers/refresh` — revoke the current refresh token and issue a new access + refresh pair. An invalid or already-used refresh token is **401**. When the same token arrives twice at once, one request gets the new session and the other gets **401**.

#### Flowchart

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

#### Sequence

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

---

### Logout

`POST /customers/logout` — revoke the presented refresh token. A missing, expired, or already revoked token still returns **200**. An invalid refresh JWT is **401**. The access token stays valid until it expires.

#### Flowchart

```mermaid
flowchart TD
    Start([POST /customers/logout]) --> CheckInput{Valid refreshToken?}
    CheckInput -- No --> Res400[Return 400 Bad Request]
    CheckInput -- Yes --> VerifyJwt{Refresh JWT valid?}
    VerifyJwt -- No --> Res401[Return 401 Unauthorized]

    VerifyJwt -- Yes --> Revoke[(Set revoked_at in one UPDATE: hash and user match, not revoked, not expired)]
    Revoke --> Res200([Return 200 OK, whether or not a row changed])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant App
    participant API as Auth Controller
    participant Auth as Customer Auth Service
    participant Refresh as Refresh Token Service

    Customer->>App: Taps log out
    App->>API: POST /customers/logout { refreshToken }
    API->>Auth: logout(input)
    Auth->>Auth: Verify refresh JWT

    alt Invalid JWT
        Auth-->>API: 401 Unauthorized
        API-->>App: 401 Unauthorized
    else Valid JWT
        Auth->>Refresh: revokePresentedToken(userId, refreshToken)
        Refresh->>Refresh: Set revoked_at in one UPDATE where hash and user match, not revoked, not expired
        Note over Refresh: No row changes for a missing, expired, revoked, or foreign token

        Auth-->>API: done
        API-->>App: 200 OK Logged out
        App-->>Customer: Show login screen
    end
```

---

### Activate account

`POST /customers/activate` — set `customer.is_active` to true for a verified customer after the phone and password match. An already active account returns the same **200**. Wrong phone or password is **401**. An unverified phone is **403**. This does not issue a session; the client logs in afterward.

#### Flowchart

```mermaid
flowchart TD
    Start([POST /customers/activate]) --> CheckInput{Valid phoneNumber and password?}
    CheckInput -- No --> Res400[Return 400 Bad Request]
    CheckInput -- Yes --> LoadUser[(Load user by phone)]

    LoadUser --> UserExists{User exists and password matches?}
    UserExists -- No --> Res401[Return 401 Unauthorized: Invalid credentials]

    UserExists -- Yes --> IsCustomer{User is a customer?}
    IsCustomer -- No --> Res401

    IsCustomer -- Yes --> PhoneVerified{Phone verified?}
    PhoneVerified -- No --> Res403[Return 403 Forbidden: Phone not verified]

    PhoneVerified -- Yes --> Already{Account already active?}
    Already -- Yes --> Res200([Return 200 OK: customerId, isActive true])
    Already -- No --> Enable[(Set is_active true)]
    Enable --> Res200
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant App
    participant API as Auth Controller
    participant Auth as Customer Auth Service
    participant Users as User Service
    participant Customers as Customer Service

    Customer->>App: Enters phone and password
    App->>API: POST /customers/activate { phoneNumber, password }
    API->>Auth: activateAccount(input)
    Auth->>Users: getUserByPhone(phoneNumber)

    alt User missing or password mismatch
        Auth-->>API: 401 Unauthorized
        API-->>App: 401 Unauthorized
    else Not a customer
        Auth-->>API: 401 Unauthorized
        API-->>App: 401 Unauthorized
    else Phone not verified
        Auth-->>API: 403 Forbidden
        API-->>App: 403 Forbidden
    else Already active
        Auth-->>API: { customerId, isActive: true }
        API-->>App: 200 OK
        App-->>Customer: Ask them to log in
    else Deactivated verified customer
        Auth->>Customers: activateAccount(customerId)
        Customers-->>Auth: { customerId, isActive: true }
        Auth-->>API: { customerId, isActive: true }
        API-->>App: 200 OK
        App-->>Customer: Ask them to log in
    end
```

---

## Profile

A customer reads and updates their own profile with a Bearer access token. Name and email live on `user`. Phone is the login identifier and is returned read-only. An empty update is **400**. An email that belongs to another user is **409**. Deactivation sets `customer.is_active` to false and revokes every refresh token. An order that is pending, confirmed, preparing, or on the way blocks deactivation with **409**.

| Use case | Endpoint | Flowchart | Sequence |
|---|---|---|---|
| [View profile](#view-profile) | `GET /customers/profile` | [flowchart](./customer-profile/view-profile/view-profile-flowchart.md) | [sequence](./customer-profile/view-profile/view-profile-sequence-diagram.md) |
| [Update profile](#update-profile) | `PATCH /customers/profile` | [flowchart](./customer-profile/update-profile/update-profile-flowchart.md) | [sequence](./customer-profile/update-profile/update-profile-sequence-diagram.md) |
| [Deactivate account](#deactivate-account) | `POST /customers/deactivate` | [flowchart](./customer-profile/deactivate-account/deactivate-account-flowchart.md) | [sequence](./customer-profile/deactivate-account/deactivate-account-sequence-diagram.md) |

---

### View profile

`GET /customers/profile` — return the authenticated customer's name, phone, email, and account flags.

#### Flowchart

```mermaid
flowchart TD
    Start(["GET /customers/profile"]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> Load[(Load customer and user by customerId)]

    Load --> Found{Customer and user exist?}
    Found -- No --> Res404[Return 404 Customer not found]
    Found -- Yes --> Map[Map fullName, phoneNumber, email, phoneVerified, isActive]
    Map --> Res200([Return 200 OK + CustomerProfile])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Customer Controller
    participant Auth as requireCustomerAuth
    participant Customers as Customer Service
    participant Store as Customer Repository

    Client->>API: GET /customers/profile<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>Customers: getProfile(customerId)
        Customers->>Store: getCustomer({ customerId })
        Store-->>Customers: customer + user or null

        alt customer or user missing
            Customers-->>API: 404 Customer not found
            API-->>Client: 404 Customer not found
        else customer exists
            Customers-->>API: profile
            API-->>Client: 200 OK { customerId, fullName, phoneNumber, email, phoneVerified, isActive }
        end
    end
```

---

### Update profile

`PATCH /customers/profile` — only `fullName` and `email` change. An empty body is **400**. An email owned by another user is **409**. Sending `email: null` clears it.

#### Flowchart

```mermaid
flowchart TD
    Start(["PATCH /customers/profile"]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> Validate{Body has fullName and/or email?}

    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Load[(Load customer and user by customerId)]
    Load --> Found{Customer and user exist?}
    Found -- No --> Res404[Return 404 Customer not found]

    Found -- Yes --> EmailSent{Email sent?}
    EmailSent -- No --> Save[(Update sent fields on user)]
    EmailSent -- Yes --> Taken{Email belongs to another user?}
    Taken -- Yes --> Res409[Return 409 Conflict: Email already registered]
    Taken -- No --> Save

    Save --> Map[Map updated profile]
    Map --> Res200([Return 200 OK + CustomerProfile])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Customer Controller
    participant Auth as requireCustomerAuth
    participant Customers as Customer Service
    participant Users as User Service
    participant Store as User Repository

    Client->>API: PATCH /customers/profile { fullName?, email? }<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else body has no fields
        API-->>Client: 400 Bad Request
    else valid customer
        API->>Customers: updateProfile(customerId, body)
        Customers->>Customers: getCustomerById(customerId)

        alt customer or user missing
            Customers-->>API: 404 Customer not found
            API-->>Client: 404 Customer not found
        else email belongs to another user
            Customers->>Users: checkEmailIsAvailable(email, userId)
            Users->>Store: getUserByEmail(email)
            Store-->>Users: other user
            Users-->>API: 409 Email already registered
            API-->>Client: 409 Conflict
        else fields are valid
            Customers->>Users: updateProfile(userId, sent fields)
            Users->>Store: updateProfile(userId, sent fields)
            Store-->>Users: updated
            Users-->>Customers: done
            Customers-->>API: profile
            API-->>Client: 200 OK { customerId, fullName, phoneNumber, email, phoneVerified, isActive }
        end
    end
```

---

### Deactivate account

`POST /customers/deactivate` — set `customer.is_active` to false and revoke every refresh token for the authenticated customer. An order that is pending, confirmed, preparing, or on the way returns **409** and leaves the account active.

#### Flowchart

```mermaid
flowchart TD
    Start([POST /customers/deactivate]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> InProgress{Order pending, confirmed, preparing, or on the way?}
    InProgress -- Yes --> Res409[Return 409 Conflict]
    InProgress -- No --> Save[(Set is_active false and revoke refresh tokens)]
    Save --> Res200([Return 200 OK: customerId, isActive false])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Customer Controller
    participant Auth as requireCustomerAuth
    participant Customers as Customer Service
    participant Orders as Order Service
    participant Store as Customer Repository
    participant Refresh as Refresh Token Service

    Client->>API: POST /customers/deactivate<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>Customers: deactivateAccount(customerId, userId)
        Customers->>Orders: CustomerhasInProgressOrder(customerId)

        alt order in progress
            Orders-->>Customers: true
            Customers-->>API: 409 Conflict
            API-->>Client: 409 Conflict
        else no order in progress
            Customers->>Store: set is_active false
            Customers->>Refresh: revokeAllForUser(userId)
            Customers-->>API: { customerId, isActive: false }
            API-->>Client: 200 OK
        end
    end
```

---

## Order

Order summary, place order, order details, and customer order history use a customer Bearer access token. The cart is loaded by `customerId`. Order details returns one order that belongs to that customer. Customer order history returns a paginated list of past orders for that customer.

Order summary is a read-only checkout quote from the customer cart. It does not create an `order` row. An unauthenticated request is **401**, a missing cart is **404**, and an empty cart is **422**.

Restaurant order history lists persisted orders for one restaurant. An unknown restaurant is **404**. An empty history is **200** with `orders: []`.

Customer order history lists persisted orders for the authenticated customer. An unauthenticated customer is **401**. An empty history is **200** with `orders: []`.

| Use case | Endpoint | Flowchart | Sequence |
|---|---|---|---|
| [Order summary](#order-summary) | `GET /orders/summary` | [flowchart](./order/summary/order-summary-flowchart.md) | [sequence](./order/summary/order-summary-sequence-diagram.md) |
| [Place order](#place-order) | `POST /orders` | [flowchart](./order/place-order/place-order-flowchart.md) | [sequence](./order/place-order/place-order-sequence-diagram.md) |
| [Order details](#order-details) | `GET /orders/:orderId` | [flowchart](./order/order-details/order-details-flowchart.md) | [sequence](./order/order-details/order-details-sequence-diagram.md) |
| [Restaurant order history](#restaurant-order-history) | `GET /restaurants/:restaurantId/orders` | [flowchart](./order/restaurant-history/restaurant-order-history-flowchart.md) | [sequence](./order/restaurant-history/restaurant-order-history-sequence-diagram.md) |
| [Customer order history](#customer-order-history) | `GET /customers/orders` | [flowchart](./order/customer-history/customer-order-history-flowchart.md) | [sequence](./order/customer-history/customer-order-history-sequence-diagram.md) |
| [Cancel customer order](#cancel-customer-order) | `PATCH /customers/orders/:orderId/cancel` | — | — |
| [Track order](#track-order) | `GET /customers/orders/:orderId/track` | — | — |
| [Rate delivered order](#rate-delivered-order) | `POST /customers/orders/:orderId/rating` | — | — |
| [Cancel restaurant order](#cancel-restaurant-order) | `PATCH /restaurants/:restaurantId/orders/:orderId/cancel` | — | — |
| [Update restaurant order status](#update-restaurant-order-status) | `PATCH /restaurants/:restaurantId/orders/:orderId/status` | — | — |

A customer cancels only a pending order. A restaurant cancels a pending or confirmed order, and is the only actor that moves status: pending → confirmed → preparing → on the way → delivered. Tracking reads one order for the authenticated customer. A delivered order can be rated once by that customer; a second rating is rejected.

### Cancel customer order

`PATCH /customers/orders/:orderId/cancel` — the authenticated customer cancels a pending order. Confirmed and later statuses return **409**. Another customer's order returns **404**.

### Track order

`GET /customers/orders/:orderId/track` — returns the status of one order owned by the authenticated customer.

### Rate delivered order

`POST /customers/orders/:orderId/rating` — creates one rating after delivery and recalculates the restaurant's average (two decimals) from all its ratings, in one transaction. The lookup is for that customer. An existing rating returns **409** and is not updated.

### Cancel restaurant order

`PATCH /restaurants/:restaurantId/orders/:orderId/cancel` — the restaurant cancels a pending or confirmed order. A missing restaurant or order returns **404**.

### Update restaurant order status

`PATCH /restaurants/:restaurantId/orders/:orderId/status` — the restaurant moves its own order one step at a time. The update uses the order id. A missing restaurant or order returns **404**.

---

### Order summary

`GET /orders/summary` — quote the authenticated customer cart with subtotal, service fees, and total. **Does not persist an order.** An unauthenticated request is **401**, a missing cart is **404**, and an empty cart is **422**.

#### Flowchart

```mermaid
flowchart TD
    Start([GET /orders/summary]) --> Auth{Valid customer Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Active{Account active and phone verified?}
    Active -- No --> Res403[Return 403 Forbidden]
    Active -- Yes --> LoadCart[(Fetch cart by customerId)]

    LoadCart --> CartFound{Cart exists?}
    CartFound -- No --> Res404[Return 404 Cart not found]
    CartFound -- Yes --> HasItems{Cart has items?}
    HasItems -- No --> Res422[Return 422 Cart is empty]
    HasItems -- Yes --> BuildQuote[Map lines + subtotal + serviceFees + totalAmount]
    BuildQuote --> Res200([Return 200 OK + OrderSummaryResponseDto])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Order Controller
    participant Auth as requireCustomerAuth
    participant Orders as Order Service
    participant Cart as Cart Service
    participant Store as Cart Repository

    Client->>API: GET /orders/summary<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>Orders: getSummary(customerId)
        Orders->>Cart: viewCart(customerId)
        Cart->>Store: findByCustomerId(customerId)
        Store-->>Cart: cart or null

        alt cart is null
            Cart-->>Orders: null
            Orders-->>API: 404 Cart not found
            API-->>Client: 404 Cart not found
        else cart exists
            Cart->>Store: getCartItems(cartId)
            Store-->>Cart: lines
            Cart-->>Orders: cart + lines

            alt lines are empty
                Orders-->>API: 422 Cart is empty
                API-->>Client: 422 Cart is empty
            else cart has items
                Orders-->>API: lines
                API-->>Client: 200 OK { restaurantId, items, subtotal, serviceFees, totalAmount }
            end
        end
    end
```

---

### Place order

`POST /orders` — validate customer identity and payload, run the Place Order Chain of Responsibility (CartHandler, RestaurantHandler, AddressHandler, PaymentMethodHandler, OrderCalculationHandler), then lock the cart, compare prices and lines again, and write the order, items, tracking and payment in the same transaction. If a price changed, the answer is **409**, no order is made and the cart holds the current prices. A restaurant whose `status` is `busy`, `pause`, or `closed` is **409** and nothing is written.

#### Flowchart

```mermaid
flowchart TD
    A[Customer submits order POST /orders] --> B{Valid Bearer access token?}

    B -- No --> C[Return 401 Unauthorized]
    B -- Yes --> D{Valid request body?}

    D -- No --> E[Return 400 Bad Request]
    D -- Yes --> F[Build & execute Place Order Chain]

    subgraph COR [Chain of Responsibility]
        F --> H1[1. CartHandler: Load customer cart]
        H1 --> H1_Check{Cart exists and has items?}
        H1_Check -- No --> H1_Err[Return 400 Empty cart]
        H1_Check -- Yes --> H1_Avail{Every dish available, menu enabled and a category active?}
        H1_Avail -- No --> H1_AvailErr[Return 400 Items unavailable]
        H1_Avail -- Yes --> H2[2. RestaurantHandler: Validate restaurant]

        H2 --> H2_Check{Restaurant exists and active?}
        H2_Check -- No --> H2_Err[Return 404 Restaurant not found]
        H2_Check -- Yes --> H2_Open{Restaurant status is open?}
        H2_Open -- No --> H2_OpenErr[Return 409 Not accepting orders]
        H2_Open -- Yes --> H3[3. AddressHandler: Validate address]

        H3 --> H3_Check{Customer address exists?}
        H3_Check -- No --> H3_Err[Return 404 Address not found]
        H3_Check -- Yes --> H4[4. PaymentMethodHandler: Validate payment method]

        H4 --> H4_Check{Payment method exists and active?}
        H4_Check -- No --> H4_Err[Return 404 Payment method not found]
        H4_Check -- Yes --> H5[5. OrderCalculationHandler: Calculate totals & item snapshots]
    end

    H5 --> TX[Begin Database Transaction]

    subgraph Persistence [One Transaction]
        TX --> L1[Lock the cart row]
        L1 --> L2{Any price different from the menu?}
        L2 -- Yes, and a new line total is over 99,999,999.99 --> L2_Max[Roll back, return 400 Line total too large]
        L2 -- Yes --> L2_Err[Save current prices in the cart, return 409 Price changed]
        L2 -- No --> L3{Same lines as the ones checked?}
        L3 -- No --> L3_Err[Roll back, return 409 Cart changed or already ordered]
        L3 -- Yes --> L4{Order total over 99,999,999.99?}
        L4 -- Yes --> L4_Err[Roll back, return 400 Order total too large]
        L4 -- No --> W1[Clear cart lines]
        W1 --> W2[Insert Order with PENDING status & address snapshot]
        W2 --> W3[Insert Order Items snapshot records]
        W3 --> W4[Insert initial OrderTracking record PENDING]
        W4 --> W5[Insert Payment Transaction PENDING with idempotency key]
        W5 --> W6[Commit Database Transaction]
    end

    W6 --> Res[Return 201 Created + OrderDetailsResponse]
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant API as Order API (Controller)
    participant Orders as Order Service
    participant Chain as Place Order Chain (CoR)
    participant Cart as Cart Service
    participant Rest as Restaurant Service
    participant Addr as Address Service
    participant Pay as Payment Method Service
    participant DB as Database

    Customer->>API: POST /orders { addressId, paymentMethodId }<br/>[Header: Authorization: Bearer]

    API->>API: Validate Bearer token & request body

    alt Missing/invalid access token
        API-->>Customer: 401 Unauthorized
    else Invalid request payload
        API-->>Customer: 400 Bad Request
    else Valid request
        API->>Orders: placeOrder(customerId, input)
        Orders->>Chain: buildPlaceOrderChain().handle(ctx)

        Note over Chain,Cart: 1. CartHandler
        Chain->>Cart: getCartWithItemsByCustomerId(customerId)
        Cart-->>Chain: cartWithItems (cart, items)

        alt Cart is missing or empty
            Chain-->>API: 400 Bad Request (EMPTY_CART)
            API-->>Customer: 400 Bad Request
        else Any item unavailable
            Chain-->>API: 400 Bad Request (ITEMS_UNAVAILABLE)
            API-->>Customer: 400 Bad Request
        else Cart items valid
            Note over Chain,Rest: 2. RestaurantHandler
            Chain->>Rest: getRestaurantAcceptingOrders(restaurantId)
            Rest-->>Chain: restaurant or error

            alt Restaurant not found or inactive
                Chain-->>API: 404 Not Found (RESTAURANT_NOT_FOUND)
                API-->>Customer: 404 Not Found
            else Restaurant status is busy, pause, or closed
                Chain-->>API: 409 Conflict (NOT_ACCEPTING_ORDERS)
                API-->>Customer: 409 Conflict
            else Restaurant is active and open
                Note over Chain,Addr: 3. AddressHandler
                Chain->>Addr: getCustomerAddressById(customerId, addressId)
                Addr-->>Chain: address

                alt Address not found for customer
                    Chain-->>API: 404 Not Found (ADDRESS_NOT_FOUND)
                    API-->>Customer: 404 Not Found
                else Address is valid
                    Note over Chain,Pay: 4. PaymentMethodHandler
                    Chain->>Pay: getActivePaymentMethodById(paymentMethodId)
                    Pay-->>Chain: paymentMethod

                    alt Payment method not found or inactive
                        Chain-->>API: 404 Not Found (PAYMENT_METHOD_NOT_FOUND)
                        API-->>Customer: 404 Not Found
                    else Payment method is active
                        Note over Chain: 5. OrderCalculationHandler
                        Chain->>Chain: Compute serviceFees & totalAmount
                        Chain->>Chain: Build order item snapshot data
                        Chain-->>Orders: Populated PlaceOrderContext

                        Note over Orders,DB: One Database Transaction
                        Orders->>DB: BEGIN TRANSACTION (runInTransaction)
                        Orders->>Cart: lockCart(customerId, manager)
                        Cart->>DB: select cart for update
                        Orders->>Cart: refreshChangedPrices(cartId, manager)
                        Cart->>DB: update lines whose price differs from the menu
                        Note over Orders,Cart: A line changed: commit the prices, write no order, 409 Conflict (PRICE_CHANGED)
                        Note over Orders,Cart: A new line total over 99,999,999.99: roll back, 400 Bad Request (LINE_TOTAL_TOO_LARGE)
                        Orders->>Cart: getCartWithItemsByCustomerId(customerId, manager)
                        Note over Orders,Cart: Different from the lines checked: roll back, 409 Conflict (CART_CHANGED)
                        Note over Orders: Order total over 99,999,999.99: roll back, 400 Bad Request (TOTAL_TOO_LARGE)
                        Orders->>Cart: clearCartLines(cartId, manager)
                        Cart->>DB: delete cart items
                        Orders->>DB: insertOrder(PENDING, addressSnapshot, totalAmount)
                        DB-->>Orders: order (orderId)
                        Orders->>DB: insertOrderItems(orderId, orderItems)
                        Orders->>DB: insertTrackingOrder(orderId, PENDING)
                        Orders->>DB: insertPaymentTransaction(customerId, amount, idempotencyKey, PENDING)
                        Orders->>DB: COMMIT TRANSACTION
                        DB-->>Orders: Transaction committed

                        Orders-->>API: { order, items }
                        API-->>Customer: 201 Created (OrderDetailsResponseDto)
                    end
                end
            end
        end
    end
```

---

### Order details

`GET /orders/:orderId` — authenticate the customer, load the order by order id and customer id, return not found if it is missing or belongs to another customer, then map and return order details.

#### Flowchart

```mermaid
flowchart TD
    A[Customer requests order details] --> B{User authenticated?}

    B -- No --> C[Return authentication error]
    B -- Yes --> D[Read order ID from request]

    D --> E[Load order by order ID and customer ID]

    E --> F{Order exists and belongs to customer?}
    F -- No --> G[Return order not found error]
    F -- Yes --> H[Load complete order details]

    H --> I[Build order details response]
    I --> J[Return order details]
```

#### Sequence

```mermaid
sequenceDiagram
    actor Customer
    participant API as Order API
    participant DB as Database

    Customer->>API: GET /orders/{orderId}

    API->>API: Validate authentication

    alt User is not authenticated
        API-->>Customer: Return authentication error
    else User is authenticated
        API->>DB: Load complete order by orderId and customerId

        alt Order does not exist or belongs to another user
            DB-->>API: No order found
            API-->>Customer: Return order not found error
        else Order found
            DB-->>API: Return complete order details
            API->>API: Build order details DTO
            API-->>Customer: Return order details
        end
    end
```

---

### Restaurant order history

`GET /restaurants/:restaurantId/orders` — paginated orders for one restaurant, newest first. Optional `status`, `page`, and `limit`. Unknown restaurant is **404**. Empty history is **200** with `orders: []`.

#### Flowchart

```mermaid
flowchart TD
    Start(["GET /restaurants/:restaurantId/orders"]) --> Validate{Valid restaurantId and query?}
    Validate -- No --> Res400[400 Bad Request]
    Validate -- Yes --> LoadRestaurant[(Load restaurant)]
    LoadRestaurant --> Exists{Restaurant exists?}
    Exists -- No --> Res404[404 Restaurant not found]
    Exists -- Yes --> LoadOrders[(Orders by restaurantId newest first)]
    LoadOrders --> Res200(["200 paginated history"])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Orders as Order Service
    participant Restaurants as Restaurant Repository
    participant Store as Order Repository

    Client->>API: GET /restaurants/:restaurantId/orders?status&page&limit
    API->>API: validateRequest params + query

    alt invalid restaurantId or query
        API-->>Client: 400 Bad Request
    else valid input
        API->>Orders: listForRestaurant(restaurantId, query)
        Orders->>Restaurants: findById(restaurantId)
        Restaurants-->>Orders: restaurant or null

        alt restaurant is null
            Orders-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else restaurant exists
            Orders->>Store: findByRestaurantId(restaurantId, status, page, limit)
            Store-->>Orders: rows + total
            Orders-->>API: paginated history
            API-->>Client: 200 OK { restaurantId, orders, page, limit, total }
        end
    end
```

---

### Customer order history

`GET /customers/orders` — authenticate the customer via a Bearer access token, validate query parameters (`status`, `page`, `limit`), fetch paginated orders newest first, and return paginated order history with item counts. An unauthenticated customer is **401**. An empty history is **200** with `orders: []`.

#### Flowchart

```mermaid
flowchart TD
    Start(["GET /customers/orders?status&page&limit"]) --> CheckAuth{Valid Bearer access token?}
    CheckAuth -- No --> Res401[401 Unauthorized]
    CheckAuth -- Yes --> LoadCustomer[(Load active verified customer by userId)]

    LoadCustomer --> CustomerOk{Customer active and phone verified?}
    CustomerOk -- No --> Res403[403 Forbidden]
    CustomerOk -- Yes --> ValidateQuery{Valid query params: status, page, limit?}

    ValidateQuery -- No --> Res400[400 Bad Request]
    ValidateQuery -- Yes --> LoadOrders[(Query orders by customerId newest first with pagination)]

    LoadOrders --> OrdersFound{Has orders?}
    OrdersFound -- No --> Res200Empty(["200 OK with empty orders list [] and total 0"])
    OrdersFound -- Yes --> MapHistory[Map orders with item counts and snapshots]
    MapHistory --> Res200(["200 OK with paginated order history"])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Customer Controller
    participant Auth as requireCustomerAuth
    participant Customers as Customer Service
    participant Orders as Order Service
    participant Store as Order Repository

    Client->>API: GET /customers/orders?status&page&limit<br/>[Header: Authorization: Bearer]
    API->>Auth: verify access token and load active customer

    alt access token missing or invalid
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else account deactivated or phone not verified
        Auth-->>API: 403 Forbidden
        API-->>Client: 403 Forbidden
    else valid customer
        API->>API: validateRequest query (status, page, limit)

        alt invalid query params
            API-->>Client: 400 Bad Request
        else valid query
            API->>Customers: getCustomerOrders(customerId, query)
            Customers->>Orders: getCustomerOrders(customerId, query)
            Orders->>Store: findByCustomerId(customerId, status, skip, take)
            Store-->>Orders: { rows, total }
            Orders-->>Customers: { customerId, orders, page, limit, total }
            Customers-->>API: paginated history
            API-->>Client: 200 OK { customerId, orders, page, limit, total }
        end
    end
```

---

## Payment method

The customer opens Payment Settings, views available payment methods, then sets one as the default. List uses `GET /payment-methods`. Set default uses `PUT /customers/preferred-payment-method`.

| Use case | Endpoint | Flowchart | Sequence |
|---|---|---|---|
| [List payment methods for customer](#list-payment-methods-for-customer) | `GET /payment-methods` | [flowchart](./payment-method/list-for-customer/list-payment-methods-for-customer-flowchart.md) | [sequence](./payment-method/list-for-customer/list-payment-methods-for-customer-sequence-diagram.md) |
| [Add customer preferred method](#add-customer-preferred-method) | `PUT /customers/preferred-payment-method` | [flowchart](./payment-method/add-customer-prefered-method/add-customer-prefered-method-flowchart%20copy.md) | [sequence](./payment-method/add-customer-prefered-method/add-customer-prefered-method-sequence-diagram.md) |

---

### List payment methods for customer

`GET /payment-methods` — the customer opens Payment Settings and the app requests available payment methods. Requires a Bearer access token. Returns display fields plus `isPreferred`. Does not return `config`.

#### Flowchart

```mermaid
flowchart TD
    Start(["GET /payment-methods"]) --> CheckAuth{Valid Bearer access token?}
    CheckAuth -- No --> Res401[401 Unauthorized]
    CheckAuth -- Yes --> LoadMethods["Load active methods left-joined to preferred for this customer"]
    LoadMethods --> Res200(["200 OK with customerId and paymentMethods"])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant App
    participant System

    Customer->>App: Opens Payment Settings
    App->>System: Request available payment methods
    System-->>App: Return list of methods
    App-->>Customer: Display payment methods
```

---

### Add customer preferred method

`PUT /customers/preferred-payment-method` — the customer selects a method and clicks Set as Default. The system validates the method is active, then creates the preferred method, leaves it unchanged if it is already the same, or updates it if it is different.

#### Flowchart

```mermaid
flowchart TD
    Start(["Customer opens Payment Settings"]) --> ViewMethods["View available payment methods"]
    ViewMethods --> SelectMethod["Customer selects a payment method"]
    SelectMethod --> SetDefault["Customer sets it as default"]
    SetDefault --> ValidateMethod{Is method valid and active?}
    
    ValidateMethod -- No --> Error["Show error message"]
    ValidateMethod -- Yes --> HasExisting{Does customer have existing preferred method?}
    
    HasExisting -- No --> SetAsDefault["Set selected as preferred"]
    HasExisting -- Yes --> IsSame{Is this the same as current preferred?}
    
    IsSame -- Yes --> NoChange["No change needed"]
    IsSame -- No --> UpdateDefault["Update to new default method"]
    
    SetAsDefault --> Success["Show confirmation"]
    NoChange --> Success
    UpdateDefault --> Success
    Error --> EndNode(["End"])
    Success --> EndNode
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant App
    participant System

    Customer->>App: Opens Payment Settings
    App->>System: Request available payment methods
    System-->>App: Return list of methods
    App-->>Customer: Display payment methods

    Customer->>App: Selects a method + clicks "Set as Default"
    App->>System: Request to set method as default

    System->>System: Validate method exists and is active

    alt Method invalid or inactive
        System-->>App: Error
        App-->>Customer: Show error message
    else Method valid and active
        System->>System: Check if customer has existing preferred method

        alt No existing preferred
            System->>System: Set selected as preferred
            System-->>App: Success
            App-->>Customer: Show "Default payment method set"
        else Has existing preferred
            System->>System: Check if same as current preferred

            alt Same method
                System-->>App: No change needed
                App-->>Customer: Show "Already set as default"
            else Different method
                System->>System: Update to new default method
                System-->>App: Success
                App-->>Customer: Show "Default payment method updated"
            end
        end
    end
```

---

## Address

Customers manage delivery addresses used at checkout. Every route requires a Bearer access token. An unknown customer is **401**. Another customer's address, or a soft-deleted address, is **404**. The first address is saved as the default. Setting a default clears the others in one transaction. Deleting the default promotes the newest remaining address.

| Use case | Endpoint | Flowchart | Sequence |
|---|---|---|---|
| [List addresses](#list-addresses) | `GET /addresses` | [flowchart](./address/list/list-addresses-flowchart.md) | [sequence](./address/list/list-addresses-sequence-diagram.md) |
| [Create address](#create-address) | `POST /addresses` | [flowchart](./address/create/create-address-flowchart.md) | [sequence](./address/create/create-address-sequence-diagram.md) |
| [Update address](#update-address) | `PATCH /addresses/:addressId` | [flowchart](./address/update/update-address-flowchart.md) | [sequence](./address/update/update-address-sequence-diagram.md) |
| [Delete address](#delete-address) | `DELETE /addresses/:addressId` | [flowchart](./address/delete/delete-address-flowchart.md) | [sequence](./address/delete/delete-address-sequence-diagram.md) |
| [Set default address](#set-default-address) | `PUT /addresses/:addressId/default` | [flowchart](./address/set-default/set-default-address-flowchart.md) | [sequence](./address/set-default/set-default-address-sequence-diagram.md) |

---

### List addresses

`GET /addresses` — active addresses for the customer, default first. An empty list is **200** with `addresses: []`.

#### Flowchart

```mermaid
flowchart TD
    Start(["GET /addresses"]) --> CheckAuth{Valid Bearer access token?}
    CheckAuth -- No --> Res401[401 Unauthorized]
    CheckAuth -- Yes --> LoadCustomer{Customer exists?}
    LoadCustomer -- No --> Res401b[401 Unauthorized]
    LoadCustomer -- Yes --> Load[(Load addresses where deleted_at is null, default first)]
    Load --> Res200(["200 OK with customerId and addresses"])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Address Controller
    participant Customers as Customer Service
    participant Addresses as Address Service
    participant Store as Address Repository

    Client->>API: GET /addresses<br/>[Header: Authorization: Bearer]
    API->>API: requireCustomerAuth

    alt header missing or invalid
        API-->>Client: 401 Unauthorized
    else valid access token
        API->>Customers: listAddresses(customerId)
        Customers->>Customers: getCustomerById(customerId)

        alt customer not found
            Customers-->>API: 401 Unauthorized
            API-->>Client: 401 Unauthorized
        else customer exists
            Customers->>Addresses: listForCustomer(customerId)
            Addresses->>Store: listByCustomer(customerId)
            Store-->>Addresses: addresses
            Addresses-->>Customers: customerId + addresses
            Customers-->>API: address list
            API-->>Client: 200 OK { customerId, addresses }
        end
    end
```

---

### Create address

`POST /addresses` — required `city`, `area`, and `street`. The first address is the default. `isDefault: true` clears every other default in one transaction. Returns **201**.

#### Flowchart

```mermaid
flowchart TD
    Start(["POST /addresses"]) --> CheckAuth{Valid Bearer access token?}
    CheckAuth -- No --> Res401[401 Unauthorized]
    CheckAuth -- Yes --> ValidateBody{Valid body?}
    ValidateBody -- No --> Res400[400 Bad Request]
    ValidateBody -- Yes --> LoadCustomer{Customer exists?}
    LoadCustomer -- No --> Res401b[401 Unauthorized]
    LoadCustomer -- Yes --> Count{Any active addresses?}
    Count -- No --> SaveDefault[(Insert as default)]
    Count -- Yes --> Flag{isDefault true?}
    Flag -- Yes --> Tx[(Clear other defaults, then insert as default)]
    Flag -- No --> Save[(Insert with isDefault false)]
    SaveDefault --> Res201(["201 Created"])
    Tx --> Res201
    Save --> Res201
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Address Controller
    participant Customers as Customer Service
    participant Addresses as Address Service
    participant Store as Address Repository

    Client->>API: POST /addresses { city, area, street, ... }<br/>[Header: Authorization: Bearer]
    API->>API: requireCustomerAuth + validateRequest body

    alt header missing or invalid
        API-->>Client: 401 Unauthorized
    else body invalid
        API-->>Client: 400 Bad Request
    else valid
        API->>Customers: createAddress(customerId, body)
        Customers->>Customers: getCustomerById(customerId)

        alt customer not found
            Customers-->>API: 401 Unauthorized
            API-->>Client: 401 Unauthorized
        else customer exists
            Customers->>Addresses: create(customerId, body)
            Addresses->>Store: createForCustomer(customerId, body)
            alt first address or isDefault true
                Store->>Store: transaction: clear defaults, insert isDefault true
            else not default
                Store->>Store: insert isDefault false
            end
            Store-->>Addresses: address
            Addresses-->>Customers: address
            Customers-->>API: address
            API-->>Client: 201 Created
        end
    end
```

---

### Update address

`PATCH /addresses/:addressId` — only fields sent in the body change. An empty body is **400**. Clearing `isDefault` on the only default is **409**.

#### Flowchart

```mermaid
flowchart TD
    Start(["PATCH /addresses/:addressId"]) --> CheckAuth{Valid Bearer access token?}
    CheckAuth -- No --> Res401[401 Unauthorized]
    CheckAuth -- Yes --> Validate{Valid params and body?}
    Validate -- No --> Res400[400 Bad Request]
    Validate -- Yes --> LoadCustomer{Customer exists?}
    LoadCustomer -- No --> Res401b[401 Unauthorized]
    LoadCustomer -- Yes --> Load{Address belongs to customer?}
    Load -- No --> Res404[404 Address not found]
    Load -- Yes --> Default{Setting isDefault false on the only default?}
    Default -- Yes --> Res409[409 Conflict]
    Default -- No --> Write{isDefault true?}
    Write -- Yes --> Tx[(Clear other defaults, then update)]
    Write -- No --> Save[(Update sent fields)]
    Tx --> Res200(["200 OK"])
    Save --> Res200
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Address Controller
    participant Customers as Customer Service
    participant Addresses as Address Service
    participant Store as Address Repository

    Client->>API: PATCH /addresses/:addressId<br/>[Header: Authorization: Bearer]
    API->>API: requireCustomerAuth + validateRequest

    alt header missing or invalid
        API-->>Client: 401 Unauthorized
    else params or body invalid
        API-->>Client: 400 Bad Request
    else valid
        API->>Customers: updateAddress(customerId, addressId, body)
        Customers->>Customers: getCustomerById(customerId)

        alt customer not found
            Customers-->>API: 401 Unauthorized
            API-->>Client: 401 Unauthorized
        else customer exists
            Customers->>Addresses: update(customerId, addressId, body)

            alt body has no fields
                Addresses-->>API: 400 Bad Request
                API-->>Client: 400 Bad Request
            else address not found
                Addresses->>Store: getById(customerId, addressId)
                Store-->>API: 404 Address not found
                API-->>Client: 404 Address not found
            else clearing the only default
                Addresses-->>API: 409 Conflict
                API-->>Client: 409 Conflict
            else address updated
                Addresses->>Store: transaction: update row, clear other defaults when needed
                Store-->>API: address
                API-->>Client: 200 OK
            end
        end
    end
```

---

### Delete address

`DELETE /addresses/:addressId` — soft delete. If it was the default, the newest remaining address becomes the default.

#### Flowchart

```mermaid
flowchart TD
    Start(["DELETE /addresses/:addressId"]) --> CheckAuth{Valid Bearer access token?}
    CheckAuth -- No --> Res401[401 Unauthorized]
    CheckAuth -- Yes --> Validate{Valid addressId?}
    Validate -- No --> Res400[400 Bad Request]
    Validate -- Yes --> LoadCustomer{Customer exists?}
    LoadCustomer -- No --> Res401b[401 Unauthorized]
    LoadCustomer -- Yes --> Load{Address belongs to customer?}
    Load -- No --> Res404[404 Address not found]
    Load -- Yes --> Soft[(Set deleted_at)]
    Soft --> WasDefault{Was default?}
    WasDefault -- Yes --> Promote[(Set newest remaining address as default)]
    WasDefault -- No --> Res200(["200 OK"])
    Promote --> Res200
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Address Controller
    participant Customers as Customer Service
    participant Addresses as Address Service
    participant Store as Address Repository

    Client->>API: DELETE /addresses/:addressId<br/>[Header: Authorization: Bearer]
    API->>API: requireCustomerAuth + validateRequest params

    alt header missing or invalid
        API-->>Client: 401 Unauthorized
    else addressId invalid
        API-->>Client: 400 Bad Request
    else valid
        API->>Customers: deleteAddress(customerId, addressId)
        Customers->>Customers: getCustomerById(customerId)

        alt customer not found
            Customers-->>API: 401 Unauthorized
            API-->>Client: 401 Unauthorized
        else customer exists
            Customers->>Addresses: remove(customerId, addressId)
            Addresses->>Store: getById(customerId, addressId)

            alt not found
                Store-->>API: 404 Address not found
                API-->>Client: 404 Address not found
            else found
                Addresses->>Store: transaction: softRemove
                alt address was default
                    Store->>Store: promote newest remaining address
                end
                Store-->>API: deleted address
                API-->>Client: 200 OK
            end
        end
    end
```

---

### Set default address

`PUT /addresses/:addressId/default` — one default per customer. Setting the current default again is **200** with no write.

#### Flowchart

```mermaid
flowchart TD
    Start(["PUT /addresses/:addressId/default"]) --> CheckAuth{Valid Bearer access token?}
    CheckAuth -- No --> Res401[401 Unauthorized]
    CheckAuth -- Yes --> Validate{Valid addressId?}
    Validate -- No --> Res400[400 Bad Request]
    Validate -- Yes --> LoadCustomer{Customer exists?}
    LoadCustomer -- No --> Res401b[401 Unauthorized]
    LoadCustomer -- Yes --> Load{Address belongs to customer?}
    Load -- No --> Res404[404 Address not found]
    Load -- Yes --> Already{Already default?}
    Already -- Yes --> Res200(["200 OK, unchanged"])
    Already -- No --> Tx[(Clear other defaults, set this one)]
    Tx --> Res200b(["200 OK"])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Address Controller
    participant Customers as Customer Service
    participant Addresses as Address Service
    participant Store as Address Repository

    Client->>API: PUT /addresses/:addressId/default<br/>[Header: Authorization: Bearer]
    API->>API: requireCustomerAuth + validateRequest params

    alt header missing or invalid
        API-->>Client: 401 Unauthorized
    else addressId invalid
        API-->>Client: 400 Bad Request
    else valid
        API->>Customers: setDefaultAddress(customerId, addressId)
        Customers->>Customers: getCustomerById(customerId)

        alt customer not found
            Customers-->>API: 401 Unauthorized
            API-->>Client: 401 Unauthorized
        else customer exists
            Customers->>Addresses: setDefault(customerId, addressId)
            Addresses->>Store: getById(customerId, addressId)

            alt not found
                Store-->>API: 404 Address not found
                API-->>Client: 404 Address not found
            else already default
                Addresses-->>API: address
                API-->>Client: 200 OK
            else not default
                Addresses->>Store: transaction: clear other defaults, set isDefault true
                Store-->>API: address
                API-->>Client: 200 OK
            end
        end
    end
```

---

## Restaurant

A restaurant admin reads and changes the restaurant they own with a restaurant-admin Bearer access token. Another admin's restaurant is **403**. An unknown restaurant is **404**. `status` (`open`, `busy`, `pause`, `closed`) is separate from `isActive`. View, update, enable, and disable do not change `status`; [set restaurant status](#set-restaurant-status) does.

| Use case | Endpoint | Flowchart | Sequence |
|---|---|---|---|
| [Create menu](#create-menu) | `POST /restaurants/:restaurantId/menu` | [flowchart](./restaurant/create-menu/create-menu-flowchart.md) | [sequence](./restaurant/create-menu/create-menu-sequence-diagram.md) |
| [List menus](#list-menus) | `GET /restaurants/:restaurantId/menus` | [flowchart](./restaurant/list-menus/list-menus-flowchart.md) | [sequence](./restaurant/list-menus/list-menus-sequence-diagram.md) |
| [Enable menu](#enable-menu) | `POST /restaurants/:restaurantId/menus/:menuId/enable` | [flowchart](./restaurant/enable-menu/enable-menu-flowchart.md) | [sequence](./restaurant/enable-menu/enable-menu-sequence-diagram.md) |
| [Disable menu](#disable-menu) | `POST /restaurants/:restaurantId/menus/:menuId/disable` | [flowchart](./restaurant/disable-menu/disable-menu-flowchart.md) | [sequence](./restaurant/disable-menu/disable-menu-sequence-diagram.md) |
| [View menu](#view-menu) | `GET /restaurants/:restaurantId/menus/:menuId` | [flowchart](./restaurant/view-menu/view-menu-flowchart.md) | [sequence](./restaurant/view-menu/view-menu-sequence-diagram.md) |
| [Create category](#create-category) | `POST /restaurants/:restaurantId/menus/:menuId/categories` | [flowchart](./restaurant/create-category/create-category-flowchart.md) | [sequence](./restaurant/create-category/create-category-sequence-diagram.md) |
| [List categories](#list-categories) | `GET /restaurants/:restaurantId/menus/:menuId/categories` | [flowchart](./restaurant/list-categories/list-categories-flowchart.md) | [sequence](./restaurant/list-categories/list-categories-sequence-diagram.md) |
| [Update category](#update-category) | `PATCH /restaurants/:restaurantId/menus/:menuId/categories/:categoryId` | [flowchart](./restaurant/update-category/update-category-flowchart.md) | [sequence](./restaurant/update-category/update-category-sequence-diagram.md) |
| [Delete category](#delete-category) | `DELETE /restaurants/:restaurantId/menus/:menuId/categories/:categoryId` | [flowchart](./restaurant/delete-category/delete-category-flowchart.md) | [sequence](./restaurant/delete-category/delete-category-sequence-diagram.md) |
| [Add item](#add-item) | `POST /restaurants/:restaurantId/menus/:menuId/items` | [flowchart](./restaurant/add-item/add-item-flowchart.md) | [sequence](./restaurant/add-item/add-item-sequence-diagram.md) |
| [Edit menu item](#edit-menu-item) | `PATCH /restaurants/:restaurantId/menus/:menuId/items/:itemId` | [flowchart](./restaurant/edit-item/edit-item-flowchart.md) | [sequence](./restaurant/edit-item/edit-item-sequence-diagram.md) |
| [Remove menu item](#remove-menu-item) | `DELETE /restaurants/:restaurantId/menus/:menuId/items/:itemId` | [flowchart](./restaurant/remove-item/remove-item-flowchart.md) | [sequence](./restaurant/remove-item/remove-item-sequence-diagram.md) |
| [Enable menu item](#enable-menu-item) | `POST /restaurants/:restaurantId/menus/:menuId/items/:itemId/enable` | [flowchart](./restaurant/enable-item/enable-item-flowchart.md) | [sequence](./restaurant/enable-item/enable-item-sequence-diagram.md) |
| [Disable menu item](#disable-menu-item) | `POST /restaurants/:restaurantId/menus/:menuId/items/:itemId/disable` | [flowchart](./restaurant/disable-item/disable-item-flowchart.md) | [sequence](./restaurant/disable-item/disable-item-sequence-diagram.md) |
| [View restaurant](#view-restaurant) | `GET /restaurants/:restaurantId` | [flowchart](./restaurant/view/view-restaurant-flowchart.md) | [sequence](./restaurant/view/view-restaurant-sequence-diagram.md) |
| [Update restaurant](#update-restaurant) | `PATCH /restaurants/:restaurantId` | [flowchart](./restaurant/update/update-restaurant-flowchart.md) | [sequence](./restaurant/update/update-restaurant-sequence-diagram.md) |
| [Enable restaurant](#enable-restaurant) | `POST /restaurants/:restaurantId/enable` | [flowchart](./restaurant/enable/enable-restaurant-flowchart.md) | [sequence](./restaurant/enable/enable-restaurant-sequence-diagram.md) |
| [Disable restaurant](#disable-restaurant) | `POST /restaurants/:restaurantId/disable` | [flowchart](./restaurant/disable/disable-restaurant-flowchart.md) | [sequence](./restaurant/disable/disable-restaurant-sequence-diagram.md) |
| [Set restaurant status](#set-restaurant-status) | `PATCH /restaurants/:restaurantId/status` | [flowchart](./restaurant/set-status/set-restaurant-status-flowchart.md) | [sequence](./restaurant/set-status/set-restaurant-status-sequence-diagram.md) |

---

### Create menu

`POST /restaurants/:restaurantId/menu` — add another menu for the restaurant owned by the authenticated admin. The new menu is inactive. A restaurant may already have menus; that is not an error. A missing or non-admin token is **401**. An invalid id is **400**.

#### Flowchart

```mermaid
flowchart TD
    Start(["POST /restaurants/:restaurantId/menu"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid restaurantId?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Load[(Load restaurant by id)]

    Load --> Found{Restaurant exists?}
    Found -- No --> Res404[Return 404 Restaurant not found]
    Found -- Yes --> Owner{Caller owns this restaurant?}
    Owner -- No --> Res403[Return 403 Forbidden]
    Owner -- Yes --> Save[(Insert another inactive menu)]
    Save --> Res201([Return 201 Created + Menu])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant Menus as Menu Service
    participant Store as Menu Repository

    Client->>API: POST /restaurants/:restaurantId/menu<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: createMenu(restaurantId, userId)
        Restaurants->>Restaurants: confirm the caller owns the restaurant

        alt restaurant is missing
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else caller does not own the restaurant
            Restaurants-->>API: 403 Forbidden
            API-->>Client: 403 Forbidden
        else caller owns the restaurant
            Restaurants->>Menus: createMenu(restaurantId)
            Menus->>Store: insert inactive menu
            Store-->>Menus: menu
            Menus-->>Restaurants: menu
            Restaurants-->>API: menu
            API-->>Client: 201 Created { menuId, restaurantId, isActive false }
        end
    end
```

---

### List menus

`GET /restaurants/:restaurantId/menus` — return every menu for the restaurant owned by the authenticated admin, oldest first. Each row includes `menuId`, `isActive`, and `createdAt`. An empty list is **200**. A missing or non-admin token is **401**. An invalid id is **400**.

#### Flowchart

```mermaid
flowchart TD
    Start(["GET /restaurants/:restaurantId/menus"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid restaurantId?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Load[(Load restaurant by id)]

    Load --> Found{Restaurant exists?}
    Found -- No --> Res404[Return 404 Restaurant not found]
    Found -- Yes --> Owner{Caller owns this restaurant?}
    Owner -- No --> Res403[Return 403 Forbidden]
    Owner -- Yes --> Menus[(Load menus for this restaurant)]
    Menus --> Res200([Return 200 OK + Menus])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant Menus as Menu Service
    participant Store as Menu Repository

    Client->>API: GET /restaurants/:restaurantId/menus<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: listMenus(restaurantId, userId)
        Restaurants->>Restaurants: confirm the caller owns the restaurant

        alt restaurant is missing
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else caller does not own the restaurant
            Restaurants-->>API: 403 Forbidden
            API-->>Client: 403 Forbidden
        else caller owns the restaurant
            Restaurants->>Menus: listMenus(restaurantId)
            Menus->>Store: find menus by restaurant id
            Store-->>Menus: menus
            Menus-->>Restaurants: menus
            Restaurants-->>API: menus
            API-->>Client: 200 OK { menus }
        end
    end
```

---

### Enable menu

`POST /restaurants/:restaurantId/menus/:menuId/enable` — make this menu the only active menu for the restaurant owned by the authenticated admin. Any other active menu for that restaurant is turned off in the same write. An already active menu returns **200** and is not written again. A missing or non-admin token is **401**. An invalid restaurant or menu id is **400**. A menu that belongs to another restaurant is **404**.

#### Flowchart

```mermaid
flowchart TD
    Start(["POST /restaurants/:restaurantId/menus/:menuId/enable"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid restaurant and menu ids?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Load[(Load restaurant by id)]

    Load --> Found{Restaurant exists?}
    Found -- No --> Res404[Return 404 Restaurant not found]
    Found -- Yes --> Owner{Caller owns this restaurant?}
    Owner -- No --> Res403[Return 403 Forbidden]
    Owner -- Yes --> Menu{Menu belongs to this restaurant?}
    Menu -- No --> Res404b[Return 404 Menu not found]
    Menu -- Yes --> Active{Already active?}
    Active -- Yes --> Res200([Return 200 OK + Menu])
    Active -- No --> Save[(Make this the only active menu)]
    Save --> Res200
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant Menus as Menu Service
    participant Store as Menu Repository

    Client->>API: POST /restaurants/:restaurantId/menus/:menuId/enable<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId or menuId is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: enableRestaurantMenu(restaurantId, menuId, userId)
        Restaurants->>Restaurants: confirm the caller owns the restaurant

        alt restaurant is missing
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else caller does not own the restaurant
            Restaurants-->>API: 403 Forbidden
            API-->>Client: 403 Forbidden
        else menu is missing or belongs to another restaurant
            Restaurants->>Menus: enableRestaurantMenu(restaurantId, menuId)
            Menus-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else menu is already active
            Menus-->>API: menu
            API-->>Client: 200 OK { menu, isActive true }
        else menu is inactive
            Menus->>Store: make this the only active menu
            Store-->>Menus: done
            Menus-->>API: menu
            API-->>Client: 200 OK { menu, isActive true }
        end
    end
```

---

### Disable menu

`POST /restaurants/:restaurantId/menus/:menuId/disable` — turn off this menu for the restaurant owned by the authenticated admin. Other menus stay as they are, so the restaurant can have no active menu. An already inactive menu returns **200** and is not written again. A missing or non-admin token is **401**. An invalid restaurant or menu id is **400**. A menu that belongs to another restaurant is **404**.

#### Flowchart

```mermaid
flowchart TD
    Start(["POST /restaurants/:restaurantId/menus/:menuId/disable"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid restaurant and menu ids?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Load[(Load restaurant by id)]

    Load --> Found{Restaurant exists?}
    Found -- No --> Res404[Return 404 Restaurant not found]
    Found -- Yes --> Owner{Caller owns this restaurant?}
    Owner -- No --> Res403[Return 403 Forbidden]
    Owner -- Yes --> Menu{Menu belongs to this restaurant?}
    Menu -- No --> Res404b[Return 404 Menu not found]
    Menu -- Yes --> Active{Already inactive?}
    Active -- Yes --> Res200([Return 200 OK + Menu])
    Active -- No --> Save[(Set this menu inactive)]
    Save --> Res200
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant Menus as Menu Service
    participant Store as Menu Repository

    Client->>API: POST /restaurants/:restaurantId/menus/:menuId/disable<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId or menuId is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: disableRestaurantMenu(restaurantId, menuId, userId)
        Restaurants->>Restaurants: confirm the caller owns the restaurant

        alt restaurant is missing
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else caller does not own the restaurant
            Restaurants-->>API: 403 Forbidden
            API-->>Client: 403 Forbidden
        else menu is missing or belongs to another restaurant
            Restaurants->>Menus: disableRestaurantMenu(restaurantId, menuId)
            Menus-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else menu is already inactive
            Menus-->>API: menu
            API-->>Client: 200 OK { menu, isActive false }
        else menu is active
            Menus->>Store: set this menu inactive
            Store-->>Menus: done
            Menus-->>API: menu
            API-->>Client: 200 OK { menu, isActive false }
        end
    end
```

---

### View menu

`GET /restaurants/:restaurantId/menus/:menuId` — return one menu for the restaurant owned by the authenticated admin, grouped by category. Unavailable items and inactive categories are included. Removed items are omitted. An item that belongs to two categories appears in both. Categories and items are oldest first. A missing or non-admin token is **401**. An invalid restaurant or menu id is **400**. A menu that belongs to another restaurant is **404**.

#### Flowchart

```mermaid
flowchart TD
    Start(["GET /restaurants/:restaurantId/menus/:menuId"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid restaurant and menu ids?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Load[(Load restaurant by id)]

    Load --> Found{Restaurant exists?}
    Found -- No --> Res404[Return 404 Restaurant not found]
    Found -- Yes --> Owner{Caller owns this restaurant?}
    Owner -- No --> Res403[Return 403 Forbidden]
    Owner -- Yes --> Menu{Menu belongs to this restaurant?}
    Menu -- No --> Res404b[Return 404 Menu not found]
    Menu -- Yes --> Map[Group items by category, including unavailable items]
    Map --> Res200([Return 200 OK + Menu])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant Menus as Menu Service
    participant Store as Menu Repository

    Client->>API: GET /restaurants/:restaurantId/menus/:menuId<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId or menuId is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: getOwnedRestaurantMenu(restaurantId, menuId, userId)
        Restaurants->>Restaurants: confirm the caller owns the restaurant

        alt restaurant is missing
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else caller does not own the restaurant
            Restaurants-->>API: 403 Forbidden
            API-->>Client: 403 Forbidden
        else menu is missing or belongs to another restaurant
            Restaurants->>Menus: getRestaurantMenuDetail(restaurantId, menuId)
            Menus-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else menu belongs to this restaurant
            Menus->>Store: load the menu with categories and items
            Store-->>Menus: menu
            Menus-->>API: menu
            API-->>Client: 200 OK { menu grouped by category }
        end
    end
```

---

### Create category

`POST /restaurants/:restaurantId/menus/:menuId/categories` — add an active category to a menu owned by the authenticated admin. The body is a title. The title is trimmed and unique on that menu. A title that already exists on that menu is **409**. A missing or non-admin token is **401**. An invalid id or a blank title is **400**. A missing restaurant, a menu on another restaurant, or a caller who does not own the restaurant is **404**.

#### Flowchart

```mermaid
flowchart TD
    Start(["POST /restaurants/:restaurantId/menus/:menuId/categories"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid ids and title?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Owned{Menu belongs to a restaurant this caller owns?}
    Owned -- No --> Res404[Return 404 Menu not found]
    Owned -- Yes --> Taken{Title already on this menu?}
    Taken -- Yes --> Res409[Return 409 Conflict]
    Taken -- No --> Save[(Create an active category)]
    Save --> Res201([Return 201 Created + Category])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant RestaurantStore as Restaurant Repository
    participant Categories as Category Service
    participant Store as Category Repository

    Client->>API: POST /restaurants/:restaurantId/menus/:menuId/categories<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId, menuId, or title is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: createMenuCategory(restaurantId, menuId, userId, title)
        Restaurants->>RestaurantStore: getRestaurantMenu(restaurantId, menuId, userId)

        alt menu is missing, or the caller does not own its restaurant
            Restaurants-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else title already exists on this menu
            Restaurants->>Categories: createCategory(menuId, title)
            Categories->>Store: find the title on this menu
            Store-->>Categories: existing category
            Categories-->>API: 409 Category title taken
            API-->>Client: 409 Conflict
        else title is new
            Categories->>Store: insert an active category
            Store-->>Categories: category
            Categories-->>API: category
            API-->>Client: 201 Created { category, isActive true }
        end
    end
```

---

### List categories

`GET /restaurants/:restaurantId/menus/:menuId/categories` — return every category on a menu owned by the authenticated admin, including inactive categories, oldest first. An empty list is **200**. A missing or non-admin token is **401**. An invalid id is **400**. A missing restaurant, a menu on another restaurant, or a caller who does not own the restaurant is **404**.

#### Flowchart

```mermaid
flowchart TD
    Start(["GET /restaurants/:restaurantId/menus/:menuId/categories"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid restaurant id and menu id?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Owned{Menu belongs to a restaurant this caller owns?}
    Owned -- No --> Res404[Return 404 Menu not found]
    Owned -- Yes --> Categories[(Load every category on this menu)]
    Categories --> Res200([Return 200 OK + Categories])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant RestaurantStore as Restaurant Repository
    participant Categories as Category Service
    participant Store as Category Repository

    Client->>API: GET /restaurants/:restaurantId/menus/:menuId/categories<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId or menuId is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: getMenuCategories(restaurantId, menuId, userId)
        Restaurants->>RestaurantStore: getRestaurantMenu(restaurantId, menuId, userId)

        alt menu is missing, or the caller does not own its restaurant
            Restaurants-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else menu belongs to this caller
            Restaurants->>Categories: getMenuCategories(menuId)
            Categories->>Store: load categories for this menu, oldest first
            Store-->>Categories: categories, including inactive
            Categories-->>API: categories
            API-->>Client: 200 OK { categories }
        end
    end
```

---

### Update category

`PATCH /restaurants/:restaurantId/menus/:menuId/categories/:categoryId` — change the title or active flag of a category on a menu owned by the authenticated admin. At least one field is required. A blank title or an empty body is **400**. A title another category on that menu already has is **409**. Keeping this category’s own title is allowed. A missing or non-admin token is **401**. An invalid id is **400**. A missing restaurant, a menu on another restaurant, a caller who does not own the restaurant, or a category that is not on this menu is **404**.

#### Flowchart

```mermaid
flowchart TD
    Start(["PATCH /restaurants/:restaurantId/menus/:menuId/categories/:categoryId"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid ids and at least one field?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Owned{Menu belongs to a restaurant this caller owns?}
    Owned -- No --> Res404[Return 404 Menu not found]
    Owned -- Yes --> OnMenu{Category is on this menu?}
    OnMenu -- No --> Res404b[Return 404 Category not found]
    OnMenu -- Yes --> Taken{Title already used by another category?}
    Taken -- Yes --> Res409[Return 409 Conflict]
    Taken -- No --> Save[(Update the sent fields)]
    Save --> Res200([Return 200 OK + Category])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant RestaurantStore as Restaurant Repository
    participant Categories as Category Service
    participant Store as Category Repository

    Client->>API: PATCH /restaurants/:restaurantId/menus/:menuId/categories/:categoryId<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else an id is invalid, the title is blank, or the body is empty
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: updateMenuCategory(restaurantId, menuId, categoryId, userId, changes)
        Restaurants->>RestaurantStore: getRestaurantMenu(restaurantId, menuId, userId)

        alt menu is missing, or the caller does not own its restaurant
            Restaurants-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else category is not on this menu
            Restaurants->>Categories: updateCategory(menuId, categoryId, changes)
            Categories->>Store: find the category on this menu
            Categories-->>API: 404 Category not found
            API-->>Client: 404 Category not found
        else title is already used by another category
            Categories->>Store: find the title on this menu
            Categories-->>API: 409 Category title taken
            API-->>Client: 409 Conflict
        else changes are allowed
            Categories->>Store: save the sent fields
            Store-->>Categories: category
            Categories-->>API: category
            API-->>Client: 200 OK { category }
        end
    end
```

---

### Delete category

`DELETE /restaurants/:restaurantId/menus/:menuId/categories/:categoryId` — delete a category on a menu owned by the authenticated admin. The category is deleted only when it has no items linked to it. A category that still has items is **409** and is not deleted. A missing or non-admin token is **401**. An invalid id is **400**. A missing restaurant, a menu on another restaurant, a caller who does not own the restaurant, or a category that is not on this menu is **404**.

#### Flowchart

```mermaid
flowchart TD
    Start(["DELETE /restaurants/:restaurantId/menus/:menuId/categories/:categoryId"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid ids?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Owned{Menu belongs to a restaurant this caller owns?}
    Owned -- No --> Res404[Return 404 Menu not found]
    Owned -- Yes --> OnMenu{Category is on this menu?}
    OnMenu -- No --> Res404b[Return 404 Category not found]
    OnMenu -- Yes --> Items{Category has any linked items?}
    Items -- Yes --> Res409[Return 409 Conflict]
    Items -- No --> Remove[(Delete the category)]
    Remove --> Res200([Return 200 OK + Category])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant RestaurantStore as Restaurant Repository
    participant Categories as Category Service
    participant Store as Category Repository

    Client->>API: DELETE /restaurants/:restaurantId/menus/:menuId/categories/:categoryId<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else an id is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: deleteMenuCategory(restaurantId, menuId, categoryId, userId)
        Restaurants->>RestaurantStore: getRestaurantMenu(restaurantId, menuId, userId)

        alt menu is missing, or the caller does not own its restaurant
            Restaurants-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else category is not on this menu
            Restaurants->>Categories: deleteCategory(menuId, categoryId)
            Categories->>Store: find the category on this menu
            Categories-->>API: 404 Category not found
            API-->>Client: 404 Category not found
        else category still has items
            Categories->>Store: checkCategoryHasItems(categoryId)
            Categories-->>API: 409 Category still has items
            API-->>Client: 409 Conflict
        else category has no items
            Categories->>Store: deleteCategoryIfEmpty(categoryId)
            Store-->>Categories: category
            Categories-->>API: category
            API-->>Client: 200 OK { category }
        end
    end
```

---

### Add item

`POST /restaurants/:restaurantId/menus/:menuId/items` — add an available item to a menu owned by the authenticated admin and link it to existing categories on that menu. The body requires `name`, `price` (a decimal string with up to 2 decimal places), `imagePath` (a URL), and at least one `categoryIds` number. `description` and `notes` are optional. An `isAvailable` field is ignored, and the item is always created available. A missing or non-admin token is **401**. An invalid item or an empty category list is **400**. A missing restaurant, a menu on another restaurant, a caller who does not own the restaurant, or a category that is not on this menu is **404**. The item is not created when a category is missing.

#### Flowchart

```mermaid
flowchart TD
    Start(["POST /restaurants/:restaurantId/menus/:menuId/items"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid item and at least one category id?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Owned{Menu belongs to a restaurant this caller owns?}
    Owned -- No --> Res404[Return 404 Menu not found]
    Owned -- Yes --> Categories{Every category id is on this menu?}
    Categories -- No --> Res404b[Return 404 Category not found]
    Categories -- Yes --> Save[(Create an available item and link the categories)]
    Save --> Res201([Return 201 Created + Item])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant RestaurantStore as Restaurant Repository
    participant MenuItems as Menu Item Service
    participant Categories as Category Service
    participant Store as Menu Item Repository

    Client->>API: POST /restaurants/:restaurantId/menus/:menuId/items<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else the item or a category id is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: addMenuItem(restaurantId, menuId, userId, item)
        Restaurants->>RestaurantStore: getRestaurantMenu(restaurantId, menuId, userId)

        alt menu is missing, or the caller does not own its restaurant
            Restaurants-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else a category is not on this menu
            Restaurants->>MenuItems: addMenuItem(restaurantId, menuId, item)
            MenuItems->>Categories: getCategoriesOnMenu(menuId, categoryIds)
            Categories-->>API: 404 Category not found
            API-->>Client: 404 Category not found
        else every category is on this menu
            MenuItems->>Store: insert the available menu item and link the categories
            Store-->>MenuItems: menu item
            MenuItems-->>API: menu item
            API-->>Client: 201 Created { item }
        end
    end
```

---

### Edit menu item

`PATCH /restaurants/:restaurantId/menus/:menuId/items/:itemId` — update the fields an admin sends for a menu item on a menu they own. The menu item belongs to that menu. Omitted fields stay as they are. An empty body is **400**. Sending `categoryIds` replaces the categories of that menu item on this menu; an empty list is **400**, and a category that is not on this menu is **404** with nothing saved. An `isAvailable` field is ignored. A missing or non-admin token is **401**. A missing restaurant, a menu on another restaurant, a caller who does not own the restaurant, or a menu item that is not on this menu is **404**.

#### Flowchart

```mermaid
flowchart TD
    Start(["PATCH /restaurants/:restaurantId/menus/:menuId/items/:itemId"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{At least one valid item field?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Owned{Menu belongs to a restaurant this caller owns?}
    Owned -- No --> Res404[Return 404 Menu not found]
    Owned -- Yes --> Item{Item is on this menu?}
    Item -- No --> Res404b[Return 404 Item not found]
    Item -- Yes --> Categories{Category ids, if sent, are all on this menu?}
    Categories -- No --> Res404c[Return 404 Category not found]
    Categories -- Yes --> Save[(Save the sent fields and replace categories on this menu)]
    Save --> Res200([Return 200 OK + Item])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant RestaurantStore as Restaurant Repository
    participant MenuItems as Menu Item Service
    participant Categories as Category Service
    participant Store as Menu Item Repository

    Client->>API: PATCH /restaurants/:restaurantId/menus/:menuId/items/:itemId<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else the body is empty or a field is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: editMenuItem(restaurantId, menuId, itemId, userId, changes)
        Restaurants->>RestaurantStore: getRestaurantMenu(restaurantId, menuId, userId)

        alt menu is missing, or the caller does not own its restaurant
            Restaurants-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else the item is not on this menu
            Restaurants->>MenuItems: editMenuItem(restaurantId, menuId, itemId, changes)
            MenuItems->>Store: getMenuItem(restaurantId, menuId, itemId)
            Store-->>API: 404 Item not found
            API-->>Client: 404 Item not found
        else a sent category is not on this menu
            MenuItems->>Categories: getCategoriesOnMenu(menuId, categoryIds)
            Categories-->>API: 404 Category not found
            API-->>Client: 404 Category not found
        else the sent fields are valid
            MenuItems->>Store: update the item and replace its categories on this menu
            Store-->>MenuItems: menu item
            MenuItems-->>API: menu item
            API-->>Client: 200 OK { item }
        end
    end
```

---

### Remove menu item

`DELETE /restaurants/:restaurantId/menus/:menuId/items/:itemId` — soft-delete a menu item on a menu owned by the authenticated admin. Past orders can still reference the item, and its category links stay. A missing or non-admin token is **401**. An invalid id is **400**. A missing restaurant, a menu on another restaurant, or a caller who does not own the restaurant is **404** `Menu not found`. An item that is not on this menu, including one that is already removed, is **404** `Item not found` and nothing is written.

```mermaid
flowchart TD
    Start(["DELETE /restaurants/:restaurantId/menus/:menuId/items/:itemId"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid ids?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Owned{Menu belongs to a restaurant this caller owns?}
    Owned -- No --> Res404[Return 404 Menu not found]
    Owned -- Yes --> Item{Item is on this menu?}
    Item -- No --> Res404b[Return 404 Item not found]
    Item -- Yes --> Save[(Soft-delete the item)]
    Save --> Res200([Return 200 Item removed])
```

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Menu Item Controller
    participant Auth as requireRestaurantAdminAuth
    participant RestaurantItems as Restaurant Menu Item Service
    participant Restaurants as Restaurant Service
    participant MenuItems as Menu Item Service
    participant Store as Menu Item Repository

    Client->>API: DELETE /restaurants/:restaurantId/menus/:menuId/items/:itemId<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else an id is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>RestaurantItems: removeOwnedMenuItem(restaurantId, menuId, itemId, userId)
        RestaurantItems->>Restaurants: getRestaurantMenu(restaurantId, menuId, userId)

        alt menu is missing, or the caller does not own its restaurant
            Restaurants-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else the item is not on this menu
            RestaurantItems->>MenuItems: removeMenuItem(restaurantId, menuId, itemId)
            MenuItems->>Store: getMenuItem(restaurantId, menuId, itemId)
            Store-->>API: 404 Item not found
            API-->>Client: 404 Item not found
        else the item is on this menu
            RestaurantItems->>MenuItems: removeMenuItem(restaurantId, menuId, itemId)
            MenuItems->>Store: softDeleteMenuItem(itemId)
            API-->>Client: 200 Item removed
        end
    end
```

---

### Enable menu item

`POST /restaurants/:restaurantId/menus/:menuId/items/:itemId/enable` — make a menu item available on a menu owned by the authenticated admin. An item that is already available returns **200** and nothing is written. A missing or non-admin token is **401**. An invalid id is **400**. A missing restaurant, a menu on another restaurant, or a caller who does not own the restaurant is **404** `Menu not found`. An item that is not on this menu, including one that is removed, is **404** `Item not found` and nothing is written.

```mermaid
flowchart TD
    Start(["POST /restaurants/:restaurantId/menus/:menuId/items/:itemId/enable"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid ids?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Owned{Menu belongs to a restaurant this caller owns?}
    Owned -- No --> Res404[Return 404 Menu not found]
    Owned -- Yes --> Item{Item is on this menu?}
    Item -- No --> Res404b[Return 404 Item not found]
    Item -- Yes --> Available{Already available?}
    Available -- Yes --> Res200([Return 200 OK + Item])
    Available -- No --> Save[(Set isAvailable true)]
    Save --> Res200
```

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Menu Item Controller
    participant Auth as requireRestaurantAdminAuth
    participant RestaurantItems as Restaurant Menu Item Service
    participant Restaurants as Restaurant Service
    participant MenuItems as Menu Item Service
    participant Store as Menu Item Repository

    Client->>API: POST /restaurants/:restaurantId/menus/:menuId/items/:itemId/enable<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else an id is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>RestaurantItems: enableOwnedMenuItem(restaurantId, menuId, itemId, userId)
        RestaurantItems->>Restaurants: getRestaurantMenu(restaurantId, menuId, userId)

        alt menu is missing, or the caller does not own its restaurant
            Restaurants-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else the item is not on this menu
            RestaurantItems->>MenuItems: enableMenuItem(restaurantId, menuId, itemId)
            MenuItems->>Store: getMenuItemWithCategories(restaurantId, menuId, itemId)
            Store-->>API: 404 Item not found
            API-->>Client: 404 Item not found
        else the item is already available
            MenuItems-->>API: menu item
            API-->>Client: 200 OK + Item
        else the item is unavailable
            RestaurantItems->>MenuItems: enableMenuItem(restaurantId, menuId, itemId)
            MenuItems->>Store: enableMenuItem(itemId)
            Store-->>MenuItems: menu item
            MenuItems-->>API: menu item
            API-->>Client: 200 OK + Item
        end
    end
```

---

### Disable menu item

`POST /restaurants/:restaurantId/menus/:menuId/items/:itemId/disable` — make a menu item unavailable on a menu owned by the authenticated admin. An item that is already unavailable returns **200** and nothing is written. A missing or non-admin token is **401**. An invalid id is **400**. A missing restaurant, a menu on another restaurant, or a caller who does not own the restaurant is **404** `Menu not found`. An item that is not on this menu, including one that is removed, is **404** `Item not found` and nothing is written.

```mermaid
flowchart TD
    Start(["POST /restaurants/:restaurantId/menus/:menuId/items/:itemId/disable"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid ids?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Owned{Menu belongs to a restaurant this caller owns?}
    Owned -- No --> Res404[Return 404 Menu not found]
    Owned -- Yes --> Item{Item is on this menu?}
    Item -- No --> Res404b[Return 404 Item not found]
    Item -- Yes --> Available{Already unavailable?}
    Available -- Yes --> Res200([Return 200 OK + Item])
    Available -- No --> Save[(Set isAvailable false)]
    Save --> Res200
```

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Menu Item Controller
    participant Auth as requireRestaurantAdminAuth
    participant RestaurantItems as Restaurant Menu Item Service
    participant Restaurants as Restaurant Service
    participant MenuItems as Menu Item Service
    participant Store as Menu Item Repository

    Client->>API: POST /restaurants/:restaurantId/menus/:menuId/items/:itemId/disable<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else an id is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>RestaurantItems: disableOwnedMenuItem(restaurantId, menuId, itemId, userId)
        RestaurantItems->>Restaurants: getRestaurantMenu(restaurantId, menuId, userId)

        alt menu is missing, or the caller does not own its restaurant
            Restaurants-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else the item is not on this menu
            RestaurantItems->>MenuItems: disableMenuItem(restaurantId, menuId, itemId)
            MenuItems->>Store: getMenuItemWithCategories(restaurantId, menuId, itemId)
            Store-->>API: 404 Item not found
            API-->>Client: 404 Item not found
        else the item is already unavailable
            MenuItems-->>API: menu item
            API-->>Client: 200 OK + Item
        else the item is available
            RestaurantItems->>MenuItems: disableMenuItem(restaurantId, menuId, itemId)
            MenuItems->>Store: disableMenuItem(itemId)
            Store-->>MenuItems: menu item
            MenuItems-->>API: menu item
            API-->>Client: 200 OK + Item
        end
    end
```

---

### View restaurant

`GET /restaurants/:restaurantId` — return the restaurant owned by the authenticated admin, including latitude and longitude. A missing or non-admin token is **401**. An invalid id is **400**.

#### Flowchart

```mermaid
flowchart TD
    Start(["GET /restaurants/:restaurantId"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid restaurantId?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Load[(Load restaurant by id)]

    Load --> Found{Restaurant exists?}
    Found -- No --> Res404[Return 404 Restaurant not found]
    Found -- Yes --> Owner{Caller owns this restaurant?}
    Owner -- No --> Res403[Return 403 Forbidden]
    Owner -- Yes --> Map[Map profile including latitude and longitude]
    Map --> Res200([Return 200 OK + Restaurant])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant Store as Restaurant Repository

    Client->>API: GET /restaurants/:restaurantId<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: getUserOwnedRestaurant(restaurantId, userId)
        Restaurants->>Store: findById(restaurantId)
        Store-->>Restaurants: restaurant or null

        alt restaurant is null
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else caller does not own the restaurant
            Restaurants-->>API: 403 Forbidden
            API-->>Client: 403 Forbidden
        else caller owns the restaurant
            Restaurants-->>API: profile
            API-->>Client: 200 OK { restaurant, latitude, longitude, status, isActive }
        end
    end
```

---

### Update restaurant

`PATCH /restaurants/:restaurantId` — change only the fields sent by the owning restaurant admin. Allowed fields are `name`, `logoUrl`, `bannerUrl`, and location. Email and phone are not accepted, because changing them requires verification. Latitude and longitude must be sent together. An empty body is **400**. `status` and `isActive` are ignored and stay as they are. A missing or non-admin token is **401**. An invalid id is **400**.

#### Flowchart

```mermaid
flowchart TD
    Start(["PATCH /restaurants/:restaurantId"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid id and at least one allowed field?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Pair{Latitude and longitude sent together?}
    Pair -- No --> Res400
    Pair -- Yes --> Load[(Load restaurant by id)]

    Load --> Found{Restaurant exists?}
    Found -- No --> Res404[Return 404 Restaurant not found]
    Found -- Yes --> Owner{Caller owns this restaurant?}
    Owner -- No --> Res403[Return 403 Forbidden]
    Owner -- Yes --> Save[(Update only the sent fields)]
    Save --> Map[Map response including latitude and longitude]
    Map --> Res200([Return 200 OK + Restaurant])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant Store as Restaurant Repository

    Client->>API: PATCH /restaurants/:restaurantId { name?, logoUrl?, bannerUrl?, latitude?, longitude? }<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId is invalid, the body is empty, or latitude and longitude are not sent together
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: updateRestaurant(restaurantId, userId, sent fields)
        Restaurants->>Store: findById(restaurantId)
        Store-->>Restaurants: restaurant or null

        alt restaurant is null
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else caller does not own the restaurant
            Restaurants-->>API: 403 Forbidden
            API-->>Client: 403 Forbidden
        else caller owns the restaurant
            Restaurants->>Store: update only the sent fields
            Store-->>Restaurants: updated restaurant
            Restaurants-->>API: restaurant
            API-->>Client: 200 OK { restaurant, latitude, longitude, status, isActive }
        end
    end
```

---

### Enable restaurant

`POST /restaurants/:restaurantId/enable` — set `isActive` to true for the restaurant owned by the authenticated admin. `status` stays as it is. An already active restaurant returns **200** and is not written again. A disabled restaurant's admin can still call this, because the token is checked against the user, not `isActive`. A missing or non-admin token is **401**. An invalid id is **400**.

#### Flowchart

```mermaid
flowchart TD
    Start(["POST /restaurants/:restaurantId/enable"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid restaurantId?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Load[(Load restaurant by id)]

    Load --> Found{Restaurant exists?}
    Found -- No --> Res404[Return 404 Restaurant not found]
    Found -- Yes --> Owner{Caller owns this restaurant?}
    Owner -- No --> Res403[Return 403 Forbidden]
    Owner -- Yes --> Active{Already active?}
    Active -- Yes --> Map[Map response including latitude and longitude]
    Active -- No --> Save[(Set isActive true and leave status unchanged)]
    Save --> Map
    Map --> Res200([Return 200 OK + Restaurant])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant Store as Restaurant Repository

    Client->>API: POST /restaurants/:restaurantId/enable<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: enableRestaurant(restaurantId, userId)
        Restaurants->>Store: findById(restaurantId)
        Store-->>Restaurants: restaurant or null

        alt restaurant is null
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else caller does not own the restaurant
            Restaurants-->>API: 403 Forbidden
            API-->>Client: 403 Forbidden
        else restaurant is already active
            Restaurants-->>API: restaurant
            API-->>Client: 200 OK { restaurant, latitude, longitude, status, isActive }
        else restaurant is inactive
            Restaurants->>Store: set isActive true
            Store-->>Restaurants: restaurant
            Restaurants-->>API: restaurant
            API-->>Client: 200 OK { restaurant, latitude, longitude, status, isActive }
        end
    end
```

---

### Disable restaurant

`POST /restaurants/:restaurantId/disable` — set `isActive` to false for the restaurant owned by the authenticated admin. `status` stays as it is. Orders that are still in progress do not block this. An already inactive restaurant returns **200** and is not written again. A missing or non-admin token is **401**. An invalid id is **400**.

#### Flowchart

```mermaid
flowchart TD
    Start(["POST /restaurants/:restaurantId/disable"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid restaurantId?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Load[(Load restaurant by id)]

    Load --> Found{Restaurant exists?}
    Found -- No --> Res404[Return 404 Restaurant not found]
    Found -- Yes --> Owner{Caller owns this restaurant?}
    Owner -- No --> Res403[Return 403 Forbidden]
    Owner -- Yes --> Active{Already inactive?}
    Active -- Yes --> Map[Map response including latitude and longitude]
    Active -- No --> Save[(Set isActive false and leave status unchanged)]
    Save --> Map
    Map --> Res200([Return 200 OK + Restaurant])
```

#### Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Restaurant Client
    participant API as Restaurant Controller
    participant Auth as requireRestaurantAdminAuth
    participant Restaurants as Restaurant Service
    participant Store as Restaurant Repository

    Client->>API: POST /restaurants/:restaurantId/disable<br/>[Header: Authorization: Bearer]
    API->>Auth: verify restaurant admin access token

    alt access token missing, invalid, or not a restaurant admin
        Auth-->>API: 401 Unauthorized
        API-->>Client: 401 Unauthorized
    else restaurantId is invalid
        API-->>Client: 400 Bad Request
    else valid restaurant admin
        API->>Restaurants: disableRestaurant(restaurantId, userId)
        Restaurants->>Store: findById(restaurantId)
        Store-->>Restaurants: restaurant or null

        alt restaurant is null
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else caller does not own the restaurant
            Restaurants-->>API: 403 Forbidden
            API-->>Client: 403 Forbidden
        else restaurant is already inactive
            Restaurants-->>API: restaurant
            API-->>Client: 200 OK { restaurant, latitude, longitude, status, isActive }
        else restaurant is active
            Restaurants->>Store: set isActive false
            Store-->>Restaurants: restaurant
            Restaurants-->>API: restaurant
            API-->>Client: 200 OK { restaurant, latitude, longitude, status, isActive }
        end
    end
```

---

### Set restaurant status

`PATCH /restaurants/:restaurantId/status` — set `status` to `open`, `busy`, `pause`, or `closed` for the restaurant owned by the authenticated admin. A new restaurant starts `closed`, so this is how its owner opens it. Customers can place orders only while `status` is `open`. `isActive` stays as it is. Sending the current status returns **200** and is not written again. A missing or non-admin token is **401**. An invalid id or status is **400**.

#### Flowchart

```mermaid
flowchart TD
    Start(["PATCH /restaurants/:restaurantId/status"]) --> Auth{Valid restaurant admin Bearer token?}
    Auth -- No --> Res401[Return 401 Unauthorized]
    Auth -- Yes --> Validate{Valid restaurantId and status?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Load[(Load restaurant by id)]

    Load --> Found{Restaurant exists?}
    Found -- No --> Res404[Return 404 Restaurant not found]
    Found -- Yes --> Owner{Caller owns this restaurant?}
    Owner -- No --> Res403[Return 403 Forbidden]
    Owner -- Yes --> Same{Already in this status?}
    Same -- Yes --> Map[Map response including latitude and longitude]
    Same -- No --> Save[(Set status and leave isActive unchanged)]
    Save --> Map
    Map --> Res200([Return 200 OK + Restaurant])
```

#### Sequence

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

---

## Browse

A customer reads an active restaurant's enabled menu without a token. A missing or inactive restaurant is **404** `Restaurant not found`. An active restaurant with no enabled menu is **404** `Menu not found`.

| Use case | Endpoint | Flowchart | Sequence |
|---|---|---|---|
| [View enabled menu](#view-enabled-menu) | `GET /restaurants/:restaurantId/menu` | [flowchart](./customer/view-menu/view-menu-flowchart.md) | [sequence](./customer/view-menu/view-menu-sequence-diagram.md) |
| [Search restaurants](#search-restaurants) | `GET /restaurants/search?name=` | [flowchart](./customer/search-restaurants/search-restaurants-flowchart.md) | [sequence](./customer/search-restaurants/search-restaurants-sequence-diagram.md) |
| [Search menu items](#search-menu-items) | `GET /restaurants/:restaurantId/menu/items/search?name=` | [flowchart](./customer/search-items/search-items-flowchart.md) | [sequence](./customer/search-items/search-items-sequence-diagram.md) |
| [Top-rated restaurants](#top-rated-restaurants) | `GET /restaurants/top-rated` | [flowchart](./customer/top-rated-restaurants/top-rated-restaurants-flowchart.md) | [sequence](./customer/top-rated-restaurants/top-rated-restaurants-sequence-diagram.md) |
| [Recommended restaurants](#recommended-restaurants) | `GET /restaurants/recommended?limit=` | [flowchart](./customer/recommended-restaurants/recommended-restaurants-flowchart.md) | [sequence](./customer/recommended-restaurants/recommended-restaurants-sequence-diagram.md) |

---

### View enabled menu

`GET /restaurants/:restaurantId/menu` — return the one enabled menu for an active restaurant, grouped by category. No token is required. Unavailable items, removed items, and inactive categories are omitted. An active category with no available items is included with an empty item list. An item in more than one category appears in each of those categories. Categories and items are oldest first. An invalid id is **400**. A missing or inactive restaurant is **404** `Restaurant not found` and the menu is not loaded. An active restaurant with no enabled menu is **404** `Menu not found`.

```mermaid
flowchart TD
    Start(["GET /restaurants/:restaurantId/menu"]) --> Validate{Valid restaurant id?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Active{Restaurant exists and is active?}
    Active -- No --> Res404[Return 404 Restaurant not found]
    Active -- Yes --> Menu{Enabled menu exists?}
    Menu -- No --> Res404b[Return 404 Menu not found]
    Menu -- Yes --> Map[Group available items by active category]
    Map --> Res200([Return 200 OK + Menu])
```

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Customer Controller
    participant Browse as Customer Restaurant Service
    participant Restaurants as Restaurant Service
    participant Menus as Menu Service
    participant Store as Menu Repository

    Client->>API: GET /restaurants/:restaurantId/menu

    alt restaurantId is invalid
        API-->>Client: 400 Bad Request
    else restaurant id is valid
        API->>Browse: getEnabledMenu(restaurantId)
        Browse->>Restaurants: getActiveRestaurantById(restaurantId)

        alt restaurant is missing or inactive
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else restaurant is active and has no enabled menu
            Browse->>Menus: getEnabledMenu(restaurantId)
            Menus->>Store: getEnabledMenuWithAvailableItems(restaurantId)
            Store-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else restaurant is active and a menu is enabled
            Browse->>Menus: getEnabledMenu(restaurantId)
            Menus->>Store: getEnabledMenuWithAvailableItems(restaurantId)
            Store-->>Menus: menu with active categories and available items
            Menus-->>API: menu
            API-->>Client: 200 OK { menu grouped by category }
        end
    end
```

---

### Search restaurants

`GET /restaurants/search?name=` — return active restaurants whose name contains the text, case-insensitive, and that have an enabled menu. No token is required. Results are ordered by name, then restaurant id. `page` defaults to **1**. `limit` defaults to **15** and cannot be higher than **50**. The body is `restaurants`, `page`, `limit`, and `total`. An empty page is **200**. A missing or blank name is **400**. An invalid page or limit is **400**.

```mermaid
flowchart TD
    Start(["GET /restaurants/search?name&page&limit"]) --> Validate{Valid name, page, and limit?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Search[(Active restaurants with an enabled menu whose name contains the text)]
    Search --> Res200([Return 200 OK + page])
```

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Customer Controller
    participant Browse as Customer Restaurant Service
    participant Restaurants as Restaurant Service
    participant Store as Restaurant Repository

    Client->>API: GET /restaurants/search?name&page&limit

    alt name is missing or blank, or page or limit is invalid
        API-->>Client: 400 Bad Request
    else query is valid
        API->>Browse: searchRestaurants(name, page, limit)
        Browse->>Restaurants: findActiveRestaurantsWithEnabledMenu(name, skip, take)
        Restaurants->>Store: findActiveRestaurantsWithEnabledMenu(name, skip, take)
        Store-->>Restaurants: restaurants and total
        Restaurants-->>Browse: restaurants and total
        Browse-->>API: page
        API-->>Client: 200 OK { restaurants, page, limit, total }
    end
```

---

### Search menu items

`GET /restaurants/:restaurantId/menu/items/search?name=` — return available items on the enabled menu whose name contains the text, case-insensitive. No token is required. Removed items are omitted. Results are ordered by name, then item id. `page` defaults to **1**. `limit` defaults to **15** and cannot be higher than **50**. The body is `items`, `page`, `limit`, and `total`. An empty page is **200**. A missing or blank name is **400**. An invalid restaurant id is **400**. A missing or inactive restaurant is **404** `Restaurant not found` and items are not searched. An active restaurant with no enabled menu is **404** `Menu not found`.

```mermaid
flowchart TD
    Start(["GET /restaurants/:restaurantId/menu/items/search?name&page&limit"]) --> Validate{Valid restaurant id, name, page, and limit?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Active{Restaurant exists and is active?}
    Active -- No --> Res404[Return 404 Restaurant not found]
    Active -- Yes --> Menu{Enabled menu exists?}
    Menu -- No --> Res404b[Return 404 Menu not found]
    Menu -- Yes --> Search[(Available items in an active category whose name contains the text)]
    Search --> Res200([Return 200 OK + page])
```

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Customer Controller
    participant Browse as Customer Restaurant Service
    participant Restaurants as Restaurant Service
    participant RestaurantStore as Restaurant Repository
    participant MenuItems as Menu Item Service
    participant ItemStore as Menu Item Repository

    Client->>API: GET /restaurants/:restaurantId/menu/items/search?name&page&limit

    alt restaurantId, name, page, or limit is invalid
        API-->>Client: 400 Bad Request
    else query is valid
        API->>Browse: searchMenuItems(restaurantId, name, page, limit)
        Browse->>Restaurants: getEnabledMenuOfActiveRestaurant(restaurantId)
        Restaurants->>RestaurantStore: findActiveRestaurantWithEnabledMenu(restaurantId)

        alt restaurant is missing or inactive
            Restaurants-->>API: 404 Restaurant not found
            API-->>Client: 404 Restaurant not found
        else restaurant is active and has no enabled menu
            Restaurants-->>API: 404 Menu not found
            API-->>Client: 404 Menu not found
        else restaurant is active and a menu is enabled
            Restaurants-->>Browse: enabled menu
            Browse->>MenuItems: searchAvailableItems(restaurantId, menuId, name, skip, take)
            MenuItems->>ItemStore: searchAvailableItems(restaurantId, menuId, name, skip, take)
            Note over ItemStore: Only available items with at least one active category
            ItemStore-->>MenuItems: items and total
            MenuItems-->>API: page
            API-->>Client: 200 OK { items, page, limit, total }
        end
    end
```

---

### Top-rated restaurants

`GET /restaurants/top-rated` — return active restaurants that have an enabled menu, highest average rating first. Restaurants with no rating come last. No token is required. `status` is included and does not filter the list. `page` defaults to **1**. `limit` defaults to **15** and cannot be higher than **50**. The body is `restaurants`, `page`, `limit`, and `total`. An empty page is **200**. An invalid page or limit is **400**.

```mermaid
flowchart TD
    Start(["GET /restaurants/top-rated?page&limit"]) --> Validate{Valid page and limit?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Rank[(Active restaurants with an enabled menu, highest rating first)]
    Rank --> Res200([Return 200 OK + page])
```

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Customer Controller
    participant Browse as Customer Restaurant Service
    participant Restaurants as Restaurant Service
    participant Store as Restaurant Repository

    Client->>API: GET /restaurants/top-rated?page&limit

    alt page or limit is invalid
        API-->>Client: 400 Bad Request
    else query is valid
        API->>Browse: getTopRatedRestaurants(page, limit)
        Browse->>Restaurants: getTopRatedRestaurants(skip, take)
        Restaurants->>Store: getTopRatedRestaurants(skip, take)
        Store-->>Restaurants: restaurants and total
        Restaurants-->>Browse: restaurants and total
        Browse-->>API: page
        API-->>Client: 200 OK { restaurants, page, limit, total }
    end
```

---

### Recommended restaurants

`GET /restaurants/recommended?limit=` — return the first slice of the top-rated ranking. Active restaurants that have an enabled menu come first, highest average rating first. Restaurants with no rating come last. No token is required. `status` is included and does not filter the list. `limit` defaults to **10** and cannot be higher than **20**. The body is `restaurants` and `limit`. An empty list is **200**. An invalid limit is **400**.

```mermaid
flowchart TD
    Start(["GET /restaurants/recommended?limit"]) --> Validate{Valid limit?}
    Validate -- No --> Res400[Return 400 Bad Request]
    Validate -- Yes --> Rank[(First slice of active restaurants with an enabled menu, highest rating first)]
    Rank --> Res200([Return 200 OK + restaurants])
```

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer Client
    participant API as Customer Controller
    participant Browse as Customer Restaurant Service
    participant Restaurants as Restaurant Service
    participant Store as Restaurant Repository

    Client->>API: GET /restaurants/recommended?limit

    alt limit is invalid
        API-->>Client: 400 Bad Request
    else query is valid
        API->>Browse: getRecommendedRestaurants(limit)
        Browse->>Restaurants: getTopRatedRestaurants(skip 0, take limit)
        Restaurants->>Store: getTopRatedRestaurants(skip 0, take limit)
        Store-->>Restaurants: restaurants
        Restaurants-->>Browse: restaurants
        Browse-->>API: restaurants
        API-->>Client: 200 OK { restaurants, limit }
    end
```

