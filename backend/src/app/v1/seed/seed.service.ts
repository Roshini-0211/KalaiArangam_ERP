import { ConflictException, Injectable, Logger } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '@/database';
import { env } from '@/config';

const PASSWORD = 'Demo@123';

export interface SeedSummary {
  tenant: { id: string; name: string };
  users: { email: string; role: string }[];
  branches: { id: string; name: string }[];
  batches: { id: string; name: string }[];
  schedules: number;
}

@Injectable()
export class SeedService {
  private readonly logger = new Logger(SeedService.name);

  constructor(private readonly prisma: PrismaService) { }

  async seedDemo(): Promise<SeedSummary> {
    const existingTenant = await this.prisma.tenant.findUnique({
      where: { slug: 'kalai-arangam' },
    });
    if (existingTenant) {
      throw new ConflictException(
        'Demo data already exists for tenant "Kalai Arangam". Use DELETE /seed/reset to clear it first.',
      );
    }

    this.logger.log('Starting demo data seed...');

    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    const users: { email: string; role: string }[] = [];

    const tenant = await this.prisma.$transaction(async (tx) => {
      // ── 1. Tenant ─────────────────────────────────────
      const t = await tx.tenant.create({
        data: {
          name: 'testing',
          slug: 'testing',
          industry: 'TRAINING',
          status: 'ACTIVE',
          phone: '0422-1234567',
          email: 'info@kalaiarangam.com',
          address: '123, Cross Cut Road',
          city: 'Coimbatore',
          state: 'Tamil Nadu',
          pincode: '641012',
        },
      });

      await tx.tenantBrand.create({
        data: {
          tenantId: t.id,
          primaryColor: '#FF6B35',
          secondaryColor: '#004E89',
        },
      });

      for (const mod of ['TRAINING', 'RENTAL', 'EVENT'] as const) {
        await tx.tenantModule.create({
          data: { tenantId: t.id, module: mod, isEnabled: mod === 'TRAINING' },
        });
      }

      // ── 2. Super Admin ────────────────────────────────
      const superAdmin = await tx.user.create({
        data: {
          email: 'superadmin@test.com',
          passwordHash,
          name: 'Super Admin',
          phone: '9000000000',
          role: 'SUPER_ADMIN',
          status: 'ACTIVE',
          verifiedAt: new Date(),
          passwordSet: true,
          tenantId: t.id,
        },
      });
      await tx.userRoleMapping.create({
        data: { userId: superAdmin.id, role: 'SUPER_ADMIN', tenantId: t.id },
      });
      users.push({ email: superAdmin.email, role: 'SUPER_ADMIN' });

      // ── 3. Owner ──────────────────────────────────────
      const owner = await tx.user.create({
        data: {
          email: 'owner@test.com',
          passwordHash,
          name: 'Karthikeyan',
          phone: '9000000001',
          role: 'OWNER',
          status: 'ACTIVE',
          verifiedAt: new Date(),
          passwordSet: true,
          tenantId: t.id,
        },
      });
      await tx.userRoleMapping.create({
        data: { userId: owner.id, role: 'OWNER', tenantId: t.id },
      });
      await tx.onboardingProgress.create({
        data: {
          userId: owner.id,
          selectedRole: 'OWNER',
          currentStep: 'COMPLETED',
          isCompleted: true,
          completedAt: new Date(),
        },
      });
      await tx.userProfile.create({
        data: {
          userId: owner.id,
          dateOfBirth: new Date('1985-06-15'),
          gender: 'MALE',
          addressLine1: '12, RS Puram',
          city: 'Coimbatore',
          state: 'Tamil Nadu',
          pincode: '641002',
        },
      });
      users.push({ email: owner.email, role: 'OWNER' });

      // ── 4. Branches ───────────────────────────────────
      const branch1 = await tx.branch.create({
        data: {
          tenantId: t.id,
          name: 'North Coimbatore',
          address: '456, Sathy Road, Ganapathy',
          city: 'Coimbatore',
          state: 'Tamil Nadu',
          pincode: '641006',
          phone: '0422-2345678',
          email: 'north@kalaiarangam.com',
          isDefault: true,
        },
      });
      const branch2 = await tx.branch.create({
        data: {
          tenantId: t.id,
          name: 'South Coimbatore',
          address: '789, Trichy Road, Singanallur',
          city: 'Coimbatore',
          state: 'Tamil Nadu',
          pincode: '641005',
          phone: '0422-3456789',
          email: 'south@kalaiarangam.com',
        },
      });

      await tx.userBranch.create({
        data: { userId: owner.id, branchId: branch1.id, isPrimary: true },
      });
      await tx.userBranch.create({
        data: { userId: owner.id, branchId: branch2.id },
      });

      // ── 5. Branch Managers ────────────────────────────
      const mgrs = [
        { email: 'manager1@test.com', name: 'Sundarapandiyan', phone: '9000000002', branch: branch1 },
        { email: 'manager2@test.com', name: 'Meenakshi Sundaram', phone: '9000000003', branch: branch2 },
      ];
      for (const m of mgrs) {
        const u = await tx.user.create({
          data: {
            email: m.email, passwordHash, name: m.name, phone: m.phone,
            role: 'BRANCH_MANAGER', status: 'ACTIVE', verifiedAt: new Date(),
            passwordSet: true, tenantId: t.id,
          },
        });
        await tx.userRoleMapping.create({
          data: { userId: u.id, role: 'BRANCH_MANAGER', tenantId: t.id },
        });
        await tx.userBranch.create({
          data: { userId: u.id, branchId: m.branch.id, isPrimary: true },
        });
        await tx.staffBranchMapping.create({
          data: { userId: u.id, branchId: m.branch.id, tenantId: t.id, isPrimary: true },
        });
        await tx.onboardingProgress.create({
          data: {
            userId: u.id, selectedRole: 'BRANCH_MANAGER',
            currentStep: 'COMPLETED', isCompleted: true, completedAt: new Date(),
          },
        });
        await tx.userProfile.create({
          data: {
            userId: u.id, gender: 'MALE', addressLine1: m.branch.address,
            city: 'Coimbatore', state: 'Tamil Nadu', pincode: m.branch.pincode,
          },
        });
        users.push({ email: u.email, role: 'BRANCH_MANAGER' });
      }

      // ── 6. Staff (5 each branch) ──────────────────────
      const staffData = [
        { email: 'staff1.branch1@test.com', name: 'Bhavani', phone: '9000000004', branch: branch1 },
        { email: 'staff2.branch1@test.com', name: 'Dinesh', phone: '9000000005', branch: branch1 },
        { email: 'staff3.branch1@test.com', name: 'Eshwari', phone: '9000000006', branch: branch1 },
        { email: 'staff4.branch1@test.com', name: 'Ganesh', phone: '9000000007', branch: branch1 },
        { email: 'staff5.branch1@test.com', name: 'Harini', phone: '9000000008', branch: branch1 },
        { email: 'staff1.branch2@test.com', name: 'Janani', phone: '9000000009', branch: branch2 },
        { email: 'staff2.branch2@test.com', name: 'Karthik', phone: '9000000010', branch: branch2 },
        { email: 'staff3.branch2@test.com', name: 'Lavanya', phone: '9000000011', branch: branch2 },
        { email: 'staff4.branch2@test.com', name: 'Muthu', phone: '9000000012', branch: branch2 },
        { email: 'staff5.branch2@test.com', name: 'Nandhini', phone: '9000000013', branch: branch2 },
      ];
      for (const s of staffData) {
        const u = await tx.user.create({
          data: {
            email: s.email, passwordHash, name: s.name, phone: s.phone,
            role: 'STAFF', status: 'ACTIVE', verifiedAt: new Date(),
            passwordSet: true, tenantId: t.id,
          },
        });
        await tx.userRoleMapping.create({
          data: { userId: u.id, role: 'STAFF', tenantId: t.id },
        });
        await tx.userBranch.create({
          data: { userId: u.id, branchId: s.branch.id, isPrimary: true },
        });
        await tx.staffBranchMapping.create({
          data: { userId: u.id, branchId: s.branch.id, tenantId: t.id, isPrimary: true },
        });
        await tx.onboardingProgress.create({
          data: {
            userId: u.id, selectedRole: 'STAFF',
            currentStep: 'COMPLETED', isCompleted: true, completedAt: new Date(),
          },
        });
        users.push({ email: u.email, role: 'STAFF' });
      }

      // ── 7. Students (10 each branch) ──────────────────
      const studentNamesBranch1 = [
        'Aadhira', 'Balaji', 'Chitra', 'Deepika', 'Elango',
        'Fathima', 'Gowri', 'Hariharan', 'Indira', 'Jagan',
      ];
      const studentNamesBranch2 = [
        'Kavitha', 'Logesh', 'Mala', 'Naveen', 'Oviya',
        'Priyanka', 'Rajesh', 'Sneha', 'Tharun', 'Usha',
      ];

      let phoneCounter = 9000000014;
      for (let i = 0; i < 10; i++) {
        const name = studentNamesBranch1[i];
        const email = `student${i + 1}.branch1@test.com`;
        const u = await tx.user.create({
          data: {
            email, passwordHash, name, phone: String(phoneCounter++),
            role: 'STUDENT', status: 'ACTIVE', verifiedAt: new Date(),
            passwordSet: true, tenantId: t.id,
          },
        });
        await tx.userRoleMapping.create({
          data: { userId: u.id, role: 'STUDENT', tenantId: t.id },
        });
        await tx.userBranch.create({
          data: { userId: u.id, branchId: branch1.id, isPrimary: true },
        });
        await tx.onboardingProgress.create({
          data: {
            userId: u.id, selectedRole: 'STUDENT',
            currentStep: 'COMPLETED', isCompleted: true, completedAt: new Date(),
          },
        });
        users.push({ email: u.email, role: 'STUDENT' });
      }

      for (let i = 0; i < 10; i++) {
        const name = studentNamesBranch2[i];
        const email = `student${i + 1}.branch2@test.com`;
        const u = await tx.user.create({
          data: {
            email, passwordHash, name, phone: String(phoneCounter++),
            role: 'STUDENT', status: 'ACTIVE', verifiedAt: new Date(),
            passwordSet: true, tenantId: t.id,
          },
        });
        await tx.userRoleMapping.create({
          data: { userId: u.id, role: 'STUDENT', tenantId: t.id },
        });
        await tx.userBranch.create({
          data: { userId: u.id, branchId: branch2.id, isPrimary: true },
        });
        await tx.onboardingProgress.create({
          data: {
            userId: u.id, selectedRole: 'STUDENT',
            currentStep: 'COMPLETED', isCompleted: true, completedAt: new Date(),
          },
        });
        users.push({ email: u.email, role: 'STUDENT' });
      }

      // ── 8. Batches ────────────────────────────────────
      const batchA = await tx.batch.create({
        data: {
          tenantId: t.id,
          branchId: branch1.id,
          name: 'Batch A',
          code: 'BA-001',
          capacity: 30,
          status: 'ACTIVE',
          startDate: new Date('2026-07-01'),
          endDate: new Date('2026-09-30'),
        },
      });

      const batchB = await tx.batch.create({
        data: {
          tenantId: t.id,
          branchId: branch2.id,
          name: 'Batch B',
          code: 'BB-001',
          capacity: 25,
          status: 'ACTIVE',
          startDate: new Date('2026-07-01'),
          endDate: new Date('2026-09-30'),
        },
      });

      // ── 9. Batch Schedules ────────────────────────────
      // Batch A: Mon / Wed / Fri 6:00 AM - 7:30 AM (Morning)
      for (const day of ['MONDAY', 'WEDNESDAY', 'FRIDAY'] as const) {
        await tx.batchSchedule.create({
          data: {
            batchId: batchA.id,
            dayOfWeek: day,
            startTime: '06:00',
            endTime: '07:30',
            room: 'Hall A',
          },
        });
      }

      // Batch B: Tue / Thu / Sat 6:00 PM - 7:30 PM (Evening)
      for (const day of ['TUESDAY', 'THURSDAY', 'SATURDAY'] as const) {
        await tx.batchSchedule.create({
          data: {
            batchId: batchB.id,
            dayOfWeek: day,
            startTime: '18:00',
            endTime: '19:30',
            room: 'Hall B',
          },
        });
      }

      return { t, branch1, branch2, batchA, batchB };
    }, { timeout: 60000 });

    this.logger.log(`Demo data seeded: Tenant "${tenant.t.name}" with ${users.length} users`);

    return {
      tenant: { id: tenant.t.id, name: tenant.t.name },
      users,
      branches: [
        { id: tenant.branch1.id, name: tenant.branch1.name },
        { id: tenant.branch2.id, name: tenant.branch2.name },
      ],
      batches: [
        { id: tenant.batchA.id, name: tenant.batchA.name },
        { id: tenant.batchB.id, name: tenant.batchB.name },
      ],
      schedules: 6,
    };
  }

  async resetDemo(): Promise<{ message: string }> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: 'kalai-arangam' },
    });
    if (!tenant) {
      throw new ConflictException('No demo data found to reset.');
    }

    // Delete in reverse dependency order
    await this.prisma.batchSchedule.deleteMany({
      where: { batch: { tenantId: tenant.id } },
    });
    await this.prisma.batch.deleteMany({ where: { tenantId: tenant.id } });
    await this.prisma.staffBranchMapping.deleteMany({ where: { tenantId: tenant.id } });
    await this.prisma.userBranch.deleteMany({
      where: { user: { tenantId: tenant.id } },
    });
    await this.prisma.userRoleMapping.deleteMany({ where: { tenantId: tenant.id } });
    await this.prisma.onboardingProgress.deleteMany({
      where: { user: { tenantId: tenant.id } },
    });
    await this.prisma.userProfile.deleteMany({
      where: { user: { tenantId: tenant.id } },
    });
    await this.prisma.user.deleteMany({ where: { tenantId: tenant.id } });
    await this.prisma.branch.deleteMany({ where: { tenantId: tenant.id } });
    await this.prisma.tenantModule.deleteMany({ where: { tenantId: tenant.id } });
    await this.prisma.tenantBrand.deleteMany({ where: { tenantId: tenant.id } });
    await this.prisma.tenant.delete({ where: { id: tenant.id } });

    this.logger.log('Demo data reset complete');
    return { message: 'Demo data reset successfully' };
  }

  async getStatus(): Promise<{ seeded: boolean; tenant?: { id: string; name: string } }> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: 'kalai-arangam' },
    });
    if (tenant) {
      const userCount = await this.prisma.user.count({
        where: { tenantId: tenant.id },
      });
      return { seeded: true, tenant: { id: tenant.id, name: tenant.name } };
    }
    return { seeded: false };
  }
}
