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

