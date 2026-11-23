import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DashboardSummaryResponseDto } from './dto/dashboard-summary-response.dto.js';
import { QuerySalesTrendDto } from './dto/query-sales-trend.dto.js';
import {
  SalesTrendResponseDto,
  TrendPointDto,
} from './dto/sales-trend-response.dto.js';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(): Promise<DashboardSummaryResponseDto> {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      0,
      0,
      0,
      0,
    );
    const startOf7Days = new Date(startOfToday);
    startOf7Days.setDate(startOf7Days.getDate() - 6);

    const startOf30Days = new Date(startOfToday);
    startOf30Days.setDate(startOf30Days.getDate() - 29);

    // Parallel database aggregations — no full table scans into memory
    const [todayAgg, weeklyAgg, monthlyAgg, totalAgg, owingAgg] =
      await Promise.all([
        this.prisma.sale
          .where({ status: 'completed' })
          .where((s) => s.createdAt.gte(startOfToday))
          .aggregate((agg) => ({
            amount: agg.sum('totalAmount'),
            count: agg.count(),
          })),
        this.prisma.sale
          .where({ status: 'completed' })
          .where((s) => s.createdAt.gte(startOf7Days))
          .aggregate((agg) => ({
            amount: agg.sum('totalAmount'),
            count: agg.count(),
          })),
        this.prisma.sale
          .where({ status: 'completed' })
          .where((s) => s.createdAt.gte(startOf30Days))
          .aggregate((agg) => ({
            amount: agg.sum('totalAmount'),
            count: agg.count(),
          })),
        this.prisma.sale.where({ status: 'completed' }).aggregate((agg) => ({
          amount: agg.sum('totalAmount'),
          count: agg.count(),
        })),
        this.prisma.sale
          .where({ status: 'completed' })
          .where((s) => s.dueAmount.gt('0'))
          .aggregate((agg) => ({
            amount: agg.sum('dueAmount'),
            count: agg.count(),
          })),
      ]);

    const todaySalesAmount =
      Math.round(Number(todayAgg?.amount ?? 0) * 100) / 100;
    const todayTransactionsCount = Number(todayAgg?.count ?? 0);

    const weeklySalesAmount =
      Math.round(Number(weeklyAgg?.amount ?? 0) * 100) / 100;
    const weeklyTransactionsCount = Number(weeklyAgg?.count ?? 0);

    const monthlySalesAmount =
      Math.round(Number(monthlyAgg?.amount ?? 0) * 100) / 100;
    const monthlyTransactionsCount = Number(monthlyAgg?.count ?? 0);

    const totalOwingAmount =
      Math.round(Number(owingAgg?.amount ?? 0) * 100) / 100;
    const owingTransactionsCount = Number(owingAgg?.count ?? 0);

    const totalRevenue = Math.round(Number(totalAgg?.amount ?? 0) * 100) / 100;
    const totalTransactions = Number(totalAgg?.count ?? 0);

    return {
      todaySalesAmount,
      todayTransactionsCount,
      weeklySalesAmount,
      weeklyTransactionsCount,
      monthlySalesAmount,
      monthlyTransactionsCount,
      totalOwingAmount,
      owingTransactionsCount,
      totalTransactions,
      totalRevenue,
    };
  }

  async getSalesTrend(
    query: QuerySalesTrendDto,
  ): Promise<SalesTrendResponseDto> {
    const interval = query.interval || 'day';
    const page = Math.max(1, Number(query.page || 1));

    if (interval === 'month') {
      return this.getMonthlyTrend(query, page);
    }

    return this.getDailyTrend(query, page);
  }

  private async getDailyTrend(
    query: QuerySalesTrendDto,
    page: number,
  ): Promise<SalesTrendResponseDto> {
    const limit = Math.min(365, Math.max(1, Number(query.limit || 7)));
    const now = new Date();

    let startDate: Date;
    let endDate: Date;

    if (query.startDate && query.endDate) {
      startDate = new Date(`${query.startDate}T00:00:00.000Z`);
      endDate = new Date(`${query.endDate}T23:59:59.999Z`);
    } else {
      const offsetDays = (page - 1) * limit;
      const endD = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        23,
        59,
        59,
        999,
      );
      endD.setDate(endD.getDate() - offsetDays);

      const startD = new Date(
        endD.getFullYear(),
        endD.getMonth(),
        endD.getDate(),
        0,
        0,
        0,
        0,
      );
      startD.setDate(startD.getDate() - (limit - 1));

      startDate = startD;
      endDate = endD;
    }

    // Prepare day slots map
    const pointsMap = new Map<string, TrendPointDto>();
    const cursor = new Date(startDate);

    while (cursor <= endDate) {
      const dateKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      const weekday = cursor.toLocaleDateString('en-US', { weekday: 'short' });
      const dayNum = cursor.getDate();
      const monthShort = cursor.toLocaleDateString('en-US', { month: 'short' });
      const label = limit > 7 ? `${dayNum} ${monthShort}` : weekday;

      pointsMap.set(dateKey, {
        label,
        date: dateKey,
        amount: 0,
        count: 0,
      });

      cursor.setDate(cursor.getDate() + 1);
    }

    // Parallel fetch: projected rows (createdAt, totalAmount only) + earlier count
    const [sales, earlierResult] = await Promise.all([
      this.prisma.sale
        .where({ status: 'completed' })
        .where((s, { fns }) =>
          fns.and(s.createdAt.gte(startDate), s.createdAt.lte(endDate)),
        )
        .select('createdAt', 'totalAmount')
        .all(),
      this.prisma.sale
        .where({ status: 'completed' })
        .where((s) => s.createdAt.lt(startDate))
        .aggregate((agg) => ({ count: agg.count() })),
    ]);

    let totalRevenue = 0;
    let totalOrders = 0;

    for (const s of sales) {
      const d = new Date(s.createdAt);
      const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (pointsMap.has(dateKey)) {
        const pt = pointsMap.get(dateKey)!;
        const amt = Number(s.totalAmount);
        pt.amount = Math.round((pt.amount + amt) * 100) / 100;
        pt.count += 1;
        totalRevenue += amt;
        totalOrders += 1;
      }
    }

    const earlierCount = Number(earlierResult?.count || 0);
    const points = Array.from(pointsMap.values());

    return {
      period: {
        interval: 'day',
        limit,
        page,
        hasPrevious: earlierCount > 0,
        hasNext: page > 1,
        startDate: startDate.toISOString().split('T')[0],
        endDate: endDate.toISOString().split('T')[0],
      },
      points,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalOrders,
    };
  }

  private async getMonthlyTrend(
    query: QuerySalesTrendDto,
    page: number,
  ): Promise<SalesTrendResponseDto> {
    const now = new Date();
    const pointsMap = new Map<string, TrendPointDto>();

    let startDate: Date;
    let endDate: Date;
    let limit = Math.min(60, Math.max(1, Number(query.limit || 12)));

    if (query.year) {
      const y = Number(query.year);
      startDate = new Date(Date.UTC(y, 0, 1, 0, 0, 0, 0));
      endDate = new Date(Date.UTC(y, 11, 31, 23, 59, 59, 999));
      limit = 12;

      for (let m = 0; m < 12; m++) {
        const d = new Date(Date.UTC(y, m, 1));
        const monthKey = `${y}-${String(m + 1).padStart(2, '0')}`;
        const monthName = d.toLocaleDateString('en-US', { month: 'short' });
        pointsMap.set(monthKey, {
          label: monthName,
          date: monthKey,
          amount: 0,
          count: 0,
        });
      }
    } else {
      const offsetMonths = (page - 1) * limit;
      const endMonth = now.getMonth() - offsetMonths;
      const endD = new Date(
        Date.UTC(now.getFullYear(), endMonth + 1, 0, 23, 59, 59, 999),
      );

      const startD = new Date(
        Date.UTC(
          endD.getUTCFullYear(),
          endD.getUTCMonth() - (limit - 1),
          1,
          0,
          0,
          0,
          0,
        ),
      );

      startDate = startD;
      endDate = endD;

      const cursorMonth = new Date(startDate);
      while (cursorMonth <= endDate) {
        const y = cursorMonth.getUTCFullYear();
        const m = cursorMonth.getUTCMonth();
        const monthKey = `${y}-${String(m + 1).padStart(2, '0')}`;
        const monthName = cursorMonth.toLocaleDateString('en-US', {
          month: 'short',
          year: '2-digit',
        });

        pointsMap.set(monthKey, {
          label: monthName,
          date: monthKey,
          amount: 0,
          count: 0,
        });

        cursorMonth.setUTCMonth(cursorMonth.getUTCMonth() + 1);
      }
    }

    // Parallel fetch: projected rows (createdAt, totalAmount only) + earlier count
    const [sales, earlierResult] = await Promise.all([
      this.prisma.sale
        .where({ status: 'completed' })
        .where((s, { fns }) =>
          fns.and(s.createdAt.gte(startDate), s.createdAt.lte(endDate)),
        )
        .select('createdAt', 'totalAmount')
        .all(),
      this.prisma.sale
        .where({ status: 'completed' })
        .where((s) => s.createdAt.lt(startDate))
        .aggregate((agg) => ({ count: agg.count() })),
    ]);

    let totalRevenue = 0;
    let totalOrders = 0;

    for (const s of sales) {
      const d = new Date(s.createdAt);
      const monthKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      if (pointsMap.has(monthKey)) {
        const pt = pointsMap.get(monthKey)!;
        const amt = Number(s.totalAmount);
        pt.amount = Math.round((pt.amount + amt) * 100) / 100;
        pt.count += 1;
        totalRevenue += amt;
        totalOrders += 1;
      }
    }

    const earlierCount = Number(earlierResult?.count || 0);
    const points = Array.from(pointsMap.values());

    return {
      period: {
        interval: 'month',
        limit,
        page,
        hasPrevious: earlierCount > 0,
        hasNext: page > 1,
        startDate: startDate.toISOString().split('T')[0],
        endDate: endDate.toISOString().split('T')[0],
      },
      points,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalOrders,
    };
  }
}
