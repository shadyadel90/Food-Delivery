import { env } from '../../config';
import { RestaurantStatus, RoleName, UserTypeName } from '../../enums';
import { Address } from '../../models/address.entity';
import { Cart } from '../../models/cart/cart.entity';
import { CartItem } from '../../models/cart/cart-item.entity';
import { Category } from '../../models/category.entity';
import { Customer } from '../../models/customer.entity';
import { MenuItem } from '../../models/menu-item.entity';
import { Menu } from '../../models/menu.entity';
import { PaymentMethod } from '../../models/payment-method.entity';
import { Restaurant } from '../../models/restaurant.entity';
import { Role } from '../../models/role.entity';
import { User } from '../../models/user.entity';
import { UserType } from '../../models/user-type.entity';
import { AppDataSource } from '../data-source';
import { hashPassword, isHashedPassword, logger } from '../../shared';

const PLACEHOLDER_IMAGE = 'https://picsum.photos/seed';
const SEED_PASSWORD_MIN_LENGTH = 8;

type SeedItem = {
  name: string;
  description: string;
  price: string;
  notes?: string;
  categoryTitles: string[];
};

type SeedRestaurant = {
  owner: {
    name: string;
    email: string;
    phone: string;
  };
  restaurant: {
    name: string;
    email: string;
    phone: string;
    logoUrl: string;
    bannerUrl: string;
    coordinates: [number, number];
  };
  categories: string[];
  items: SeedItem[];
};

const ROLES = [
  { name: RoleName.ADMIN, label: 'Admin' },
  { name: RoleName.SUPER_ADMIN, label: 'Super Admin' },
  { name: RoleName.CUSTOMER, label: 'Customer' },
  { name: RoleName.RESTAURANT_ADMIN, label: 'Restaurant Admin' },
] as const;

const USER_TYPES = [
  { name: UserTypeName.ADMIN, label: 'Admin' },
  { name: UserTypeName.CUSTOMER, label: 'Customer' },
  { name: UserTypeName.RESTAURANT_USER, label: 'Restaurant User' },
] as const;

const ADMIN = {
  name: 'Platform Admin',
  email: 'admin@food.local',
  phone: '+970599000000',
  role: RoleName.ADMIN,
};

const CUSTOMER = {
  name: 'Cart Customer',
  email: 'customer@food.local',
  phone: '+970599000001',
  role: RoleName.CUSTOMER,
};

const OTHER_CUSTOMER = {
  name: 'Other Customer',
  email: 'other@food.local',
  phone: '+970599000002',
  role: RoleName.CUSTOMER,
};

const RESTAURANTS: SeedRestaurant[] = [
  {
    owner: {
      name: 'Lina Haddad',
      email: 'smash.owner@food.local',
      phone: '+970599000010',
    },
    restaurant: {
      name: 'Smash Burger',
      email: 'smash@food.local',
      phone: '+97022900010',
      logoUrl: `${PLACEHOLDER_IMAGE}/smash-logo/200`,
      bannerUrl: `${PLACEHOLDER_IMAGE}/smash-banner/800/300`,
      coordinates: [35.2044, 31.9073],
    },
    categories: ['Burgers', 'Sides', 'Drinks'],
    items: [
      {
        name: 'Classic Smash',
        description: 'Single smash patty, pickles, onion, and house sauce.',
        price: '28.00',
        categoryTitles: ['Burgers'],
      },
      {
        name: 'Cheese Smash',
        description: 'Double American cheese on a smash patty.',
        price: '32.00',
        categoryTitles: ['Burgers'],
      },
      {
        name: 'Double Smash',
        description: 'Two smash patties, cheese, lettuce, and special sauce.',
        price: '42.00',
        notes: 'Comes with extra napkins.',
        categoryTitles: ['Burgers'],
      },
      {
        name: 'Loaded Fries',
        description: 'Crispy fries with cheese sauce and jalapeños.',
        price: '16.00',
        categoryTitles: ['Sides'],
      },
      {
        name: 'Onion Rings',
        description: 'Beer-battered onion rings with dip.',
        price: '14.00',
        categoryTitles: ['Sides'],
      },
      {
        name: 'Cola',
        description: 'Chilled 330ml can.',
        price: '6.00',
        categoryTitles: ['Drinks'],
      },
      {
        name: 'Lemonade',
        description: 'Fresh lemon, mint, and soda.',
        price: '8.00',
        categoryTitles: ['Drinks'],
      },
    ],
  },
  {
    owner: {
      name: 'Omar Nasser',
      email: 'napoli.owner@food.local',
      phone: '+970599000020',
    },
    restaurant: {
      name: 'Napoli Pizza',
      email: 'napoli@food.local',
      phone: '+97022900020',
      logoUrl: `${PLACEHOLDER_IMAGE}/napoli-logo/200`,
      bannerUrl: `${PLACEHOLDER_IMAGE}/napoli-banner/800/300`,
      coordinates: [35.2137, 31.8996],
    },
    categories: ['Pizza', 'Sides', 'Drinks'],
    items: [
      {
        name: 'Margherita',
        description: 'San Marzano tomato, mozzarella, basil.',
        price: '38.00',
        categoryTitles: ['Pizza'],
      },
      {
        name: 'Pepperoni',
        description: 'Mozzarella and crispy pepperoni.',
        price: '45.00',
        categoryTitles: ['Pizza'],
      },
      {
        name: 'Veggie',
        description: 'Mushrooms, peppers, olives, and onion.',
        price: '42.00',
        categoryTitles: ['Pizza'],
      },
      {
        name: 'Garlic Bread',
        description: 'Wood-fired bread with garlic butter.',
        price: '12.00',
        categoryTitles: ['Sides'],
      },
      {
        name: 'Sparkling Water',
        description: '500ml bottle.',
        price: '5.00',
        categoryTitles: ['Drinks'],
      },
    ],
  },
];

async function upsertRole(name: string, label: string): Promise<Role> {
  const roles = AppDataSource.getRepository(Role);
  const existing = await roles.findOneBy({ name });

  if (existing) {
    return existing;
  }

  return roles.save(
    roles.create({
      name,
      label,
    }),
  );
}

async function upsertUserType(name: string, label: string): Promise<UserType> {
  const userTypes = AppDataSource.getRepository(UserType);
  const existing = await userTypes.findOneBy({ name });

  if (existing) {
    return existing;
  }

  return userTypes.save(
    userTypes.create({
      name,
      label,
    }),
  );
}

const userTypeNameByRole: Record<string, (typeof UserTypeName)[keyof typeof UserTypeName]> = {
  [RoleName.ADMIN]: UserTypeName.ADMIN,
  [RoleName.SUPER_ADMIN]: UserTypeName.ADMIN,
  [RoleName.CUSTOMER]: UserTypeName.CUSTOMER,
  [RoleName.RESTAURANT_ADMIN]: UserTypeName.RESTAURANT_USER,
};

function requireSeedPassword(): string {
  const password = env.seedPassword ?? '';

  if (password.length < SEED_PASSWORD_MIN_LENGTH) {
    throw new Error(
      `Set SEED_PASSWORD in .env (at least ${SEED_PASSWORD_MIN_LENGTH} characters) before running the seed.`,
    );
  }

  return password;
}

async function upsertUser(input: {
  name: string;
  email: string;
  phone: string;
  role: string;
}): Promise<User> {
  const users = AppDataSource.getRepository(User);
  const existing = await users.findOneBy({ email: input.email });

  if (existing) {
    if (!isHashedPassword(existing.password)) {
      existing.password = await hashPassword(requireSeedPassword());
      existing.updatedAt = new Date();
      return users.save(existing);
    }

    return existing;
  }

  const passwordHash = await hashPassword(requireSeedPassword());

  const userTypeName = userTypeNameByRole[input.role] ?? UserTypeName.CUSTOMER;
  const userType = await AppDataSource.getRepository(UserType).findOneBy({ name: userTypeName });
  const role = await AppDataSource.getRepository(Role).findOneBy({ name: input.role });

  if (!userType) {
    throw new Error(`User type "${userTypeName}" is missing. Run migrations before seed.`);
  }

  if (!role) {
    throw new Error(`Role "${input.role}" is missing. Run migrations before seed.`);
  }

  const user = users.create({
    name: input.name,
    email: input.email,
    phone: input.phone,
    password: passwordHash,
    isActive: true,
    phoneVerified: true,
    userTypeId: userType.userTypeId,
    roles: [role],
  });

  return users.save(user);
}

async function ensureCustomer(user: User): Promise<Customer> {
  const customers = AppDataSource.getRepository(Customer);
  const existing = await customers.findOneBy({ userId: user.userId });

  if (existing) {
    return existing;
  }

  return customers.save(customers.create({ userId: user.userId, isActive: true }));
}

async function ensureCustomerCart(customer: Customer): Promise<Cart> {
  const carts = AppDataSource.getRepository(Cart);
  const existing = await carts.findOneBy({ customerId: customer.customerId });

  if (existing) {
    return existing;
  }

  return carts.save(carts.create({ customerId: customer.customerId }));
}

async function ensurePaymentMethod(): Promise<PaymentMethod> {
  const paymentMethods = AppDataSource.getRepository(PaymentMethod);
  const existing = await paymentMethods.findOneBy({ methodName: 'Cash' });

  if (existing) {
    if (existing.isActive !== true) {
      existing.isActive = true;
      return paymentMethods.save(existing);
    }

    return existing;
  }

  return paymentMethods.save(
    paymentMethods.create({
      methodName: 'Cash',
      description: 'Cash on delivery',
      isActive: true,
      sortOrder: 1,
      config: {},
    }),
  );
}

async function ensureAddress(customer: Customer, label: string): Promise<Address> {
  const addresses = AppDataSource.getRepository(Address);
  const existing = await addresses.findOneBy({
    customerId: customer.customerId,
    label,
  });

  if (existing) {
    return existing;
  }

  return addresses.save(
    addresses.create({
      customerId: customer.customerId,
      label,
      city: 'Ramallah',
      area: 'Al-Masyoun',
      street: 'Main Street',
      building: '12',
      floor: '3',
      isDefault: true,
    }),
  );
}

async function ensureCheckoutCartItem(cart: Cart): Promise<void> {
  const cartItems = AppDataSource.getRepository(CartItem);
  const existingCount = await cartItems.countBy({ cartId: cart.cartId });

  if (existingCount > 0) {
    return;
  }

  const item = await AppDataSource.getRepository(MenuItem).findOneBy({ name: 'Classic Smash' });

  if (!item) {
    throw new Error('Classic Smash was not seeded; cannot fill the customer cart');
  }

  const quantity = 2;

  await cartItems.save(
    cartItems.create({
      cartId: cart.cartId,
      restaurantId: item.restaurantId,
      itemId: item.itemId,
      quantity,
      price: item.price,
      totalPrice: (Number(item.price) * quantity).toFixed(2),
    }),
  );
}

async function seedRestaurant(seed: SeedRestaurant): Promise<void> {
  const restaurants = AppDataSource.getRepository(Restaurant);
  const menus = AppDataSource.getRepository(Menu);
  const categories = AppDataSource.getRepository(Category);
  const items = AppDataSource.getRepository(MenuItem);

  const owner = await upsertUser({
    ...seed.owner,
    role: RoleName.RESTAURANT_ADMIN,
  });

  let restaurant = await restaurants.findOne({
    where: { name: seed.restaurant.name },
    relations: { menus: { categories: true }, items: { categories: true } },
  });

  if (!restaurant) {
    restaurant = await restaurants.save(
      restaurants.create({
        userId: owner.userId,
        name: seed.restaurant.name,
        email: seed.restaurant.email,
        phone: seed.restaurant.phone,
        logoUrl: seed.restaurant.logoUrl,
        bannerUrl: seed.restaurant.bannerUrl,
        geoLocation: {
          type: 'Point',
          coordinates: seed.restaurant.coordinates,
        },
        status: RestaurantStatus.OPEN,
        isActive: true,
        averageRating: '4.60',
        approvedAt: new Date(),
      }),
    );
  }

  let menu = await menus.findOne({
    where: { restaurantId: restaurant.restaurantId },
  });

  if (!menu) {
    menu = await menus.save(
      menus.create({
        restaurantId: restaurant.restaurantId,
        isActive: true,
      }),
    );
  }

  const categoryByTitle = new Map<string, Category>();

  for (const title of seed.categories) {
    let category = await categories.findOneBy({
      menuId: menu.menuId,
      title,
    });

    if (!category) {
      category = await categories.save(
        categories.create({
          menuId: menu.menuId,
          title,
          isActive: true,
        }),
      );
    }

    categoryByTitle.set(title, category);
  }

  for (const itemSeed of seed.items) {
    let item = await items.findOne({
      where: {
        restaurantId: restaurant.restaurantId,
        name: itemSeed.name,
      },
      relations: { categories: true },
    });

    const linkedCategories = itemSeed.categoryTitles.map((title) => {
      const category = categoryByTitle.get(title);

      if (!category) {
        throw new Error(
          `Category "${title}" was not seeded for ${seed.restaurant.name}`,
        );
      }

      return category;
    });

    if (!item) {
      item = items.create({
        restaurantId: restaurant.restaurantId,
        menuId: menu.menuId,
        name: itemSeed.name,
        description: itemSeed.description,
        price: itemSeed.price,
        notes: itemSeed.notes ?? null,
        imagePath: `${PLACEHOLDER_IMAGE}/${encodeURIComponent(itemSeed.name)}/400`,
        isAvailable: true,
        categories: linkedCategories,
      });
    } else {
      item.menuId = menu.menuId;
      item.categories = linkedCategories;
    }

    await items.save(item);
  }
}

export async function seedRestaurantCatalog(): Promise<void> {
  requireSeedPassword();

  for (const userType of USER_TYPES) {
    await upsertUserType(userType.name, userType.label);
  }

  for (const role of ROLES) {
    await upsertRole(role.name, role.label);
  }

  await upsertUser(ADMIN);

  const customerUser = await upsertUser(CUSTOMER);
  const customer = await ensureCustomer(customerUser);
  const cart = await ensureCustomerCart(customer);
  const address = await ensureAddress(customer, 'Home');
  const paymentMethod = await ensurePaymentMethod();

  const otherUser = await upsertUser(OTHER_CUSTOMER);
  const otherCustomer = await ensureCustomer(otherUser);
  const otherAddress = await ensureAddress(otherCustomer, 'Work');

  for (const restaurant of RESTAURANTS) {
    await seedRestaurant(restaurant);
  }

  await ensureCheckoutCartItem(cart);

  const cartItemCount = await AppDataSource.getRepository(CartItem).countBy({
    cartId: cart.cartId,
  });

  logger.info(
    `Place-order ready: POST /api/v1/customers/login with { "phoneNumber": "${CUSTOMER.phone}", "password": <SEED_PASSWORD> }, then POST /api/v1/orders with Authorization: Bearer <accessToken> and body { "addressId": ${address.addressId}, "paymentMethodId": ${paymentMethod.paymentMethodId} } (${cartItemCount} cart item(s); other address ${otherAddress.addressId} is not owned by this customer)`,
  );
  logger.info(
    `Admin dashboard ready: POST /api/v1/admin/login with { "phoneNumber": "${ADMIN.phone}", "password": <SEED_PASSWORD> }, then GET /api/v1/dashboard/system with Authorization: Bearer <accessToken>`,
  );
}
