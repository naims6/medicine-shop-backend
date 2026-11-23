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
    const allSales = await this.prisma.sale
      .where({ status: 'completed' })
      .all();

    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    ).getTime();
    const startOf7Days = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const startOf30Days = now.getTime() - 30 * 24 * 60 * 60 * 1000;

    let todaySalesAmount = 0;
    let todayTransactionsCount = 0;
    let weeklySalesAmount = 0;
    let weeklyTransactionsCount = 0;
    let monthlySalesAmount = 0;
    let monthlyTransactionsCount = 0;
    let totalOwingAmount = 0;
    let owingTransactionsCount = 0;
    let totalRevenue = 0;

    for (const sale of allSales) {
      const amt = Number(sale.totalAmount);
      const due = Number(sale.dueAmount);
      const saleTime = new Date(sale.createdAt).getTime();

      totalRevenue += amt;

      if (due > 0) {
        totalOwingAmount += due;
        owingTransactionsCount += 1;
      }

      if (saleTime >= startOfToday) {
        todaySalesAmount += amt;
        todayTransactionsCount += 1;
      }

      if (saleTime >= startOf7Days) {
        weeklySalesAmount += amt;
        weeklyTransactionsCount += 1;
      }

      if (saleTime >= startOf30Days) {
        monthlySalesAmount += amt;
        monthlyTransactionsCount += 1;
      }
    }

    return {
      todaySalesAmount: Math.round(todaySalesAmount * 100) / 100,
      todayTransactionsCount,
      weeklySalesAmount: Math.round(weeklySalesAmount * 100) / 100,
      weeklyTransactionsCount,
      monthlySalesAmount: Math.round(monthlySalesAmount * 100) / 100,
      monthlyTransactionsCount,
      totalOwingAmount: Math.round(totalOwingAmount * 100) / 100,
      owingTransactionsCount,
      totalTransactions: allSales.length,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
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
      const dateKey = cursor.toISOString().split('T')[0];
      const weekday = cursor.toLocaleDateString('en-US', { weekday: 'short' });
      const dayNum = cursor.getDate();
      const monthShort = cursor.toLocaleDateString('en-US', { month: 'short' });

      // If limit is larger than 7 (e.g. 20 or 30 days), use "23 Nov" for clarity
      const label = limit > 7 ? `${dayNum} ${monthShort}` : weekday;

      pointsMap.set(dateKey, {
        label,
        date: dateKey,
        amount: 0,
        count: 0,
      });

      cursor.setDate(cursor.getDate() + 1);
    }

    // Query sales within range
    const sales = await this.prisma.sale
      .where({ status: 'completed' })
      .where((s, { fns }) =>
        fns.and(s.createdAt.gte(startDate), s.createdAt.lte(endDate)),
      )
      .all();

    let totalRevenue = 0;
    let totalOrders = 0;

    for (const s of sales) {
      const dateKey = new Date(s.createdAt).toISOString().split('T')[0];
      if (pointsMap.has(dateKey)) {
        const pt = pointsMap.get(dateKey)!;
        const amt = Number(s.totalAmount);
        pt.amount = Math.round((pt.amount + amt) * 100) / 100;
        pt.count += 1;
        totalRevenue += amt;
        totalOrders += 1;
      }
    }

    // Check if there are earlier sales to enable "hasPrevious"
    const earlierResult = await this.prisma.sale
      .where({ status: 'completed' })
      .where((s) => s.createdAt.lt(startDate))
      .aggregate((agg) => ({ count: agg.count() }));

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
      const endYear = now.getFullYear();
      const endMonth = now.getMonth() - offsetMonths;
      const endD = new Date(
        Date.UTC(endYear, endMonth + 1, 0, 23, 59, 59, 999),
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

      const cursor = new Date(startDate);
      while (cursor <= endDate) {
        const y = cursor.getUTCFullYear();
        const m = cursor.getUTCMonth();
        const monthKey = `${y}-${String(m + 1).padStart(2, '0')}`;
        const monthName = cursor.toLocaleDateString('en-US', {
          month: 'short',
          year: '2-digit',
        });

        pointsMap.set(monthKey, {
          label: monthName,
          date: monthKey,
          amount: 0,
          count: 0,
        });

        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      }
    }

    const sales = await this.prisma.sale
      .where({ status: 'completed' })
      .where((s, { fns }) =>
        fns.and(s.createdAt.gte(startDate), s.createdAt.lte(endDate)),
      )
      .all();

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

    const earlierResult = await this.prisma.sale
      .where({ status: 'completed' })
      .where((s) => s.createdAt.lt(startDate))
      .aggregate((agg) => ({ count: agg.count() }));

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
