import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers.join(','), ...rows.map((row) => row.map(csvEscape).join(','))].join('\r\n');
}

function csvResponse(filename: string, csv: string) {
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function GET(request: NextRequest) {
  const session = await getSessionUser();
  if (!session || session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const dataset = request.nextUrl.searchParams.get('dataset') || 'students';

  if (dataset === 'students') {
    const students = await prisma.user.findMany({
      where: { role: 'STUDENT' },
      include: { classroom: true, ledgerEntries: { select: { amount: true } } },
      orderBy: { name: 'asc' },
    });

    const rows = students.map((student) => [
      student.id,
      student.username,
      student.name,
      student.status,
      student.classroom?.name ?? '',
      student.ledgerEntries.reduce((total, entry) => total + entry.amount, 0),
    ]);

    return csvResponse(
      'students.csv',
      toCsv(['id', 'username', 'name', 'status', 'classroom', 'balance'], rows)
    );
  }

  if (dataset === 'ledger') {
    const entries = await prisma.pointLedger.findMany({
      include: {
        student: { select: { username: true, name: true } },
        awardedBy: { select: { username: true, name: true } },
        redemption: { select: { id: true } },
        activity: { select: { title: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const rows = entries.map((entry) => [
      entry.id,
      entry.createdAt.toISOString(),
      entry.student.username,
      entry.student.name,
      entry.type,
      entry.category ?? '',
      entry.amount,
      entry.awardedBy?.username ?? '',
      entry.redemption?.id ?? '',
      entry.activityId ?? '',
      entry.activity?.title ?? '',
      entry.awardKey ?? '',
      entry.reversalOfId ?? '',
      entry.note ?? '',
    ]);

    return csvResponse(
      'points-ledger.csv',
      toCsv(
        [
          'id',
          'createdAt',
          'studentUsername',
          'studentName',
          'type',
          'category',
          'amount',
          'awardedBy',
          'redemptionId',
          'activityId',
          'activityTitle',
          'awardKey',
          'reversalOfId',
          'note',
        ],
        rows
      )
    );
  }

  if (dataset === 'redemptions') {
    const redemptions = await prisma.redemption.findMany({
      include: {
        student: { select: { username: true, name: true } },
        reward: { select: { name: true } },
        collectedBy: { select: { username: true } },
        activity: { select: { title: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const rows = redemptions.map((redemption) => [
      redemption.id,
      redemption.createdAt.toISOString(),
      redemption.student.username,
      redemption.student.name,
      redemption.reward.name,
      redemption.quantity,
      redemption.pointCost,
      redemption.status,
      redemption.activity?.title ?? '',
      redemption.expiresAt?.toISOString() ?? '',
      redemption.readyAt?.toISOString() ?? '',
      redemption.collectedBy?.username ?? '',
      redemption.collectedAt?.toISOString() ?? '',
      redemption.cancelledAt?.toISOString() ?? '',
    ]);

    return csvResponse(
      'redemptions.csv',
      toCsv(
        [
          'id',
          'createdAt',
          'studentUsername',
          'studentName',
          'reward',
          'quantity',
          'pointCost',
          'status',
          'activity',
          'expiresAt',
          'readyAt',
          'collectedBy',
          'collectedAt',
          'cancelledAt',
        ],
        rows
      )
    );
  }

  if (dataset === 'stock') {
    const rewards = await prisma.reward.findMany({
      include: {
        _count: { select: { redemptions: true } },
        stockMovements: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { createdAt: true, reason: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    const rows = rewards.map((reward) => [
      reward.id,
      reward.name,
      reward.emoji,
      reward.pointCost,
      reward.stock,
      reward.active,
      reward._count.redemptions,
      reward.stockMovements[0]?.reason ?? '',
      reward.stockMovements[0]?.createdAt.toISOString() ?? '',
    ]);

    return csvResponse(
      'stock.csv',
      toCsv(
        [
          'id',
          'name',
          'emoji',
          'pointCost',
          'stock',
          'active',
          'redemptions',
          'lastMovementReason',
          'lastMovementAt',
        ],
        rows
      )
    );
  }

  if (dataset === 'allocations') {
    const allocations = await prisma.monthlyAllocation.findMany({
      include: { teacher: { select: { username: true, name: true } } },
      orderBy: [{ period: 'desc' }, { teacher: { name: 'asc' } }],
    });

    const rows = allocations.map((allocation) => [
      allocation.period,
      allocation.teacher.username,
      allocation.teacher.name,
      allocation.allocatedPoints,
      allocation.usedPoints,
      allocation.allocatedPoints - allocation.usedPoints,
    ]);

    return csvResponse(
      'allocations.csv',
      toCsv(
        ['period', 'teacherUsername', 'teacherName', 'allocatedPoints', 'usedPoints', 'remaining'],
        rows
      )
    );
  }

  return NextResponse.json({ error: 'Unknown dataset' }, { status: 400 });
}
