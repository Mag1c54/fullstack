import './setup-env.js';
import pg from 'pg';
import { DataSource } from 'typeorm';
import { AuditLog } from '../src/audit/audit-log.entity.js';
import { ChatMessage } from '../src/chat/chat-message.entity.js';
import { Department } from '../src/departments/department.entity.js';
import { Employee } from '../src/employees/employee.entity.js';
import { OrderItem } from '../src/orders/order-item.entity.js';
import { Order } from '../src/orders/order.entity.js';
import { Product } from '../src/products/product.entity.js';
import { Task } from '../src/tasks/task.entity.js';
import { User } from '../src/users/user.entity.js';

const { Client } = pg;

const host = process.env.DB_HOST ?? 'localhost';
const port = Number(process.env.DB_PORT ?? 5432);
const username = process.env.DB_USERNAME ?? 'postgres';
const password = process.env.DB_PASSWORD ?? 'postgres';

/**
 * Creates the dedicated e2e database (for example `nestdb_test`) if it does
 * not exist yet and builds its schema once. Spec files then only reset their
 * tables, so workers never race the schema builder and never touch the dev
 * database.
 */
export default async function globalSetup(): Promise<void> {
  const database = process.env.DB_DATABASE ?? 'nestdb_test';
  if (!/^[a-zA-Z0-9_]+$/.test(database)) {
    throw new Error(`Unsafe test database name: ${database}`);
  }

  const client = new Client({
    host,
    port,
    user: username,
    password,
    database: 'postgres',
  });

  await client.connect();
  try {
    const existing = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [database],
    );

    if (existing.rowCount === 0) {
      await client.query(`CREATE DATABASE "${database}"`);
      console.log(`[e2e] created database ${database}`);
    }
  } finally {
    await client.end();
  }

  const dataSource = new DataSource({
    type: 'postgres',
    host,
    port,
    username,
    password,
    database,
    entities: [
      User,
      Product,
      Order,
      OrderItem,
      AuditLog,
      Department,
      Employee,
      Task,
      ChatMessage,
    ],
    synchronize: true,
    dropSchema: true,
  });

  await dataSource.initialize();
  await dataSource.destroy();
}
