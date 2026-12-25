import 'dotenv/config';
import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { Prisma, PrismaClient, UserRole } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { normalizePhoneNumber } from '../modules/auth/utils/phone.util';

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
      await this.bootstrapSuperAdmin();
    } catch (error) {
      this.logger.error(
        'Failed to connect Prisma Client to database on startup:',
        error,
      );
    }
  }

  private async ensureSeedUsers(): Promise<void> {
    try {
      const configuredPhone = process.env.ADMIN_PHONE_NUMBERS?.split(',')[0]?.trim();
      if (!configuredPhone) return;
      const adminPhone = normalizePhoneNumber(configuredPhone);
      await this.user.upsert({
        where: { phone_number: adminPhone },
        update: {},
        create: {
          phone_number: adminPhone,
          role: UserRole.ADMIN,
          name: 'System Administrator',
          email: 'admin@aura-invite.com',
        },
      });
      this.logger.log('Configured administrator account exists.');
    } catch (err) {
      this.logger.warn(`Could not ensure admin user in database: ${(err as Error).message}`);
    }
  }

  private async bootstrapSuperAdmin(): Promise<void> {
    const configuredPhone = process.env.SUPER_ADMIN_BOOTSTRAP_PHONE?.trim();
    if (!configuredPhone) return;
    const phoneNumber = normalizePhoneNumber(configuredPhone);
    if (!/^\+[1-9]\d{6,14}$/.test(phoneNumber)) {
      this.logger.warn('SUPER_ADMIN_BOOTSTRAP_PHONE must be a valid phone number.');
      return;
    }

    try {
      const result = await this.$transaction(async tx => {
        if (await tx.user.count({ where: { role: UserRole.SUPER_ADMIN } })) return 'already-configured';
        const account = await tx.user.findUnique({
          where: { phone_number: phoneNumber },
          select: { id: true, role: true },
        });
        if (!account) return 'account-missing';
        await tx.user.update({ where: { id: account.id }, data: { role: UserRole.SUPER_ADMIN } });
        await tx.auditLog.create({
          data: {
            action: 'SUPER_ADMIN_BOOTSTRAPPED',
            entity_type: 'USER',
            entity_id: account.id,
            old_values: { role: account.role },
            new_values: { role: UserRole.SUPER_ADMIN },
          },
        });
        return 'bootstrapped';
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

      if (result === 'account-missing') {
        this.logger.warn('First SUPER_ADMIN bootstrap requires an existing account.');
      } else if (result === 'bootstrapped') {
        this.logger.log('First SUPER_ADMIN created from the configured existing account.');
      }
    } catch {
      this.logger.warn('Could not bootstrap the first SUPER_ADMIN. Check account and configuration before retrying.');
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pool.end();
    this.logger.log('Prisma Client and PG pool disconnected.');
  }
}
