import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { logAudit } from '../audit';
import { getActivePolicy } from '../policy';
import { consumeMonthlyAllocation, getManilaPeriod } from '../allocations';
import { runWithIdempotency } from '../idempotency';
import {
  ACTIVE_REDEMPTION_STATUSES,
  AWARD_CATEGORIES,
  AwardCategory,
  COLLECTION_WINDOW_HOURS,
  MAX_AWARD_POINTS,
  MAX_REDEMPTION_QUANTITY,
  REDEMPTION_TRANSITIONS,
  RedemptionStatus,
  Role,
  STUDENT_DAILY_CAP,
} from '../types';

const MANILA_TIME_ZONE = 'Asia/Manila';

/**
 * The proposal uses Asia/Manila school-local days. The server may run in any
 * timezone, so compute the UTC instants for the current Manila day explicitly.
 */
export function getManilaDayRange(now = new Date()): { start: Date; end: Date } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MANILA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const year = value('year');
  const month = value('month');
  const day = value('day');

  // Asia/Manila is UTC+8 year-round (no daylight saving time).
  const start = new Date(Date.UTC(year, month - 1, day) - 8 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

function isRedemptionStatus(value: string): value is RedemptionStatus {
  return ['REQUESTED', 'READY', 'COLLECTED', 'CANCELLED', 'EXPIRED'].includes(value);
}

function assertAwardCategory(category: string): asserts category is AwardCategory {
  if (!AWARD_CATEGORIES.some((item) => item.value === category)) {
    throw new Error(`INVALID_CATEGORY: "${category}" is not an approved award category`);
  }
}

function assertQuantity(quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_REDEMPTION_QUANTITY) {
    throw new Error(
      `INVALID_QUANTITY: Quantity must be a whole number from 1 to ${MAX_REDEMPTION_QUANTITY}`
    );
  }
}

export async function getStudentBalance(studentId: string): Promise<number> {
  const result = await prisma.pointLedger.aggregate({
    _sum: { amount: true },
    where: { studentId },
  });
  return result._sum.amount ?? 0;
}

export async function awardPoints(params: {
  teacherId: string;
  studentId: string;
  amount: number;
  category: AwardCategory;
  activityId: string;
  note?: string;
  idempotencyKey?: string | null;
}) {
  const { teacherId, studentId, amount, category, activityId, note, idempotencyKey } = params;

  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error('INVALID_AMOUNT: Award amount must be a positive integer');
  }

  assertAwardCategory(category);

  if (!activityId) {
    throw new Error('ACTIVITY_REQUIRED: Every award must reference a recorded activity');
  }

  if (note && note.trim().length > 500) {
    throw new Error('INVALID_NOTE: The note cannot exceed 500 characters');
  }

  const requestHash = JSON.stringify({ teacherId, studentId, amount, category, activityId, note });

  return runWithIdempotency('awardPoints', idempotencyKey, teacherId, requestHash, async () => {
    const policy = await getActivePolicy();

    if (amount > policy.maxAwardPoints) {
      throw new Error(
        `AWARD_LIMIT_EXCEEDED: A single award cannot exceed ${policy.maxAwardPoints} points`
      );
    }

    return await prisma.$transaction(async (tx) => {
      const teacher = await tx.user.findUnique({
        where: { id: teacherId },
        include: { taughtClasses: true },
      });

      if (!teacher || teacher.role !== 'TEACHER') {
        throw new Error('TEACHER_NOT_FOUND: Invalid teacher');
      }

      if (teacher.status !== 'ACTIVE') {
        throw new Error('ACCOUNT_DISABLED: This teacher account is disabled');
      }

      if (teacher.teacherStatus !== 'APPROVED') {
        throw new Error(
          'TEACHER_NOT_APPROVED: Teacher must be approved by an administrator to award points'
        );
      }

      const student = await tx.user.findUnique({
        where: { id: studentId },
      });

      if (!student || student.role !== 'STUDENT') {
        throw new Error('STUDENT_NOT_FOUND: Invalid student');
      }

      if (student.status !== 'ACTIVE') {
        throw new Error('STUDENT_DISABLED: This student account is disabled');
      }

      const teacherClassIds = teacher.taughtClasses.map((classroom) => classroom.id);
      if (!student.classroomId || !teacherClassIds.includes(student.classroomId)) {
        throw new Error(
          'STUDENT_NOT_IN_TEACHER_CLASS: Teachers can only award points to students in their own classes'
        );
      }

      const activity = await tx.activity.findUnique({ where: { id: activityId } });
      if (!activity) {
        throw new Error('ACTIVITY_NOT_FOUND: The referenced activity does not exist');
      }

      // BR-08: the activity must be assigned to the student's class. Legacy
      // activities without a class are accepted only when the awarding teacher
      // created them.
      if (activity.classroomId && activity.classroomId !== student.classroomId) {
        throw new Error(
          'ACTIVITY_NOT_IN_TEACHER_CLASS: The activity is not assigned to this student\'s class'
        );
      }
      if (!activity.classroomId && activity.createdById !== teacherId) {
        throw new Error('ACTIVITY_NOT_ASSIGNED: The activity is not assigned to this teacher');
      }

      const duplicate = await tx.pointLedger.findFirst({
        where: { activityId, studentId, type: 'AWARD' },
        select: { id: true },
      });
      if (duplicate) {
        throw new Error(
          'DUPLICATE_ACTIVITY_AWARD: This student has already received an award for this activity'
        );
      }

      const { start, end } = getManilaDayRange();

      const [teacherToday, studentToday] = await Promise.all([
        tx.pointLedger.aggregate({
          _sum: { amount: true },
          where: {
            awardedById: teacherId,
            type: 'AWARD',
            createdAt: { gte: start, lt: end },
          },
        }),
        tx.pointLedger.aggregate({
          _sum: { amount: true },
          where: {
            studentId,
            type: 'AWARD',
            createdAt: { gte: start, lt: end },
          },
        }),
      ]);

      const teacherIssuedToday = teacherToday._sum.amount ?? 0;
      const studentIssuedToday = studentToday._sum.amount ?? 0;
      const dailyLimit = teacher.dailyAwardLimit ?? 50;

      if (teacherIssuedToday + amount > dailyLimit) {
        throw new Error(
          `DAILY_LIMIT_EXCEEDED: You have awarded ${teacherIssuedToday} of your daily ${dailyLimit} points limit. Cannot award ${amount} more.`
        );
      }

      if (studentIssuedToday + amount > policy.studentDailyCap) {
        throw new Error(
          `STUDENT_DAILY_LIMIT_EXCEEDED: This student has received ${studentIssuedToday} of the ${policy.studentDailyCap}-point daily limit. Cannot award ${amount} more today.`
        );
      }

      // BR-06/BR-07: consuming the monthly allocation is mandatory and records
      // gross issued points. Reversals never restore this quota.
      await consumeMonthlyAllocation(tx, teacherId, getManilaPeriod(), amount);

      let entry;
      try {
        entry = await tx.pointLedger.create({
          data: {
            studentId,
            amount,
            type: 'AWARD',
            category,
            note: note?.trim() || null,
            awardedById: teacherId,
            policyVersionId: policy.id,
            activityId,
            awardKey: `${activityId}:${studentId}`,
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new Error(
            'DUPLICATE_ACTIVITY_AWARD: This student has already received an award for this activity'
          );
        }
        throw error;
      }

      await logAudit(tx, {
        actorId: teacherId,
        action: 'AWARD_CREATED',
        entityType: 'PointLedger',
        entityId: entry.id,
        details: {
          studentId,
          amount,
          category,
          activityId,
          policyVersion: policy.version,
        },
      });

      return entry;
    });
  });
}

export async function redeemReward(params: {
  studentId: string;
  rewardId: string;
  quantity?: number;
  quotedCost?: number;
  activityId?: string | null;
  idempotencyKey?: string | null;
}) {
  const { studentId, rewardId, activityId, idempotencyKey } = params;
  const quantity = params.quantity ?? 1;

  assertQuantity(quantity);

  const requestHash = JSON.stringify({
    studentId,
    rewardId,
    quantity,
    quotedCost: params.quotedCost ?? null,
    activityId,
  });

  return runWithIdempotency('redeemReward', idempotencyKey, studentId, requestHash, async () => {
    const policy = await getActivePolicy();

    return await prisma.$transaction(async (tx) => {
      const student = await tx.user.findUnique({ where: { id: studentId } });
      if (!student || student.role !== 'STUDENT') {
        throw new Error('STUDENT_NOT_FOUND');
      }

      if (student.status !== 'ACTIVE') {
        throw new Error('STUDENT_DISABLED: This student account is disabled');
      }

      const reward = await tx.reward.findUnique({ where: { id: rewardId } });
      if (!reward || !reward.active) {
        throw new Error('REWARD_NOT_FOUND: The requested reward does not exist or is inactive');
      }

      // BR-11: the server rechecks the current catalogue price. A stale quote
      // must be refreshed and confirmed before points can be deducted.
      if (params.quotedCost !== undefined && params.quotedCost !== reward.pointCost) {
        throw new Error(
          `PRICE_CHANGED: The catalogue price changed from ${params.quotedCost} to ${reward.pointCost} points. Refresh and confirm the new price.`
        );
      }

      if (reward.stock < quantity) {
        throw new Error(
          `OUT_OF_STOCK: Only ${reward.stock} unit${reward.stock === 1 ? '' : 's'} remain`
        );
      }

      if (activityId) {
        const activity = await tx.activity.findUnique({ where: { id: activityId } });
        if (!activity) {
          throw new Error('ACTIVITY_NOT_FOUND: The referenced activity does not exist');
        }
      }

      const sumResult = await tx.pointLedger.aggregate({
        _sum: { amount: true },
        where: { studentId },
      });
      const currentBalance = sumResult._sum.amount ?? 0;
      const totalCost = reward.pointCost * quantity;

      if (currentBalance < totalCost) {
        throw new Error(
          `INSUFFICIENT_BALANCE: You need ${totalCost} points but currently have ${currentBalance} points`
        );
      }

      const stockUpdate = await tx.reward.updateMany({
        where: { id: rewardId, active: true, stock: { gte: quantity } },
        data: { stock: { decrement: quantity } },
      });

      if (stockUpdate.count !== 1) {
        throw new Error('OUT_OF_STOCK: This item does not have enough stock');
      }

      const expiresAt = new Date(
        Date.now() + policy.collectionWindowHours * 60 * 60 * 1000
      );

      const redemption = await tx.redemption.create({
        data: {
          studentId,
          rewardId,
          pointCost: totalCost,
          quantity,
          status: 'REQUESTED',
          expiresAt,
          policyVersionId: policy.id,
          activityId: activityId ?? null,
        },
      });

      await tx.pointLedger.create({
        data: {
          studentId,
          amount: -totalCost,
          type: 'REDEMPTION',
          redemptionId: redemption.id,
          note: `Redeemed ${quantity} x ${reward.name}`,
          policyVersionId: policy.id,
          activityId: activityId ?? null,
        },
      });

      await logAudit(tx, {
        actorId: studentId,
        action: 'REDEMPTION_REQUESTED',
        entityType: 'Redemption',
        entityId: redemption.id,
        details: {
          rewardId,
          quantity,
          unitCost: reward.pointCost,
          totalCost,
          expiresAt: expiresAt.toISOString(),
          activityId: activityId ?? null,
          policyVersion: policy.version,
        },
      });

      return redemption;
    });
  });
}

interface CancelableRedemption {
  id: string;
  studentId: string;
  rewardId: string;
  rewardName: string;
  pointCost: number;
  quantity: number;
  status: string;
}

async function cancelRedemptionInTransaction(
  tx: Prisma.TransactionClient,
  redemption: CancelableRedemption,
  options: {
    actorId?: string | null;
    status?: 'CANCELLED' | 'EXPIRED';
    reason?: string;
    studentId?: string;
  } = {}
) {
  const nextStatus: 'CANCELLED' | 'EXPIRED' = options.status ?? 'CANCELLED';

  if (options.studentId && redemption.studentId !== options.studentId) {
    throw new Error('FORBIDDEN_REDEMPTION_ACCESS: You can only cancel your own requests');
  }

  if (redemption.status === 'COLLECTED') {
    throw new Error('CANNOT_CANCEL_COLLECTED: Item has already been collected');
  }
  if (redemption.status === 'CANCELLED') {
    throw new Error('ALREADY_CANCELLED: This redemption has already been cancelled');
  }
  if (redemption.status === 'EXPIRED') {
    throw new Error('ALREADY_EXPIRED: This redemption has already expired');
  }
  if (!ACTIVE_REDEMPTION_STATUSES.includes(redemption.status as RedemptionStatus)) {
    throw new Error('INVALID_REDEMPTION_STATE: This redemption cannot be cancelled');
  }

  const now = new Date();

  // The conditional update is the single terminal transition. A racing
  // collect/cancel therefore commits at most once.
  const updated = await tx.redemption.updateMany({
    where: {
      id: redemption.id,
      status: { in: ACTIVE_REDEMPTION_STATUSES },
    },
    data: {
      status: nextStatus,
      cancelledAt: now,
    },
  });

  if (updated.count !== 1) {
    throw new Error(
      'REDEMPTION_STATE_CHANGED: This redemption was already updated. Refresh the page.'
    );
  }

  // BR-14: release the whole reservation and post exactly one linked refund.
  await tx.reward.update({
    where: { id: redemption.rewardId },
    data: { stock: { increment: redemption.quantity } },
  });

  await tx.pointLedger.create({
    data: {
      studentId: redemption.studentId,
      amount: redemption.pointCost,
      type: 'REFUND',
      redemptionId: redemption.id,
      note:
        nextStatus === 'EXPIRED'
          ? `Refund for expired redemption: ${redemption.rewardName}`
          : `Refund for cancelled redemption: ${redemption.rewardName}`,
    },
  });

  await logAudit(tx, {
    actorId: options.actorId ?? null,
    action: nextStatus === 'EXPIRED' ? 'REDEMPTION_EXPIRED' : 'REDEMPTION_CANCELLED',
    entityType: 'Redemption',
    entityId: redemption.id,
    details: {
      refund: redemption.pointCost,
      quantity: redemption.quantity,
      rewardId: redemption.rewardId,
      reason: options.reason ?? null,
    },
  });

  return tx.redemption.findUniqueOrThrow({ where: { id: redemption.id } });
}

export async function cancelRedemption(
  redemptionId: string,
  options: {
    actorId?: string | null;
    status?: 'CANCELLED' | 'EXPIRED';
    reason?: string;
    studentId?: string;
    idempotencyKey?: string | null;
  } = {}
) {
  const requestHash = JSON.stringify({ redemptionId, ...options });

  return runWithIdempotency(
    'cancelRedemption',
    options.idempotencyKey,
    options.actorId ?? options.studentId ?? null,
    requestHash,
    async () => {
      return await prisma.$transaction(async (tx) => {
        const redemption = await tx.redemption.findUnique({
          where: { id: redemptionId },
          include: { reward: true },
        });

        if (!redemption) {
          throw new Error('REDEMPTION_NOT_FOUND');
        }

        return cancelRedemptionInTransaction(
          tx,
          {
            id: redemption.id,
            studentId: redemption.studentId,
            rewardId: redemption.rewardId,
            rewardName: redemption.reward.name,
            pointCost: redemption.pointCost,
            quantity: redemption.quantity,
            status: redemption.status,
          },
          options
        );
      });
    }
  );
}

/**
 * Lazily expires overdue requests. A production deployment should also run
 * this from a scheduled job; the dashboard calls it so the local PoC stays
 * consistent even without a scheduler.
 */
export async function expireOverdueRedemptions(): Promise<number> {
  const overdue = await prisma.redemption.findMany({
    where: {
      status: { in: ACTIVE_REDEMPTION_STATUSES },
      expiresAt: { lte: new Date() },
    },
    select: { id: true },
  });

  let expired = 0;
  for (const item of overdue) {
    try {
      await cancelRedemption(item.id, {
        status: 'EXPIRED',
        reason: 'Collection window elapsed',
      });
      expired += 1;
    } catch {
      // Another request may have transitioned it first; the conditional update
      // inside cancelRedemption prevents a double refund.
    }
  }

  return expired;
}

export async function updateRedemptionStatus(
  redemptionId: string,
  newStatus: RedemptionStatus,
  options: { actorId?: string | null; actorRole?: Role; reason?: string } = {}
) {
  if (!isRedemptionStatus(newStatus)) {
    throw new Error('INVALID_STATUS: Unknown redemption status');
  }

  // BR-13: only administrators may mark Ready or Collected. The service checks
  // this again even when the caller is a server action.
  if (options.actorRole && options.actorRole !== 'ADMIN') {
    throw new Error('FORBIDDEN_COLLECTION: Only an administrator can release or confirm a collection');
  }

  if (newStatus === 'CANCELLED' || newStatus === 'EXPIRED') {
    return cancelRedemption(redemptionId, {
      actorId: options.actorId,
      status: newStatus,
      reason: options.reason,
    });
  }

  // Expire outside the read/write transaction so the refund is committed even
  // though the caller receives an error instead of a successful collection.
  const existing = await prisma.redemption.findUnique({
    where: { id: redemptionId },
    select: { expiresAt: true },
  });
  if (existing?.expiresAt && existing.expiresAt.getTime() <= Date.now()) {
    await cancelRedemption(redemptionId, {
      status: 'EXPIRED',
      reason: 'Collection window elapsed',
    });
    throw new Error('REDEMPTION_EXPIRED: The collection window has elapsed; points were refunded');
  }

  return await prisma.$transaction(async (tx) => {
    const redemption = await tx.redemption.findUnique({
      where: { id: redemptionId },
      include: { reward: true },
    });

    if (!redemption) {
      throw new Error('REDEMPTION_NOT_FOUND');
    }

    if (redemption.expiresAt && redemption.expiresAt.getTime() <= Date.now()) {
      // A concurrent request may have crossed the deadline after the pre-check.
      // Refuse the collection; the lazy expiry scheduler will post the refund.
      throw new Error('REDEMPTION_EXPIRED: The collection window has elapsed');
    }

    if (!options.actorId) {
      throw new Error('ACTOR_REQUIRED: An authorized staff member must perform this action');
    }

    const currentStatus = redemption.status as RedemptionStatus;
    const allowed = REDEMPTION_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes(newStatus)) {
      throw new Error(
        `INVALID_TRANSITION: Cannot move a redemption from ${redemption.status} to ${newStatus}`
      );
    }

    const now = new Date();
    const data =
      newStatus === 'READY'
        ? { status: newStatus, readyAt: now }
        : {
            status: newStatus,
            collectedById: options.actorId,
            collectedAt: now,
          };

    const updated = await tx.redemption.updateMany({
      where: {
        id: redemption.id,
        status: currentStatus,
      },
      data,
    });

    if (updated.count !== 1) {
      throw new Error(
        'REDEMPTION_STATE_CHANGED: This redemption was already updated. Refresh the page.'
      );
    }

    await logAudit(tx, {
      actorId: options.actorId,
      action: newStatus === 'READY' ? 'REDEMPTION_READY' : 'REDEMPTION_COLLECTED',
      entityType: 'Redemption',
      entityId: redemption.id,
      details: { previousStatus: currentStatus, newStatus, quantity: redemption.quantity },
    });

    return tx.redemption.findUniqueOrThrow({ where: { id: redemption.id } });
  });
}

/**
 * BR-15: corrections are linked negative ledger entries. The original award is
 * never edited or deleted, and the monthly quota is not restored. If the
 * student no longer has enough points, the reversal is blocked and an open
 * dispute is created for administrator review.
 */
export async function reverseAward(params: {
  awardId: string;
  actorId: string;
  actorRole: Role;
  reason: string;
}) {
  const { awardId, actorId, actorRole, reason } = params;

  if (actorRole !== 'ADMIN') {
    throw new Error('FORBIDDEN_REVERSAL: Only an administrator can reverse an award');
  }

  if (!reason || reason.trim().length < 5) {
    throw new Error('INVALID_REASON: Please provide a reason of at least 5 characters');
  }

  const outcome = await prisma.$transaction(async (tx) => {
    const award = await tx.pointLedger.findUnique({
      where: { id: awardId },
      include: { reversedBy: true },
    });

    if (!award || award.type !== 'AWARD') {
      throw new Error('AWARD_NOT_FOUND: The referenced award does not exist');
    }

    if (award.reversedBy) {
      throw new Error('AWARD_ALREADY_REVERSED: This award already has a linked reversal');
    }

    const balanceResult = await tx.pointLedger.aggregate({
      _sum: { amount: true },
      where: { studentId: award.studentId },
    });
    const balance = balanceResult._sum.amount ?? 0;

    // Return a marker instead of throwing so the dispute write is not rolled
    // back with this transaction. The dispute is created below, in its own
    // committed transaction, before the caller receives the error.
    if (balance < award.amount) {
      return {
        blocked: true as const,
        balance,
        awardId: award.id,
        studentId: award.studentId,
        awardAmount: award.amount,
        activityId: award.activityId,
      };
    }

    const reversal = await tx.pointLedger.create({
      data: {
        studentId: award.studentId,
        amount: -award.amount,
        type: 'REVERSAL',
        category: award.category,
        note: `Reversal of award ${award.id}: ${reason.trim()}`,
        awardedById: actorId,
        policyVersionId: award.policyVersionId,
        activityId: award.activityId,
        reversalOfId: award.id,
      },
    });

    await logAudit(tx, {
      actorId,
      action: 'AWARD_REVERSED',
      entityType: 'PointLedger',
      entityId: reversal.id,
      details: {
        originalAwardId: award.id,
        studentId: award.studentId,
        amount: award.amount,
        reason: reason.trim(),
      },
    });

    return { blocked: false as const, reversal };
  });

  if (outcome.blocked) {
    await prisma.$transaction(async (tx) => {
      const existingDispute = await tx.dispute.findFirst({
        where: { targetType: 'AWARD', targetId: outcome.awardId, status: 'OPEN' },
      });

      if (!existingDispute) {
        await tx.dispute.create({
          data: {
            studentId: outcome.studentId,
            targetType: 'AWARD',
            targetId: outcome.awardId,
            reason: `Automatic review: reversal blocked because the available balance (${outcome.balance}) is below the ${outcome.awardAmount}-point award. ${reason.trim()}`,
            activityId: outcome.activityId,
          },
        });
      }

      await logAudit(tx, {
        actorId,
        action: 'AWARD_REVERSAL_BLOCKED',
        entityType: 'PointLedger',
        entityId: outcome.awardId,
        details: {
          balance: outcome.balance,
          awardAmount: outcome.awardAmount,
          reason: reason.trim(),
        },
      });
    });

    throw new Error(
      'REVERSAL_BLOCKED: The student no longer has enough available points. An open dispute was created for review.'
    );
  }

  return outcome.reversal;
}

export async function getStudentData(params: {
  currentUserId: string;
  currentUserRole: string;
  targetStudentId: string;
}) {
  const { currentUserId, currentUserRole, targetStudentId } = params;

  if (currentUserRole === 'STUDENT' && currentUserId !== targetStudentId) {
    throw new Error('FORBIDDEN_STUDENT_ACCESS: Students can only view their own data');
  }

  const student = await prisma.user.findUnique({
    where: { id: targetStudentId },
    include: {
      classroom: true,
      ledgerEntries: {
        orderBy: { createdAt: 'desc' },
        include: {
          awardedBy: { select: { id: true, name: true } },
          activity: { select: { id: true, title: true } },
        },
      },
      redemptions: {
        orderBy: { createdAt: 'desc' },
        include: { reward: true },
      },
      studentDisputes: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!student || student.role !== 'STUDENT') {
    throw new Error('STUDENT_NOT_FOUND');
  }

  if (currentUserRole === 'TEACHER') {
    const teacher = await prisma.user.findUnique({
      where: { id: currentUserId },
      include: { taughtClasses: { select: { id: true } } },
    });
    const teachesStudent = Boolean(
      teacher &&
        student.classroomId &&
        teacher.taughtClasses.some((classroom) => classroom.id === student.classroomId)
    );
    if (!teachesStudent) {
      throw new Error('FORBIDDEN_STUDENT_ACCESS: Teachers can only view students in their own classes');
    }
  } else if (currentUserRole !== 'ADMIN' && currentUserRole !== 'STUDENT') {
    throw new Error('FORBIDDEN_STUDENT_ACCESS');
  }

  const balance = student.ledgerEntries.reduce((total, entry) => total + entry.amount, 0);

  const rewards = await prisma.reward.findMany({
    where: { active: true },
    orderBy: { pointCost: 'asc' },
  });

  return {
    student: {
      id: student.id,
      name: student.name,
      username: student.username,
      classroom: student.classroom,
    },
    balance,
    ledger: student.ledgerEntries,
    redemptions: student.redemptions,
    rewards,
    disputes: student.studentDisputes,
  };
}
