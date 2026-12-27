import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '@/common/decorators';
import { RolesGuard } from '@/common/guards';
import { CurrentUser } from '@/common/decorators';
import { AuthenticatedUser } from '@/common/interfaces';
import { RbacService } from './rbac.service';
import {
  AssignUserRoleDto,
  CreatePermissionDto,
  CreateStaffDto,
  QueryPaginationDto,
  QueryStaffDto,
  UpdatePermissionDto,
  UpdateRolePermissionsDto,
  UpdateUserRoleDto,
  UpdateUserStatusDto,
} from './dto/rbac.dto';

@ApiTags('rbac')
@ApiBearerAuth()
@Controller('rbac')
export class RbacController {
  constructor(private readonly rbacService: RbacService) { }

  // ── Permissions ──────────────────────────────────────────────

  @Get('permissions')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(RolesGuard)
  listPermissions() {
    return this.rbacService.listPermissions();
  }

  @Post('permissions')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(RolesGuard)
  createPermission(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePermissionDto) {
    return this.rbacService.createPermission(user, dto);
  }

  @Put('permissions/:id')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(RolesGuard)
  updatePermission(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePermissionDto) {
    return this.rbacService.updatePermission(user, id, dto);
  }

  @Delete('permissions/:id')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(RolesGuard)
  deletePermission(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.rbacService.deletePermission(user, id);
  }

  // ── Role Permissions ─────────────────────────────────────────

  @Get('roles')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(RolesGuard)
  listRoles() {
    return this.rbacService.listRoles();
  }

  @Put('roles/:role')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(RolesGuard)
  updateRolePermissions(@CurrentUser() user: AuthenticatedUser, @Param('role') role: UserRole, @Body() dto: UpdateRolePermissionsDto) {
    return this.rbacService.updateRolePermissions(user, role, dto);
  }

  // ── User Role Assignments ────────────────────────────────────

  @Get('user-roles')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER)
  @UseGuards(RolesGuard)
  listUserRoles(@CurrentUser() user: AuthenticatedUser) {
    return this.rbacService.listUserRoles(user);
  }

  @Post('user-roles')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER)
  @UseGuards(RolesGuard)
  assignUserRole(@CurrentUser() currentUser: AuthenticatedUser, @Body() dto: AssignUserRoleDto) {
    return this.rbacService.assignUserRole(currentUser, dto);
  }

  @Delete('user-roles/:id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER)
  @UseGuards(RolesGuard)
  removeUserRole(@CurrentUser() currentUser: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.rbacService.removeUserRole(currentUser, id);
  }

  // ── User Management ──────────────────────────────────────────

  @Get('users')
  listUsers(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryPaginationDto
  ) {
    return this.rbacService.listUsers(user, query.page, query.pageSize);
  }

  @Get('tenant-users')
  @Roles(UserRole.OWNER, UserRole.SUPER_ADMIN, UserRole.BRANCH_MANAGER)
  @UseGuards(RolesGuard)
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'role', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  listTenantUsers(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryStaffDto & { status?: string },
  ) {
    return this.rbacService.listTenantUsers(user, query);
  }

  @Get('staff')
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'branchId', required: false, type: String })
  @ApiQuery({ name: 'role', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  listStaff(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryStaffDto,
  ) {
    return this.rbacService.listStaff(user, query);
  }

  @Post('users/staff')
  createStaff(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateStaffDto) {
    return this.rbacService.createStaff(user, dto);
  }

  @Delete('users/:userId/branches/:branchId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.BRANCH_MANAGER)
  @UseGuards(RolesGuard)
  removeUserBranch(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
  ) {
    return this.rbacService.removeUserBranch(currentUser, userId, branchId);
  }

  @Get('users/:id')
  getUser(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rbacService.getUser(currentUser, id);
  }

  @Put('users/:id/status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.BRANCH_MANAGER)
  @UseGuards(RolesGuard)
  updateUserStatus(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.rbacService.updateUserStatus(currentUser, id, dto);
  }

  @Put('users/:id/role')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.BRANCH_MANAGER)
  @UseGuards(RolesGuard)
  updateUserRole(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRoleDto,
  ) {
    return this.rbacService.updateUserRole(currentUser, id, dto);
  }

  // ── Tenant Management (Super Admin only) ────────────────────

  @Get('tenants')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(RolesGuard)
  listTenants(@Query() query: QueryPaginationDto) {
    return this.rbacService.listTenants(query.page, query.pageSize);
  }

  @Get('tenants/:id')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(RolesGuard)
  getTenant(@Param('id', ParseUUIDPipe) id: string) {
    return this.rbacService.getTenant(id);
  }
}
