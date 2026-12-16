import { Prisma } from '@prisma/client';
import { prisma } from './prisma';

const MANILA_TIME_ZONE = 'Asia/Manila';

export function getManilaPeriod(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MANILA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);

  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}`;
}

export async function getMonthlyAllocation(teacherId: string, period = getManilaPeriod()) {
  return prisma.monthlyAllocation.findUnique({
    where: { teacherId_period: { teacherId, period } },
  });
}

export async function allocateMonthlyPoints(
  tx: Prisma.TransactionClient,
  teacherId: string,
  period: string,
  allocatedPoints: number
) {
  if (!/^\d{4}-\d{2}$/.test(period)) {
    throw new Error('INVALID_PERIOD: Allocation period must use YYYY-MM');
  }

  if (!Number.isInteger(allocatedPoints) || allocatedPoints < 0) {
    throw new Error('INVALID_ALLOCATION: Allocated points must be a non-negative integer');
  }

  const existing = await tx.monthlyAllocation.findUnique({
    where: { teacherId_period: { teacherId, period } },
  });

  // BR-07: issued points are gross, so an allocation cannot be lowered below
  // what the teacher has already awarded in that month.
  if (existing && allocatedPoints < existing.usedPoints) {
    throw new Error(
      `ALLOCATION_BELOW_USED: ${existing.usedPoints} points were already issued in ${period}; the allocation cannot be lower than that`
    );
  }

  return tx.monthlyAllocation.upsert({
    where: { teacherId_period: { teacherId, period } },
    create: {
      teacherId,
      period,
      allocatedPoints,
      usedPoints: 0,
    },
    update: {
      allocatedPoints,
    },
  });
}

export async function consumeMonthlyAllocation(
  tx: Prisma.TransactionClient,
  teacherId: string,
  period: string,
  amount: number
) {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error('INVALID_AMOUNT: Award amount must be a positive integer');
  }

  const allocation = await tx.monthlyAllocation.findUnique({
    where: { teacherId_period: { teacherId, period } },
  });

  // BR-06: no allocation means no awards. There is no automatic carry-forward
  // and no fallback to the per-teacher daily safety limit.
  if (!allocation) {
    throw new Error(
      `MONTHLY_ALLOCATION_REQUIRED: No points were allocated for ${period}. Ask an administrator to set a monthly allocation.`
    );
  }

  if (allocation.usedPoints + amount > allocation.allocatedPoints) {
    throw new Error(
      `MONTHLY_ALLOCATION_EXCEEDED: ${allocation.usedPoints} of ${allocation.allocatedPoints} monthly points already used`
    );
  }

  return tx.monthlyAllocation.update({
    where: { teacherId_period: { teacherId, period } },
    data: { usedPoints: { increment: amount } },
  });
}
