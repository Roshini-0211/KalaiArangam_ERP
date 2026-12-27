import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '@/database';
import { AuthenticatedUser } from '@/common/interfaces';

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);
  constructor(private readonly prisma: PrismaService) {}

  async summary(user: AuthenticatedUser) {
    const isSuperAdmin = user.role === UserRole.SUPER_ADMIN;
    const tenantFilter =
  isSuperAdmin || !user.tenantId
    ? {}
    : { tenantId: user.tenantId };
    let totalStudents: number, activeBranches: number, revenueMTD: number,
        pendingPayments: number, activeBatches: number, totalEnrollments: number;
    try {
      [totalStudents, activeBranches, revenueMTD, pendingPayments, activeBatches, totalEnrollments] = await this.prisma.$retryOnTimeout(() => Promise.all([
        this.prisma.student.count({ where: { ...tenantFilter, isActive: true } }),
        isSuperAdmin
          ? this.prisma.branch.count({ where: { isActive: true } })
          : this.prisma.branch.count({ where: { ...tenantFilter, isActive: true } }),
        this.monthlyRevenue(user),
        this.prisma.invoice.count({
          where: { ...tenantFilter, status: { in: ['SENT', 'OVERDUE', 'PARTIALLY_PAID'] } },
        }),
        this.prisma.batch.count({ where: { ...tenantFilter, status: 'ACTIVE' } }),
        this.prisma.enrollment.count({ where: { ...tenantFilter, status: 'ACTIVE' } }),
      ]));
    } catch (err) {
      this.logger.error(`Failed to fetch dashboard summary: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Unable to fetch dashboard summary at this time');
    }
   
    return {
      totalStudents,
      activeBranches,
      revenueMTD: revenueMTD ?? 0,
      pendingPayments,
      activeBatches,
      totalEnrollments,
    };
    
  }

  async metrics(user: AuthenticatedUser, branchId?: string) {
    const isSuperAdmin = user.role === UserRole.SUPER_ADMIN;
     const tenantFilter =
  isSuperAdmin || !user.tenantId
    ? {}
    : { tenantId: user.tenantId };

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - 7);

    const sessionFilter: Record<string, unknown> = {
      date: { gte: startOfWeek },
      ...(isSuperAdmin || !user.tenantId ? {} : { tenantId: user.tenantId }),
    };
    if (branchId) {
      sessionFilter.batch = { branchId };
    }

    const batchFilter: Record<string, unknown> = { ...tenantFilter, status: 'ACTIVE' };
    if (branchId) {
      batchFilter.branchId = branchId;
    }

    let newStudentsThisMonth: number, totalLeads: number, newLeadsThisMonth: number,
        convertedLeads: number, totalAttendance: number, presentAttendance: number,
        batchCapacity: { _sum: { capacity: number | null } | null; _avg: { enrolled: number | null } | null };
    try {
      [newStudentsThisMonth, totalLeads, newLeadsThisMonth, convertedLeads, totalAttendance, presentAttendance, batchCapacity] = await this.prisma.$retryOnTimeout(() => this.prisma.$transaction([
        this.prisma.student.count({
          where: { ...tenantFilter, joinedAt: { gte: startOfMonth } },
        }),
        this.prisma.lead.count({ where: tenantFilter }),
        this.prisma.lead.count({
          where: { ...tenantFilter, createdAt: { gte: startOfMonth } },
        }),
        this.prisma.lead.count({
          where: { ...tenantFilter, status: 'CONVERTED', convertedAt: { gte: startOfMonth } },
        }),
        this.prisma.studentAttendance.count({
          where: { session: sessionFilter },
        }),
        this.prisma.studentAttendance.count({
          where: {
            status: { in: ['PRESENT', 'LATE'] },
            session: sessionFilter,
          },
        }),
        this.prisma.batch.aggregate({
          where: batchFilter,
          _sum: { capacity: true },
          _avg: { enrolled: true },
        }),
      ]));
    } catch (err) {
      this.logger.error(`Failed to fetch dashboard metrics: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Unable to fetch dashboard metrics at this time');
    }

    const attendanceRate = totalAttendance > 0 ? Math.round((presentAttendance / totalAttendance) * 100) : 0;
    const conversionRate = totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 100) : 0;

    return {
      newStudentsThisMonth,
      totalLeads,
      newLeadsThisMonth,
      convertedLeads,
      conversionRate,
      attendanceRate,
      totalAttendanceRecords: totalAttendance,
      avgBatchUtilization: batchCapacity._avg?.enrolled
        ? Math.round((batchCapacity._avg.enrolled / (batchCapacity._sum?.capacity ?? 1)) * 100)
        : 0,
    };
    
  }

  async upcoming(user: AuthenticatedUser) {
    const isSuperAdmin = user.role === UserRole.SUPER_ADMIN;
    const tenantFilter =
      isSuperAdmin || !user.tenantId
        ? {}
        : { tenantId: user.tenantId };

    const now = new Date();
    const weekEnd = new Date(now);
    weekEnd.setDate(now.getDate() + 7);

    let sessions: any[], tasks: any[], followups: any[];
    try {
      [sessions, tasks, followups] = await this.prisma.$retryOnTimeout(() => Promise.all([
        this.prisma.classSession.findMany({
          where: {
            date: { gte: now, lte: weekEnd },
            batch: tenantFilter,
          },
          include: {
            batch: { select: { id: true, name: true } },
            attendanceSession: { select: { id: true } },
          },
          orderBy: { date: 'asc' },
          take: 10,
        }),
        this.prisma.task.findMany({
          where: {
            dueDate: { gte: now, lte: weekEnd },
            status: { in: ['PENDING', 'ACTIVE'] },
            ...tenantFilter,
          },
          include: {
            batch: { select: { id: true, name: true } },
          },
          orderBy: { dueDate: 'asc' },
          take: 10,
        }),
        this.prisma.lead.findMany({
          where: {
            nextFollowUp: { gte: now, lte: weekEnd },
            ...tenantFilter,
          },
          select: {
            id: true,
            name: true,
            phone: true,
            course: true,
            status: true,
            nextFollowUp: true,
          },
          orderBy: { nextFollowUp: 'asc' },
          take: 10,
        }),
      ]));
    } catch (err) {
      this.logger.error(`Failed to fetch upcoming items: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Unable to fetch upcoming dashboard items at this time');
    }

    return { sessions, tasks, followups };
  }

  async alerts(user: AuthenticatedUser) {
    const isSuperAdmin = user.role === UserRole.SUPER_ADMIN;
    const tenantFilter =
      isSuperAdmin || !user.tenantId
        ? {}
        : { tenantId: user.tenantId };
        const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 7);

    let overdueInvoices: any[], pendingFollowups: any[], overdueTasks: any[];
    try {
      [overdueInvoices, pendingFollowups, overdueTasks] = await this.prisma.$retryOnTimeout(() => Promise.all([
        this.prisma.invoice.findMany({
          where: {
            ...tenantFilter,
            status: { in: ['OVERDUE', 'SENT'] },
            dueDate: { lt: now },
          },
          include: {
            student: { select: { id: true, name: true, phone: true } },
          },
          orderBy: { dueDate: 'asc' },
          take: 10,
        }),
        this.prisma.lead.findMany({
          where: {
            ...tenantFilter,
            status: { notIn: ['CONVERTED', 'LOST'] },
            OR: [
              { nextFollowUp: { lte: now } },
              { nextFollowUp: null, createdAt: { lte: sevenDaysAgo } },
            ],
          },
          select: {
            id: true,
            name: true,
            phone: true,
            course: true,
            status: true,
            nextFollowUp: true,
            createdAt: true,
          },
          orderBy: { nextFollowUp: 'asc' },
          take: 10,
        }),
        this.prisma.task.findMany({
          where: {
            ...tenantFilter,
            dueDate: { lt: now },
            status: { in: ['PENDING', 'ACTIVE'] },
          },
          include: {
            batch: { select: { id: true, name: true } },
          },
          orderBy: { dueDate: 'asc' },
          take: 10,
        }),
      ]));
    } catch (err) {
      this.logger.error(`Failed to fetch alerts: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Unable to fetch dashboard alerts at this time');
    }

    return {
      overdueInvoices: overdueInvoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        totalAmount: inv.totalAmount,
        paidAmount: inv.paidAmount,
        dueDate: inv.dueDate,
        student: inv.student,
        status: inv.status,
      })),
      pendingFollowups,
      overdueTasks,
    };
  }

  private async resolveStudentId(user: AuthenticatedUser): Promise<string | null> {
    // Prefer Student.id === User.id (ensureStudentRecord pattern)
    let student = await this.prisma.student.findUnique({ where: { id: user.id } });
    if (student) return student.id;
    // Fallback: match by phone
    if (user.email) {
      student = await this.prisma.student.findFirst({ where: { email: user.email, tenantId: user.tenantId } });
      if (student) return student.id;
    }
    if ((user as any).phone) {
      student = await this.prisma.student.findFirst({ where: { phone: (user as any).phone, tenantId: user.tenantId } });
      if (student) return student.id;
    }
    return null;
  }

  async studentDashboard(user: AuthenticatedUser) {
    const now = new Date();
    const studentId = await this.resolveStudentId(user);
    if (!studentId) {
      return { enrolledCourses: 0, totalInvoices: 0, upcomingBills: [], overdueBills: [], paidBills: [], recentPayments: [], enrollments: [] };
    }
    const [enrollments, invoices, payments] = await Promise.all([
      this.prisma.enrollment.findMany({
        where: { studentId, status: 'ACTIVE' },
        include: {
          batch: { select: { id: true, name: true, course: { select: { id: true, name: true } } } },
          feePlan: { select: { id: true, name: true, totalAmount: true, currency: true } },
        },
      }),
      this.prisma.invoice.findMany({
        where: { studentId },
        orderBy: { dueDate: 'asc' },
        include: {
          student: { select: { id: true, name: true } },
          paymentOrders: {
            where: { status: 'SUCCESS' },
            select: { id: true, amount: true, createdAt: true },
          },
        },
      }),
      this.prisma.paymentOrder.findMany({
        where: { userId: user.id, status: 'SUCCESS' },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          invoice: { select: { id: true, invoiceNumber: true } },
        },
      }),
    ]);

    const mappedInvoices = invoices.map((inv) => {
      const totalAmount = Number(inv.totalAmount);
      const paidAmount = Number(inv.paidAmount);
      const dueAmount = Math.max(0, totalAmount - paidAmount);
      const dueDate = new Date(inv.dueDate);
      const isOverdue = inv.status !== 'PAID' && inv.status !== 'CANCELLED' && dueDate < now;
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        totalAmount,
        paidAmount,
        dueAmount,
        dueDate: inv.dueDate.toISOString(),
        status: isOverdue ? 'overdue' : inv.status === 'PAID' ? 'paid' : inv.status === 'PARTIALLY_PAID' ? 'partial' : 'pending',
      };
    });

    return {
      enrolledCourses: enrollments.length,
      totalInvoices: invoices.length,
      upcomingBills: mappedInvoices.filter((inv) => inv.status !== 'paid' && inv.status !== 'overdue'),
      overdueBills: mappedInvoices.filter((inv) => inv.status === 'overdue'),
      paidBills: mappedInvoices.filter((inv) => inv.status === 'paid'),
      recentPayments: payments.map((p) => ({
        id: p.id,
        amount: Number(p.amount),
        invoiceNumber: p.invoice?.invoiceNumber ?? '',
        createdAt: p.createdAt.toISOString(),
      })),
      enrollments: enrollments.map((e) => ({
        id: e.id,
        batchName: e.batch?.name ?? '',
        courseName: e.batch?.course?.name ?? '',
        feePlanName: e.feePlan?.name ?? '',
        feePlanAmount: e.feePlan ? Number(e.feePlan.totalAmount) : 0,
      })),
    };
  }

  async myCourses(user: AuthenticatedUser) {
    const now = new Date();
    const weekEnd = new Date(now);
    weekEnd.setDate(now.getDate() + 7);

    const studentId = await this.resolveStudentId(user);
    if (!studentId) {
      return { message: 'My courses retrieved successfully', data: { enrollments: [], invoices: [] } };
    }

    const enrollments = await this.prisma.enrollment.findMany({
      where: { studentId, status: 'ACTIVE' },
      include: {
        batch: {
          select: {
            id: true,
            name: true,
            course: { select: { id: true, name: true, code: true } },
          },
        },
        feePlan: { select: { id: true, name: true, totalAmount: true, currency: true } },
      },
    });

    const batchIds = enrollments.map((e) => e.batchId);
    const upcomingSessions = await this.prisma.classSession.findMany({
      where: {
        batchId: { in: batchIds },
        date: { gte: now, lte: weekEnd },
        status: 'SCHEDULED',
      },
      orderBy: { date: 'asc' },
      include: {
        batch: { select: { id: true, name: true } },
      },
    });

    const invoices = await this.prisma.invoice.findMany({
      where: { studentId },
      orderBy: { dueDate: 'asc' },
      select: {
        id: true,
        invoiceNumber: true,
        totalAmount: true,
        paidAmount: true,
        dueDate: true,
        status: true,
      },
    });

    const mappedEnrollments = enrollments.map((e) => {
      const fee = e.feePlan ? Number(e.feePlan.totalAmount) : 0;
      const sessionsForBatch = upcomingSessions.filter((s) => s.batchId === e.batchId);
      return {
        id: e.id,
        batchId: e.batchId,
        batchName: e.batch.name ?? '',
        courseId: e.batch.course?.id ?? '',
        courseName: e.batch.course?.name ?? '',
        courseCode: e.batch.course?.code ?? '',
        feePlanId: e.feePlan?.id ?? null,
        feePlanName: e.feePlan?.name ?? null,
        feePlanAmount: fee,
        currency: e.feePlan?.currency ?? 'INR',
        upcomingSessions: sessionsForBatch.map((s) => ({
          id: s.id,
          date: s.date.toISOString(),
          startTime: s.startTime,
          endTime: s.endTime,
          topic: s.topic,
        })),
      };
    });

    const mappedInvoices = invoices.map((inv) => {
      const isOverdue = inv.status !== 'PAID' && inv.status !== 'CANCELLED' && new Date(inv.dueDate) < now;
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        totalAmount: Number(inv.totalAmount),
        paidAmount: Number(inv.paidAmount),
        dueAmount: Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount)),
        dueDate: inv.dueDate.toISOString(),
        status: inv.status,
        isOverdue,
      };
    });

    return {
      message: 'My courses retrieved successfully',
      data: {
        enrollments: mappedEnrollments,
        invoices: mappedInvoices,
      },
    };
  }

  private async monthlyRevenue(user: AuthenticatedUser) {
    const isSuperAdmin = user.role === UserRole.SUPER_ADMIN;
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

     const result = await this.prisma.invoice.aggregate({
    where: {
      ...(isSuperAdmin || !user.tenantId
        ? {}
        : { tenantId: user.tenantId }),
      status: 'PAID',
      paidAt: { gte: startOfMonth },
    },
    _sum: { totalAmount: true },
  });

    return Number(result._sum.totalAmount ?? 0);
  }
}
