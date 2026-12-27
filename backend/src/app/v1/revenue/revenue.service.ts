import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '@/database';
import { AuthenticatedUser } from '@/common/interfaces';
import { RevenueQueryDto, RevenueGroupBy } from './revenue.dto';

@Injectable()
export class RevenueService {
  private readonly logger = new Logger(RevenueService.name);

  constructor(private readonly prisma: PrismaService) {}

  private getTenantFilter(user: AuthenticatedUser) {
    return user.role === UserRole.SUPER_ADMIN || !user.tenantId
      ? {}
      : { tenantId: user.tenantId };
  }

  private tenantWhere(user: AuthenticatedUser): string {
    return user.role === UserRole.SUPER_ADMIN || !user.tenantId
      ? 'TRUE'
      : `rl.tenant_id = '${user.tenantId}'::uuid`;
  }

  private dateWhere(startDate?: string, endDate?: string, column = 'transaction_date'): string {
    const parts: string[] = [];
    if (startDate) parts.push(`${column} >= '${startDate}'`);
    if (endDate) parts.push(`${column} <= '${endDate}'`);
    return parts.length ? `AND ${parts.join(' AND ')}` : '';
  }

  async getDashboard(user: AuthenticatedUser, query: RevenueQueryDto) {
    const tenantCond = this.tenantWhere(user);
    const dateClause = this.dateWhere(query.startDate, query.endDate, 'rl.transaction_date');
    const branchClause = query.branchId ? `AND rl.branch_id = '${query.branchId}'::uuid` : '';

    const now = new Date();
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

    try {
      const [totalRevResult, mrrResult, pendingResult, overdueResult, statusCounts, byTypeResult, byBranchResult, trendResult] =
        await this.prisma.$retryOnTimeout(() => Promise.all([
          this.prisma.$queryRawUnsafe<Array<{ total: string }>>(`
            SELECT COALESCE(SUM(rl.net_amount), 0) AS total
            FROM revenue_ledger rl
            WHERE ${tenantCond} ${dateClause} ${branchClause}
          `),
          this.prisma.$queryRawUnsafe<Array<{ total: string }>>(`
            SELECT COALESCE(SUM(rl.net_amount), 0) AS total
            FROM revenue_ledger rl
            WHERE ${tenantCond}
              AND rl.transaction_date >= '${monthStart}'::date
              AND rl.payment_type IN ('STUDENT_FEE', 'INSTALLMENT', 'TENANT_SUBSCRIPTION')
          `),
          this.prisma.$queryRawUnsafe<Array<{ total_amount: string; paid_amount: string; count: bigint }>>(`
            SELECT COALESCE(SUM(i.total_amount), 0) AS total_amount,
                   COALESCE(SUM(i.paid_amount), 0) AS paid_amount,
                   COUNT(*) AS count
            FROM invoices i
            WHERE i.tenant_id = COALESCE(${
              user.role === UserRole.SUPER_ADMIN ? 'NULL' : `'${user.tenantId}'`
            }::uuid, i.tenant_id)
              AND i.status IN ('SENT', 'OVERDUE', 'PARTIALLY_PAID')
              ${query.branchId ? `AND i.branch_id = '${query.branchId}'::uuid` : ''}
          `),
          this.prisma.$queryRawUnsafe<Array<{ total_amount: string; paid_amount: string; count: bigint }>>(`
            SELECT COALESCE(SUM(i.total_amount), 0) AS total_amount,
                   COALESCE(SUM(i.paid_amount), 0) AS paid_amount,
                   COUNT(*) AS count
            FROM invoices i
            WHERE i.tenant_id = COALESCE(${
              user.role === UserRole.SUPER_ADMIN ? 'NULL' : `'${user.tenantId}'`
            }::uuid, i.tenant_id)
              AND i.status = 'OVERDUE'
              ${query.branchId ? `AND i.branch_id = '${query.branchId}'::uuid` : ''}
          `),
          this.prisma.$queryRawUnsafe<Array<{ status: string; count: bigint; amount: string }>>(`
            SELECT po.status, COUNT(*) AS count, COALESCE(SUM(po.amount), 0) AS amount
            FROM payment_orders po
            WHERE ${tenantCond.replace('rl.', 'po.')}
              ${this.dateWhere(query.startDate, query.endDate, 'po.created_at')}
              ${query.branchId ? `AND po.branch_id = '${query.branchId}'::uuid` : ''}
            GROUP BY po.status
          `),
          this.prisma.$queryRawUnsafe<Array<{
            payment_type: string; net_amount: string; amount: string;
            refund_amount: string; count: bigint
          }>>(`
            SELECT rl.payment_type,
                   COALESCE(SUM(rl.net_amount), 0) AS net_amount,
                   COALESCE(SUM(rl.amount), 0) AS amount,
                   COALESCE(SUM(rl.refund_amount), 0) AS refund_amount,
                   COUNT(*) AS count
            FROM revenue_ledger rl
            WHERE ${tenantCond} ${dateClause} ${branchClause}
            GROUP BY rl.payment_type
          `),
          this.prisma.$queryRawUnsafe<Array<{
            branch_id: string | null; net_amount: string; amount: string; count: bigint
          }>>(`
            SELECT rl.branch_id,
                   COALESCE(SUM(rl.net_amount), 0) AS net_amount,
                   COALESCE(SUM(rl.amount), 0) AS amount,
                   COUNT(*) AS count
            FROM revenue_ledger rl
            WHERE ${tenantCond} ${dateClause} ${branchClause}
            GROUP BY rl.branch_id
          `),
          this.getRevenueTrendRaw(user, query),
        ]));

      const totalRevenue = Number(totalRevResult[0]?.total ?? 0);
      const mrr = Number(mrrResult[0]?.total ?? 0);
      const pending = pendingResult[0] ?? { total_amount: '0', paid_amount: '0', count: 0n };
      const overdue = overdueResult[0] ?? { total_amount: '0', paid_amount: '0', count: 0n };

      const byType = byTypeResult.map((r: any) => ({
        paymentType: r.payment_type,
        totalRevenue: Number(r.net_amount),
        grossAmount: Number(r.amount),
        refundAmount: Number(r.refund_amount),
        transactionCount: Number(r.count),
      }));

      const branchIds = byBranchResult.map((r: any) => r.branch_id).filter(Boolean);
      const branches = branchIds.length
        ? await this.prisma.branch.findMany({
            where: { id: { in: branchIds } },
            select: { id: true, name: true },
          })
        : [];
      const branchMap = new Map(branches.map((b) => [b.id, b.name]));

      const byBranch = byBranchResult.map((r: any) => ({
        branchId: r.branch_id,
        branchName: r.branch_id ? branchMap.get(r.branch_id) ?? 'Unknown' : 'Unassigned',
        totalRevenue: Number(r.net_amount),
        grossAmount: Number(r.amount),
        transactionCount: Number(r.count),
      }));

      return {
        totalRevenue,
        mrr,
        pendingDues: {
          totalAmount: Number(pending.total_amount),
          paidAmount: Number(pending.paid_amount),
          pendingAmount: Number(pending.total_amount) - Number(pending.paid_amount),
          invoiceCount: Number(pending.count),
        },
        overdueCollections: {
          totalAmount: Number(overdue.total_amount),
          paidAmount: Number(overdue.paid_amount),
          overdueAmount: Number(overdue.total_amount) - Number(overdue.paid_amount),
          invoiceCount: Number(overdue.count),
        },
        paymentStatusBreakdown: statusCounts.map((s: any) => ({
          status: s.status,
          count: Number(s.count),
          totalAmount: Number(s.amount),
        })),
        revenueByType: byType,
        revenueByBranch: byBranch,
        revenueTrend: trendResult,
      };
    } catch (err) {
      this.logger.error(`Failed to fetch revenue dashboard: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Unable to fetch revenue dashboard at this time');
    }
  }

  async getRevenueByBranch(user: AuthenticatedUser, query: RevenueQueryDto) {
    const tenantCond = this.tenantWhere(user);
    const dateClause = this.dateWhere(query.startDate, query.endDate, 'rl.transaction_date');
    const branchClause = query.branchId ? `AND rl.branch_id = '${query.branchId}'::uuid` : '';

    try {
      const result = await this.prisma.$retryOnTimeout(() =>
        this.prisma.$queryRawUnsafe<Array<{
          branch_id: string | null; net_amount: string; amount: string;
          refund_amount: string; avg_amount: string; count: bigint
        }>>(`
          SELECT rl.branch_id,
                 COALESCE(SUM(rl.net_amount), 0) AS net_amount,
                 COALESCE(SUM(rl.amount), 0) AS amount,
                 COALESCE(SUM(rl.refund_amount), 0) AS refund_amount,
                 COALESCE(AVG(rl.net_amount), 0) AS avg_amount,
                 COUNT(*) AS count
          FROM revenue_ledger rl
          WHERE ${tenantCond} ${dateClause} ${branchClause}
          GROUP BY rl.branch_id
          ORDER BY net_amount DESC
        `),
      );

      const branchIds = result.map((r) => r.branch_id).filter(Boolean) as string[];
      const branches = branchIds.length
        ? await this.prisma.branch.findMany({
            where: { id: { in: branchIds } },
            select: { id: true, name: true, code: true },
          })
        : [];
      const branchMap = new Map(branches.map((b) => [b.id, b]));

      return result.map((r) => ({
        branchId: r.branch_id,
        branchName: r.branch_id ? branchMap.get(r.branch_id)?.name ?? 'Unknown' : 'Unassigned',
        branchCode: r.branch_id ? branchMap.get(r.branch_id)?.code ?? '' : '',
        totalRevenue: Number(r.net_amount),
        grossAmount: Number(r.amount),
        refundAmount: Number(r.refund_amount),
        averageTransaction: Math.round(Number(r.avg_amount) * 100) / 100,
        transactionCount: Number(r.count),
      }));
    } catch (err) {
      this.logger.error(`Failed to fetch revenue by branch: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Unable to fetch revenue by branch at this time');
    }
  }

  async getRevenueByType(user: AuthenticatedUser, query: RevenueQueryDto) {
    const tenantCond = this.tenantWhere(user);
    const dateClause = this.dateWhere(query.startDate, query.endDate, 'rl.transaction_date');
    const branchClause = query.branchId ? `AND rl.branch_id = '${query.branchId}'::uuid` : '';

    try {
      const result = await this.prisma.$retryOnTimeout(() =>
        this.prisma.$queryRawUnsafe<Array<{
          payment_type: string; net_amount: string; amount: string;
          refund_amount: string; avg_amount: string; count: bigint
        }>>(`
          SELECT rl.payment_type,
                 COALESCE(SUM(rl.net_amount), 0) AS net_amount,
                 COALESCE(SUM(rl.amount), 0) AS amount,
                 COALESCE(SUM(rl.refund_amount), 0) AS refund_amount,
                 COALESCE(AVG(rl.net_amount), 0) AS avg_amount,
                 COUNT(*) AS count
          FROM revenue_ledger rl
          WHERE ${tenantCond} ${dateClause} ${branchClause}
          GROUP BY rl.payment_type
          ORDER BY net_amount DESC
        `),
      );

      const total = result.reduce((sum, r) => sum + Number(r.net_amount), 0);

      return result.map((r) => ({
        paymentType: r.payment_type,
        totalRevenue: Number(r.net_amount),
        grossAmount: Number(r.amount),
        refundAmount: Number(r.refund_amount),
        averageTransaction: Math.round(Number(r.avg_amount) * 100) / 100,
        transactionCount: Number(r.count),
        percentage: total > 0 ? Math.round((Number(r.net_amount) / total) * 100) : 0,
      }));
    } catch (err) {
      this.logger.error(`Failed to fetch revenue by type: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Unable to fetch revenue by type at this time');
    }
  }

  async getRevenueTrend(user: AuthenticatedUser, query: RevenueQueryDto) {
    try {
      return await this.getRevenueTrendRaw(user, query);
    } catch (err) {
      this.logger.error(`Failed to fetch revenue trend: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Unable to fetch revenue trend at this time');
    }
  }

  private async getRevenueTrendRaw(user: AuthenticatedUser, query: RevenueQueryDto) {
    const tenantCond = this.tenantWhere(user);
    const dateClause = this.dateWhere(query.startDate, query.endDate, 'rl.transaction_date');
    const groupBy = query.groupBy ?? RevenueGroupBy.MONTH;
    const branchClause = query.branchId ? `AND rl.branch_id = '${query.branchId}'::uuid` : '';

    let trunc: string;
    switch (groupBy) {
      case RevenueGroupBy.DAY:
        trunc = 'rl.transaction_date::date';
        break;
      case RevenueGroupBy.WEEK:
        trunc = 'date_trunc(\'week\', rl.transaction_date)::date';
        break;
      case RevenueGroupBy.YEAR:
        trunc = 'date_trunc(\'year\', rl.transaction_date)::date';
        break;
      case RevenueGroupBy.MONTH:
      default:
        trunc = 'date_trunc(\'month\', rl.transaction_date)::date';
        break;
    }

    const result = await this.prisma.$retryOnTimeout(() =>
      this.prisma.$queryRawUnsafe<Array<{
        period: Date; revenue: string; gross_amount: string;
        refund_amount: string; count: bigint
      }>>(`
        SELECT ${trunc} AS period,
               COALESCE(SUM(rl.net_amount), 0) AS revenue,
               COALESCE(SUM(rl.amount), 0) AS gross_amount,
               COALESCE(SUM(rl.refund_amount), 0) AS refund_amount,
               COUNT(*) AS count
        FROM revenue_ledger rl
        WHERE ${tenantCond} ${dateClause} ${branchClause}
        GROUP BY period
        ORDER BY period ASC
      `),
    );

    return result.map((r) => ({
      period: r.period instanceof Date ? r.period.toISOString() : String(r.period),
      revenue: Number(r.revenue),
      grossAmount: Number(r.gross_amount),
      refundAmount: Number(r.refund_amount),
      transactionCount: Number(r.count),
    }));
  }

  async getPaymentStats(user: AuthenticatedUser, query: RevenueQueryDto) {
    const tenantCond = this.tenantWhere(user);
    const dateClause = this.dateWhere(query.startDate, query.endDate, 'po.created_at');
    const branchClause = query.branchId ? `AND po.branch_id = '${query.branchId}'::uuid` : '';

    try {
      const [statusBreakdown, totalAgg, txStats] = await this.prisma.$retryOnTimeout(() =>
        Promise.all([
          this.prisma.$queryRawUnsafe<Array<{ status: string; count: bigint; amount: string }>>(`
            SELECT po.status, COUNT(*) AS count, COALESCE(SUM(po.amount), 0) AS amount
            FROM payment_orders po
            WHERE ${tenantCond.replace('rl.', 'po.')} ${dateClause} ${branchClause}
            GROUP BY po.status
          `),
          this.prisma.$queryRawUnsafe<Array<{ count: bigint; amount: string }>>(`
            SELECT COUNT(*) AS count, COALESCE(SUM(po.amount), 0) AS amount
            FROM payment_orders po
            WHERE ${tenantCond.replace('rl.', 'po.')} ${dateClause} ${branchClause}
          `),
          this.prisma.$queryRawUnsafe<Array<{
            status: string; method: string | null; count: bigint; amount: string
          }>>(`
            SELECT rt.status, rt.method, COUNT(*) AS count, COALESCE(SUM(rt.amount), 0) AS amount
            FROM razorpay_transactions rt
            WHERE TRUE
              AND rt.tenant_id = COALESCE(${
                user.role === UserRole.SUPER_ADMIN ? 'NULL' : `'${user.tenantId}'`
              }::uuid, rt.tenant_id)
              ${this.dateWhere(query.startDate, query.endDate, 'rt.created_at')}
            GROUP BY rt.status, rt.method
          `),
        ]),
      );

      const successful = statusBreakdown.find((s: any) => s.status === 'SUCCESS');
      const failed = statusBreakdown.find((s: any) => s.status === 'FAILED');
      const cancelled = statusBreakdown.find((s: any) => s.status === 'CANCELLED');
      const total = Number(totalAgg[0]?.count ?? 0);
      const successCount = Number(successful?.count ?? 0);
      const totalAmount = Number(totalAgg[0]?.amount ?? 0);
      const totalSuccessAmount = Number(successful?.amount ?? 0);
      const successRate = total > 0 ? Math.round((successCount / total) * 100) : 0;
      const avgTransactionAmount = successCount > 0 ? totalSuccessAmount / successCount : 0;

      return {
        totalTransactions: total,
        successCount,
        failedCount: Number(failed?.count ?? 0),
        cancelledCount: Number(cancelled?.count ?? 0),
        successRate,
        totalAmount,
        totalSuccessAmount,
        averageTransactionAmount: Math.round(avgTransactionAmount * 100) / 100,
        statusBreakdown: statusBreakdown.map((s: any) => ({
          status: s.status,
          count: Number(s.count),
          totalAmount: Number(s.amount),
        })),
        paymentMethodBreakdown: this.aggregateMethodStats(txStats),
      };
    } catch (err) {
      this.logger.error(`Failed to fetch payment stats: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Unable to fetch payment statistics at this time');
    }
  }

  private aggregateMethodStats(
    stats: Array<{ status: string; method: string | null; count: bigint; amount: string }>,
  ) {
    const methodMap = new Map<string, { count: number; totalAmount: number; successCount: number; failedCount: number }>();

    for (const s of stats) {
      const method = s.method ?? 'UNKNOWN';
      const existing = methodMap.get(method) ?? { count: 0, totalAmount: 0, successCount: 0, failedCount: 0 };
      existing.count += Number(s.count);
      existing.totalAmount += Number(s.amount);
      if (s.status === 'SUCCESS') existing.successCount += Number(s.count);
      if (s.status === 'FAILED') existing.failedCount += Number(s.count);
      methodMap.set(method, existing);
    }

    return Array.from(methodMap.entries()).map(([method, data]) => ({
      method,
      ...data,
    }));
  }

  async exportRevenue(user: AuthenticatedUser, query: RevenueQueryDto) {
    const tenantCond = this.tenantWhere(user);
    const dateClause = this.dateWhere(query.startDate, query.endDate, 'rl.transaction_date');
    const branchClause = query.branchId ? `AND rl.branch_id = '${query.branchId}'::uuid` : '';
    const typeClause = query.paymentType ? `AND rl.payment_type = '${query.paymentType}'` : '';

    try {
      const records = await this.prisma.$retryOnTimeout(() =>
        this.prisma.$queryRawUnsafe<Array<{
          id: string; transaction_date: Date; payment_type: string;
          branch_id: string | null; amount: string; refund_amount: string;
          net_amount: string; currency: string; description: string | null;
          payer_type: string | null; period: string | null
        }>>(`
          SELECT rl.id, rl.transaction_date, rl.payment_type, rl.branch_id,
                 rl.amount, rl.refund_amount, rl.net_amount, rl.currency,
                 rl.description, rl.payer_type, rl.period
          FROM revenue_ledger rl
          WHERE ${tenantCond} ${dateClause} ${branchClause} ${typeClause}
          ORDER BY rl.transaction_date DESC
          LIMIT 5000
        `),
      );

      const branchIds = [...new Set(records.map((r) => r.branch_id).filter(Boolean))] as string[];
      const branches = branchIds.length
        ? await this.prisma.branch.findMany({
            where: { id: { in: branchIds } },
            select: { id: true, name: true },
          })
        : [];
      const branchMap = new Map(branches.map((b) => [b.id, b.name]));

      return {
        message: 'Revenue export data retrieved successfully',
        totalRecords: records.length,
        data: records.map((r) => ({
          id: r.id,
          transactionDate: r.transaction_date,
          paymentType: r.payment_type,
          branch: r.branch_id ? branchMap.get(r.branch_id) ?? 'Unknown' : 'Unassigned',
          amount: Number(r.amount),
          refundAmount: Number(r.refund_amount),
          netAmount: Number(r.net_amount),
          currency: r.currency,
          description: r.description,
          payerType: r.payer_type,
          period: r.period,
        })),
      };
    } catch (err) {
      this.logger.error(`Failed to export revenue: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Unable to export revenue data at this time');
    }
  }
}
