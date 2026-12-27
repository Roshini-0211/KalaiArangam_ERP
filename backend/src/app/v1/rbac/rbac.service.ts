import { Injectable, NotFoundException, ConflictException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole, UserStatus } from '@prisma/client';
import { PrismaService } from '@/database';
import { AuditService } from '@/app/v1/security/audit.service';
import { AuthenticatedUser } from '@/common/interfaces';
import { paginate, paginationArgs } from '@/common/utils';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { env } from '@/config';
import {
  CreatePermissionDto,
  CreateStaffDto,
  UpdatePermissionDto,
  UpdateRolePermissionsDto,
  AssignUserRoleDto,
  UpdateUserStatusDto,
  UpdateUserRoleDto,
  QueryStaffDto,
} from './dto/rbac.dto';

@Injectable()
export class RbacService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) { }

  // ── Permissions ──────────────────────────────────────────────

  async listPermissions() {
    const permissions = await this.prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { action: 'asc' }] });
    return { message: 'Permissions fetched successfully', data: permissions };
  }

  async createPermission(user: AuthenticatedUser, dto: CreatePermissionDto) {
    const existing = await this.prisma.permission.findUnique({
      where: { module_action: { module: dto.module, action: dto.action } },
    });
    if (existing) throw new ConflictException(`Permission "${dto.module}:${dto.action}" already exists`);

    const permission = await this.prisma.permission.create({ data: dto });
    
    await this.audit.log({
      userId: user.id,
      tenantId: user.tenantId ?? undefined,
      action: 'PERMISSION_CHANGE',
      entity: 'Permission',
      entityId: permission.id,
      oldValues: undefined,
      newValues: { module: dto.module, action: dto.action, description: dto.description },
    });

    return { message: 'Permission created successfully', data: permission };
  }

  async updatePermission(user: AuthenticatedUser, id: string, dto: UpdatePermissionDto) {
    const existing = await this.prisma.permission.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Permission not found');

    if (dto.module && dto.action) {
      const dup = await this.prisma.permission.findUnique({
        where: { module_action: { module: dto.module, action: dto.action } },
      });
      if (dup && dup.id !== id) throw new ConflictException('Another permission with this module+action already exists');
    }

    const permission = await this.prisma.permission.update({ where: { id }, data: dto });
    
    await this.audit.log({
      userId: user.id,
      tenantId: user.tenantId ?? undefined,
      action: 'PERMISSION_CHANGE',
      entity: 'Permission',
      entityId: permission.id,
      oldValues: { module: existing.module, action: existing.action, description: existing.description },
      newValues: { module: permission.module, action: permission.action, description: permission.description },
    });

    return { message: 'Permission updated successfully', data: permission };
  }

  async deletePermission(user: AuthenticatedUser, id: string) {
    const existing = await this.prisma.permission.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Permission not found');

    await this.prisma.permission.delete({ where: { id } });
    
    await this.audit.log({
      userId: user.id,
      tenantId: user.tenantId ?? undefined,
      action: 'PERMISSION_CHANGE',
      entity: 'Permission',
      entityId: id,
      oldValues: { module: existing.module, action: existing.action, description: existing.description },
      newValues: undefined,
    });

    return { message: 'Permission deleted successfully', data: null };
  }

  // ── Role Permissions ─────────────────────────────────────────

  async listRoles() {
    const roles = await this.prisma.rolePermission.findMany({
      include: { permission: true },
      orderBy: { role: 'asc' },
    });

    const grouped: Record<string, { role: string; permissions: { id: string; module: string; action: string; description: string | null }[] }> = {};
    for (const rp of roles) {
      if (!grouped[rp.role]) {
        grouped[rp.role] = { role: rp.role, permissions: [] };
      }
      grouped[rp.role].permissions.push(rp.permission);
    }

    return { message: 'Roles fetched successfully', data: Object.values(grouped) };
  }

  async updateRolePermissions(user: AuthenticatedUser, role: UserRole, dto: UpdateRolePermissionsDto) {
    if (!Object.values(UserRole).includes(role)) {
      throw new BadRequestException(`Invalid role: ${role}`);
    }

    const permissions = await this.prisma.permission.findMany({
      where: { id: { in: dto.permissionIds } },
    });
    if (permissions.length !== dto.permissionIds.length) {
      throw new NotFoundException('One or more permissions not found');
    }

    const oldPermissions = await this.prisma.rolePermission.findMany({
      where: { role },
      include: { permission: true }
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { role } });
      if (dto.permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: dto.permissionIds.map((permissionId) => ({ role, permissionId })),
        });
      }
    });

    const updated = await this.prisma.rolePermission.findMany({
      where: { role },
      include: { permission: true },
    });

    await this.audit.log({
      userId: user.id,
      tenantId: user.tenantId ?? undefined,
      action: 'PERMISSION_CHANGE',
      entity: 'RolePermission',
      entityId: role,
      oldValues: { permissions: oldPermissions.map(p => p.permission.action) },
      newValues: { permissions: updated.map(p => p.permission.action) },
    });

    return {
      message: 'Role permissions updated successfully',
      data: { role, permissions: updated.map((rp) => rp.permission) },
    };
  }

  // ── User Role Assignments ────────────────────────────────────

  async listUserRoles(currentUser: AuthenticatedUser) {
    const mappings = await this.prisma.userRoleMapping.findMany({
      where: { tenantId: currentUser.tenantId },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
      },
      orderBy: { grantedAt: 'desc' },
    });
    return { message: 'User role assignments fetched successfully', data: mappings };
  }

  async assignUserRole(currentUser: AuthenticatedUser, dto: AssignUserRoleDto) {
    const user = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException('User not found');

    if (currentUser.role !== 'SUPER_ADMIN' && user.tenantId !== currentUser.tenantId) {
      throw new ForbiddenException('You cannot assign roles to users outside your organization');
    }

    if (dto.role === 'SUPER_ADMIN' && currentUser.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only platform admins can assign SUPER_ADMIN role');
    }

    const existing = await this.prisma.userRoleMapping.findUnique({
      where: { userId_role_tenantId: { userId: dto.userId, role: dto.role, tenantId: user.tenantId ?? '' } },
    });
    if (existing) throw new ConflictException('User already has this role assigned');

    const mapping = await this.prisma.userRoleMapping.create({
      data: {
        userId: dto.userId,
        role: dto.role,
        tenantId: user.tenantId,
      },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
      },
    });
    return { message: 'Role assigned successfully', data: mapping };
  }

  async removeUserRole(currentUser: AuthenticatedUser, id: string) {
    const existing = await this.prisma.userRoleMapping.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Role assignment not found');

    if (currentUser.role !== 'SUPER_ADMIN' && existing.tenantId !== currentUser.tenantId) {
      throw new ForbiddenException('You cannot remove roles for users outside your organization');
    }

    await this.prisma.userRoleMapping.delete({ where: { id } });
    return { message: 'Role assignment removed successfully', data: null };
  }

  // ── User Management ──────────────────────────────────────────

  async listUsers(currentUser: AuthenticatedUser, page = 1, pageSize = 10) {
    const skip = (page - 1) * pageSize;
    const raw = await this.prisma.user.findMany({
      where: { tenantId: currentUser.tenantId },
      skip,
      take: pageSize,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        role: true,
        status: true,
        verifiedAt: true,
        tenantId: true,
        createdAt: true,
        lastLoginAt: true,
      },
    });
    const total = await this.prisma.user.count({
      where: { tenantId: currentUser.tenantId },
    });
    const users = raw.map((u) => ({ ...u, emailVerified: u.verifiedAt !== null }));

    return {
      message: 'Users fetched successfully',
      data: { data: users, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } },
    };
  }

  async listStaff(user: AuthenticatedUser, query: QueryStaffDto) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const { skip, take, page, pageSize } = paginationArgs(query.page, query.pageSize);
    const staffRoles: UserRole[] = [UserRole.STAFF, UserRole.BRANCH_MANAGER];

    const where: Record<string, unknown> = {
      tenantId: user.tenantId,
      role: { in: staffRoles },
    };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.role) {
      where.role = query.role as UserRole;
    }

    if (query.branchId) {
      where.staffMappings = {
        some: {
          branchId: query.branchId,
        },
      };
    }

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { name: 'asc' },
        select: {
          id: true,
          email: true,
          name: true,
          phone: true,
          role: true,
          status: true,
          verifiedAt: true,
          avatarUrl: true,
          createdAt: true,
          lastLoginAt: true,
          staffMappings: {
            select: {
              branchId: true,
              isPrimary: true,
              branch: { select: { id: true, name: true } },
            },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    const users = data.map((u) => ({
      ...u,
      emailVerified: u.verifiedAt !== null,
      branches: u.staffMappings.map((m) => m.branch).filter(Boolean),
      primaryBranch: u.staffMappings.find((m) => m.isPrimary)?.branch ?? null,
    }));

    return paginate(users, total, page, pageSize);
  }

  async listTenantUsers(user: AuthenticatedUser, query: QueryStaffDto & { status?: string }) {
    if (!user.tenantId) {
      throw new NotFoundException('Tenant not found');
    }

    const { skip, take, page, pageSize } = paginationArgs(query.page, query.pageSize);

    const where: Record<string, unknown> = {
      tenantId: user.tenantId,
    };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.role) {
      where.role = query.role as UserRole;
    }

    if (query.status) {
      where.status = query.status as UserStatus;
    }

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          name: true,
          phone: true,
          role: true,
          status: true,
          verifiedAt: true,
          avatarUrl: true,
          tenantId: true,
          createdAt: true,
          lastLoginAt: true,
          staffMappings: {
            select: {
              branchId: true,
              isPrimary: true,
              branch: { select: { id: true, name: true } },
            },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    const users = data.map((u) => ({
      ...u,
      emailVerified: u.verifiedAt !== null,
      branches: u.staffMappings.map((m) => m.branch).filter(Boolean),
      primaryBranch: u.staffMappings.find((m) => m.isPrimary)?.branch ?? null,
    }));

    return paginate(users, total, page, pageSize);
  }

  async getUser(currentUser: AuthenticatedUser, id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        role: true,
        status: true,
        verifiedAt: true,
        avatarUrl: true,
        tenantId: true,
        createdAt: true,
        updatedAt: true,
        lastLoginAt: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');

    if (currentUser.role !== 'SUPER_ADMIN' && user.tenantId !== currentUser.tenantId) {
      throw new ForbiddenException('You cannot access users outside your organization');
    }

    const userRoleMappings = await this.prisma.userRoleMapping.findMany({
      where: { userId: id },
      include: { tenant: { select: { name: true } } },
    });

    const data = { ...user, emailVerified: user.verifiedAt !== null, userRoleMappings };
    return { message: 'User fetched successfully', data };
  }

  async updateUserStatus(currentUser: AuthenticatedUser, id: string, dto: UpdateUserStatusDto) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');

    if (currentUser.role !== 'SUPER_ADMIN' && user.tenantId !== currentUser.tenantId) {
      throw new ForbiddenException('You cannot update users outside your organization');
    }

    const oldStatus = user.status;
    const raw = await this.prisma.user.update({
      where: { id },
      data: { status: dto.status },
      select: { id: true, name: true, email: true, role: true, status: true, verifiedAt: true, updatedAt: true },
    });
    const updated = { ...raw, emailVerified: raw.verifiedAt !== null };

    await this.audit.log({
      userId: id,
      tenantId: user.tenantId ?? undefined,
      action: 'STATUS_CHANGE',
      entity: 'User',
      entityId: id,
      oldValues: { status: oldStatus },
      newValues: { status: dto.status },
    });

    return { message: `User status updated to ${dto.status}`, data: updated };
  }

  async updateUserRole(currentUser: AuthenticatedUser, id: string, dto: UpdateUserRoleDto) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');

    if (currentUser.role !== 'SUPER_ADMIN' && user.tenantId !== currentUser.tenantId) {
      throw new ForbiddenException('You cannot update users outside your organization');
    }

    if (dto.role === 'SUPER_ADMIN' && currentUser.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only platform admins can assign SUPER_ADMIN role');
    }

    const oldRole = user.role;
    const raw = await this.prisma.user.update({
      where: { id },
      data: { role: dto.role },
      select: { id: true, name: true, email: true, role: true, status: true, verifiedAt: true, updatedAt: true },
    });
    const data = { ...raw, emailVerified: raw.verifiedAt !== null };

    await this.audit.log({
      userId: id,
      tenantId: user.tenantId ?? undefined,
      action: 'ROLE_CHANGE',
      entity: 'User',
      entityId: id,
      oldValues: { role: oldRole },
      newValues: { role: dto.role },
    });

    return { message: `User role updated to ${dto.role}`, data };
  }

  async createStaff(user: AuthenticatedUser, dto: CreateStaffDto) {
    if (!user.tenantId) throw new NotFoundException('Tenant not found');

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          ...(dto.email ? [{ email: dto.email }] : []),
          { phone: dto.phone },
        ],
      },
    });
    if (existing) throw new ConflictException('A user with this phone or email already exists');

    const defaultPassword = randomBytes(8).toString('hex');
    const passwordHash = await bcrypt.hash(defaultPassword, 10);
    const verificationToken = randomBytes(32).toString('hex');

    const newUser = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          tenantId: user.tenantId,
          email: dto.email || `${dto.phone}@staff.local`,
          passwordHash,
          name: dto.name,
          phone: dto.phone,
          role: UserRole.STAFF,
          status: UserStatus.PENDING,
          verificationToken,
          verificationTokenExpiresAt: new Date(Date.now() + 86400000 * 7),
          passwordSet: false,
        },
      });

      if (dto.branchId) {
        await tx.userBranch.create({
          data: { userId: created.id, branchId: dto.branchId, isPrimary: true },
        });
        await tx.staffBranchMapping.create({
          data: { userId: created.id, branchId: dto.branchId, tenantId: user.tenantId, isPrimary: true },
        });
      }

      return created;
    });

    const inviteLink = `${env.APP_URL || 'http://localhost:3000'}/auth/set-password?token=${verificationToken}`;

    return {
      message: 'Staff created successfully',
      data: {
        userId: newUser.id,
        name: newUser.name,
        email: newUser.email,
        phone: newUser.phone,
        status: newUser.status,
        inviteLink,
      },
    };
  }

  async removeUserBranch(currentUser: AuthenticatedUser, userId: string, branchId: string) {
    const targetUser = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!targetUser) throw new NotFoundException('User not found');

    if (currentUser.role !== 'SUPER_ADMIN' && targetUser.tenantId !== currentUser.tenantId) {
      throw new ForbiddenException('You cannot manage users outside your organization');
    }

    const userBranch = await this.prisma.userBranch.findUnique({
      where: { userId_branchId: { userId, branchId } },
    });
    if (!userBranch) throw new NotFoundException('User-Branch link not found');

    await this.prisma.userBranch.delete({
      where: { userId_branchId: { userId, branchId } },
    });

    await this.prisma.staffBranchMapping.deleteMany({
      where: { userId, branchId },
    });

    return { message: 'User unlinked from branch successfully' };
  }

  // ── Tenant Management (Super Admin) ──────────────────────────

  async listTenants(page = 1, pageSize = 10) {
    const skip = (page - 1) * pageSize;
    const [tenants, total] = await Promise.all([
      this.prisma.tenant.findMany({
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { users: true, branches: true } },
          subscriptions: {
            where: { status: { in: ['TRIAL', 'ACTIVE'] } },
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: { plan: { select: { name: true, slug: true } } },
          },
        },
      }),
      this.prisma.tenant.count(),
    ]);

    const data = tenants.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      industry: t.industry,
      status: t.status,
      logoUrl: t.logoUrl,
      createdAt: t.createdAt,
      userCount: t._count.users,
      branchCount: t._count.branches,
      subscription: t.subscriptions[0] ?? null,
    }));

    return {
      message: 'Tenants fetched successfully',
      data: { data, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } },
    };
  }

  async getTenant(id: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        brand: true,
        _count: { select: { users: true, branches: true, accessRequests: true } },
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            plan: { select: { name: true, slug: true, price: true, interval: true, trialDays: true } },
            invoices: { orderBy: { createdAt: 'desc' }, take: 5 },
          },
        },
      },
    });

    if (!tenant) throw new NotFoundException('Tenant not found');

    return {
      message: 'Tenant fetched successfully',
      data: {
        ...tenant,
        userCount: tenant._count.users,
        branchCount: tenant._count.branches,
        accessRequestCount: tenant._count.accessRequests,
        subscription: tenant.subscriptions[0] ?? null,
        brand: tenant.brand,
      },
    };
  }
}
