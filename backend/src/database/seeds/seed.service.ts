import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditService } from '../../audit/audit.service.js';
import { ProductCategory } from '../../products/product-category.enum.js';
import { Product } from '../../products/product.entity.js';
import { ProductsService } from '../../products/products.service.js';
import { User } from '../../users/user.entity.js';
import { UserRole } from '../../users/user-role.enum.js';
import { UsersService } from '../../users/users.service.js';
import { OrdersService } from '../../orders/orders.service.js';
import { Order } from '../../orders/order.entity.js';

interface SeedUser {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

interface SeedProduct {
  sku: string;
  name: string;
  description: string;
  price: number;
  stock: number;
  category: ProductCategory;
  rating: number;
}

interface SeedResult {
  users: number;
  products: number;
  orders: number;
}

const USERS: SeedUser[] = [
  {
    name: 'System Admin',
    email: 'admin@example.com',
    password: 'Admin123!',
    role: UserRole.ADMIN,
  },
  {
    name: 'Store Manager',
    email: 'manager@example.com',
    password: 'Manager123!',
    role: UserRole.MANAGER,
  },
  {
    name: 'Demo Customer',
    email: 'user@example.com',
    password: 'User123!',
    role: UserRole.USER,
  },
  {
    name: 'Second Customer',
    email: 'customer2@example.com',
    password: 'User123!',
    role: UserRole.USER,
  },
];

const PRODUCTS: SeedProduct[] = [
  {
    sku: 'ELEC-001',
    name: 'Wireless Headphones',
    description: 'Noise-cancelling over-ear Bluetooth headphones with 30 hours of battery life.',
    price: 199.99,
    stock: 25,
    category: ProductCategory.ELECTRONICS,
    rating: 4.5,
  },
  {
    sku: 'ELEC-002',
    name: 'Mechanical Keyboard',
    description: 'Compact hot-swappable mechanical keyboard with RGB backlight.',
    price: 129.5,
    stock: 40,
    category: ProductCategory.ELECTRONICS,
    rating: 4.7,
  },
  {
    sku: 'ELEC-003',
    name: '4K Monitor',
    description: '27-inch 4K IPS monitor with USB-C power delivery.',
    price: 349.99,
    stock: 15,
    category: ProductCategory.ELECTRONICS,
    rating: 4.6,
  },
  {
    sku: 'ELEC-004',
    name: 'USB-C Hub',
    description: 'Seven-in-one USB-C hub with HDMI, Ethernet and SD card reader.',
    price: 59.99,
    stock: 100,
    category: ProductCategory.ELECTRONICS,
    rating: 4.2,
  },
  {
    sku: 'ELEC-005',
    name: 'Smart Watch',
    description: 'Fitness smart watch with heart-rate monitoring and GPS.',
    price: 179.99,
    stock: 22,
    category: ProductCategory.ELECTRONICS,
    rating: 4.4,
  },
  {
    sku: 'BOOK-001',
    name: 'Clean Code',
    description: 'A handbook of agile software craftsmanship by Robert C. Martin.',
    price: 42.5,
    stock: 30,
    category: ProductCategory.BOOKS,
    rating: 4.9,
  },
  {
    sku: 'BOOK-002',
    name: 'The Pragmatic Programmer',
    description: 'Your journey to mastery, 20th anniversary edition.',
    price: 39.99,
    stock: 20,
    category: ProductCategory.BOOKS,
    rating: 4.8,
  },
  {
    sku: 'BOOK-003',
    name: 'TypeScript Deep Dive',
    description: 'A practical guide to TypeScript for application developers.',
    price: 25,
    stock: 0,
    category: ProductCategory.BOOKS,
    rating: 4.4,
  },
  {
    sku: 'BOOK-004',
    name: 'Refactoring',
    description: 'Improving the design of existing code, second edition.',
    price: 49.99,
    stock: 14,
    category: ProductCategory.BOOKS,
    rating: 4.7,
  },
  {
    sku: 'HOME-001',
    name: 'Coffee Grinder',
    description: 'Burr coffee grinder with 18 grind settings.',
    price: 89.9,
    stock: 12,
    category: ProductCategory.HOME,
    rating: 4.1,
  },
  {
    sku: 'HOME-002',
    name: 'Desk Lamp',
    description: 'LED desk lamp with adjustable colour temperature and brightness.',
    price: 34.99,
    stock: 50,
    category: ProductCategory.HOME,
    rating: 4.0,
  },
  {
    sku: 'HOME-003',
    name: 'Ergonomic Chair',
    description: 'Adjustable ergonomic office chair with lumbar support.',
    price: 249,
    stock: 8,
    category: ProductCategory.HOME,
    rating: 4.3,
  },
  {
    sku: 'SPORT-001',
    name: 'Yoga Mat',
    description: 'Non-slip extra-thick yoga mat with carrying strap.',
    price: 29.99,
    stock: 60,
    category: ProductCategory.SPORTS,
    rating: 4.2,
  },
  {
    sku: 'SPORT-002',
    name: 'Dumbbell Set',
    description: 'Adjustable dumbbell set from 2.5 to 24 kg per hand.',
    price: 119,
    stock: 18,
    category: ProductCategory.SPORTS,
    rating: 4.6,
  },
  {
    sku: 'OTHER-001',
    name: 'Stainless Bottle',
    description: 'Insulated stainless steel water bottle, 750 ml.',
    price: 19.99,
    stock: 80,
    category: ProductCategory.OTHER,
    rating: 3.9,
  },
];

@Injectable()
export class SeedService {
  private readonly logger = new Logger('Seed');

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
    private readonly usersService: UsersService,
    private readonly productsService: ProductsService,
    private readonly ordersService: OrdersService,
    private readonly auditService: AuditService,
  ) {}

  async run(): Promise<SeedResult> {
    const users = await this.seedUsers();
    await this.seedProducts();
    const orders = await this.seedOrders(users);

    const result: SeedResult = {
      users: USERS.length,
      products: PRODUCTS.length,
      orders,
    };

    this.logger.log(
      JSON.stringify({
        event: 'seed.completed',
        ...result,
      }),
    );
    this.logger.log(
      'Seed credentials: admin@example.com / Admin123!, manager@example.com / Manager123!, user@example.com / User123!, customer2@example.com / User123!',
    );

    await this.auditService.log({
      action: 'system.seeded',
      entityType: 'system',
      metadata: { ...result },
    });

    return result;
  }

  private async seedUsers(): Promise<Map<string, User>> {
    const users = new Map<string, User>();

    for (const seedUser of USERS) {
      const existing = await this.usersService.findByEmail(seedUser.email);
      if (existing) {
        const updated = await this.usersService.update(existing.id, {
          name: seedUser.name,
          role: seedUser.role,
          password: seedUser.password,
          isActive: true,
        });
        users.set(seedUser.email, updated);
        continue;
      }

      const created = await this.usersService.create(seedUser);
      users.set(seedUser.email, created);
    }

    this.logger.log(`Seeded ${users.size} users`);
    return users;
  }

  private async seedProducts(): Promise<void> {
    for (const seedProduct of PRODUCTS) {
      const existing = await this.productsRepository.findOne({
        where: { sku: seedProduct.sku },
      });

      if (existing) {
        await this.productsService.update(existing.id, {
          name: seedProduct.name,
          description: seedProduct.description,
          price: seedProduct.price,
          category: seedProduct.category,
          rating: seedProduct.rating,
          isActive: true,
        });
        continue;
      }

      await this.productsService.create(seedProduct);
    }

    this.logger.log(`Seeded ${PRODUCTS.length} products`);
  }

  private async seedOrders(users: Map<string, User>): Promise<number> {
    const demoUser = users.get('user@example.com');
    if (!demoUser) {
      return 0;
    }

    const existingOrders = await this.ordersRepository.count({
      where: { user: { id: demoUser.id } },
    });

    if (existingOrders > 0) {
      return existingOrders;
    }

    const headset = await this.productsRepository.findOne({ where: { sku: 'ELEC-001' } });
    const book = await this.productsRepository.findOne({ where: { sku: 'BOOK-001' } });
    const lamp = await this.productsRepository.findOne({ where: { sku: 'HOME-002' } });

    if (!headset || !book || !lamp) {
      return 0;
    }

    await this.ordersService.create(demoUser.id, {
      shippingAddress: '221B Baker Street, London',
      notes: 'Please call before delivery',
      items: [
        { productId: headset.id, quantity: 1 },
        { productId: book.id, quantity: 2 },
      ],
    });

    await this.ordersService.create(demoUser.id, {
      shippingAddress: '742 Evergreen Terrace, Springfield',
      items: [{ productId: lamp.id, quantity: 1 }],
    });

    this.logger.log('Seeded 2 demo orders');
    return 2;
  }
}
