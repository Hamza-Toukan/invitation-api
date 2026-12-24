import 'dotenv/config';
import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaClient, UserRole } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: Pool;

  constructor() {
    const connectionString =
      process.env.DATABASE_URL ??
      'postgresql://postgres:postgres@localhost:5432/invitation_db?schema=public';

    const pool = new Pool({ connectionString });
    const adapter = new PrismaPg(pool);

    super({
      adapter,
      log:
        process.env.NODE_ENV === 'development'
          ? ['query', 'info', 'warn', 'error']
          : ['error', 'warn'],
    });

    this.pool = pool;
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.logger.log(
        'Prisma Client connected to PostgreSQL database successfully.',
      );
      await this.ensureSeedUsers();
    } catch (error) {
      this.logger.error(
        'Failed to connect Prisma Client to database on startup:',
        error,
      );
    }
  }

  private async ensureSeedUsers(): Promise<void> {
    try {
      const adminPhone = process.env.ADMIN_PHONE_NUMBERS?.split(',')[0]?.trim();
      if (!adminPhone) return;
      await this.user.upsert({
        where: { phone_number: adminPhone },
        update: {
          role: UserRole.ADMIN,
        },
        create: {
          phone_number: adminPhone,
          role: UserRole.ADMIN,
          name: 'System Administrator',
          email: 'admin@aura-invite.com',
        },
      });
      this.logger.log(`Admin user synchronized in database (${adminPhone}) with ADMIN role.`);
    } catch (err) {
      this.logger.warn(`Could not ensure admin user in database: ${(err as Error).message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pool.end();
    this.logger.log('Prisma Client and PG pool disconnected.');
  }
}
