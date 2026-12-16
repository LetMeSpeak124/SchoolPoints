'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { reverseAward, updateRedemptionStatus } from '@/lib/services/points';
import { RedemptionStatus, UserStatus } from '@/lib/types';

export async function updateTeacherStatusAction(
  teacherId: string,
  status: 'APPROVED' | 'REVOKED' | 'PENDING',
  reason?: string
) {
  try {
    // BR-01/FR-02: only administrators verify school staff and change approval.
    const session = await requireRole(['ADMIN']);

    if (!['APPROVED', 'REVOKED', 'PENDING'].includes(status)) {
      return { error: 'Invalid teacher status' };
    }

    await prisma.$transaction(async (tx) => {
      const teacher = await tx.user.findUnique({ where: { id: teacherId } });
      if (!teacher || teacher.role !== 'TEACHER') {
        throw new Error('TEACHER_NOT_FOUND: Invalid teacher');
      }

      await tx.user.update({
        where: { id: teacherId },
        data: {
          teacherStatus: status,
          approvedById: status === 'PENDING' ? null : session.userId,
          approvedAt: status === 'PENDING' ? null : new Date(),
          approvalReason:
            reason?.trim() ||
            (status === 'REVOKED'
              ? 'Revoked by administrator'
              : status === 'PENDING'
                ? 'Reset to pending by administrator'
                : 'Approved by administrator'),
        },
      });

      await logAudit(tx, {
        actorId: session.userId,
        action: 'TEACHER_STATUS_CHANGED',
        entityType: 'User',
        entityId: teacherId,
        details: {
          previousStatus: teacher.teacherStatus,
          newStatus: status,
          reason: reason?.trim() || null,
        },
      });
    });

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Failed to update teacher status' };
  }
}

export async function updateTeacherDailyLimitAction(teacherId: string, dailyAwardLimit: number) {
  try {
    const session = await requireRole(['ADMIN']);

    if (!Number.isInteger(dailyAwardLimit) || dailyAwardLimit < 0) {
      return { error: 'Daily limit must be a non-negative integer' };
    }

    await prisma.$transaction(async (tx) => {
      const teacher = await tx.user.findUnique({ where: { id: teacherId } });
      if (!teacher || teacher.role !== 'TEACHER') {
        throw new Error('TEACHER_NOT_FOUND: Invalid teacher');
      }

      await tx.user.update({
        where: { id: teacherId },
        data: { dailyAwardLimit },
      });

      await logAudit(tx, {
        actorId: session.userId,
        action: 'TEACHER_DAILY_LIMIT_CHANGED',
        entityType: 'User',
        entityId: teacherId,
        details: { previousLimit: teacher.dailyAwardLimit, newLimit: dailyAwardLimit },
      });
    });

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Failed to update daily award limit' };
  }
}

export async function updateUserStatusAction(userId: string, status: UserStatus) {
  try {
    const session = await requireRole(['ADMIN']);

    if (status !== 'ACTIVE' && status !== 'DISABLED') {
      return { error: 'Invalid account status' };
    }

    if (userId === session.userId) {
      return { error: 'You cannot change your own account status' };
    }

    await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) {
        throw new Error('USER_NOT_FOUND: Invalid account');
      }

      await tx.user.update({
        where: { id: userId },
        data: { status },
      });

      await logAudit(tx, {
        actorId: session.userId,
        action: 'ACCOUNT_STATUS_CHANGED',
        entityType: 'User',
        entityId: userId,
        details: { previousStatus: user.status, newStatus: status },
      });
    });

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Failed to update account status' };
  }
}

export async function createRewardAction(formData: FormData) {
  try {
    // FR-09: teachers and administrators may receive supplies and manage the
    // catalogue in this PoC. Approval and collection remain administrator-only.
    const session = await requireRole(['ADMIN', 'TEACHER']);

    const name = (formData.get('name') as string)?.trim();
    const emoji = (formData.get('emoji') as string)?.trim() || '??';
    const pointCost = parseInt(formData.get('pointCost') as string, 10);
    const stock = parseInt(formData.get('stock') as string, 10);
    const reason = ((formData.get('reason') as string) || 'Initial received stock').trim();

    if (!name || name.length > 150) {
      return { error: 'Please provide a valid reward name (1-150 characters).' };
    }
    if (emoji.length > 16) {
      return { error: 'Emoji icon is too long.' };
    }
    if (!Number.isInteger(pointCost) || pointCost <= 0) {
      return { error: 'Point cost must be a positive integer.' };
    }
    if (!Number.isInteger(stock) || stock < 0) {
      return { error: 'Stock must be a non-negative integer.' };
    }
    if (reason.length < 3 || reason.length > 200) {
      return { error: 'Provide a stock reason (3-200 characters).' };
    }

    await prisma.$transaction(async (tx) => {
      const reward = await tx.reward.create({
        data: {
          name,
          emoji,
          pointCost,
          stock,
          active: stock > 0,
        },
      });

      await tx.stockMovement.create({
        data: {
          rewardId: reward.id,
          delta: stock,
          reason,
          actorId: session.userId,
        },
      });

      await logAudit(tx, {
        actorId: session.userId,
        action: 'REWARD_CREATED',
        entityType: 'Reward',
        entityId: reward.id,
        details: { name, pointCost, stock, reason },
      });
    });

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Failed to create reward' };
  }
}

export async function updateRewardStockAction(rewardId: string, stock: number, reason: string) {
  try {
    const session = await requireRole(['ADMIN', 'TEACHER']);

    if (!Number.isInteger(stock) || stock < 0) {
      return { error: 'Stock must be a non-negative integer.' };
    }

    const trimmedReason = (reason || '').trim();
    if (trimmedReason.length < 3 || trimmedReason.length > 200) {
      return { error: 'Provide a reason for the stock adjustment (3-200 characters).' };
    }

    await prisma.$transaction(async (tx) => {
      const reward = await tx.reward.findUnique({ where: { id: rewardId } });
      if (!reward) {
        throw new Error('REWARD_NOT_FOUND: Invalid reward');
      }

      const delta = stock - reward.stock;

      await tx.reward.update({
        where: { id: rewardId },
        data: { stock },
      });

      if (delta !== 0) {
        await tx.stockMovement.create({
          data: {
            rewardId,
            delta,
            reason: trimmedReason,
            actorId: session.userId,
          },
        });
      }

      await logAudit(tx, {
        actorId: session.userId,
        action: 'REWARD_STOCK_CHANGED',
        entityType: 'Reward',
        entityId: rewardId,
        details: {
          previousStock: reward.stock,
          newStock: stock,
          delta,
          reason: trimmedReason,
        },
      });
    });

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Failed to update stock' };
  }
}

export async function setRewardActiveAction(rewardId: string, active: boolean) {
  try {
    const session = await requireRole(['ADMIN', 'TEACHER']);

    await prisma.$transaction(async (tx) => {
      const reward = await tx.reward.findUnique({ where: { id: rewardId } });
      if (!reward) {
        throw new Error('REWARD_NOT_FOUND: Invalid reward');
      }

      // BR-10: only received supplies (stock on hand > 0) may be active in the
      // catalogue. Removing an item is always allowed.
      if (active && reward.stock <= 0) {
        throw new Error('OUT_OF_STOCK: Receive stock for this supply before returning it to the catalogue');
      }

      await tx.reward.update({
        where: { id: rewardId },
        data: { active },
      });

      await logAudit(tx, {
        actorId: session.userId,
        action: 'REWARD_ACTIVE_CHANGED',
        entityType: 'Reward',
        entityId: rewardId,
        details: { previousActive: reward.active, newActive: active },
      });
    });

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Failed to update reward availability' };
  }
}

export async function updateRedemptionStatusAction(
  redemptionId: string,
  status: RedemptionStatus,
  confirmation?: { reference: string; studentUsername: string }
) {
  try {
    // BR-13/FR-12: only administrators may release or confirm collection.
    const session = await requireRole(['ADMIN']);

    if (status !== 'READY' && status !== 'COLLECTED' && status !== 'CANCELLED') {
      return { error: 'Invalid redemption action' };
    }

    if (status === 'COLLECTED') {
      const redemption = await prisma.redemption.findUnique({
        where: { id: redemptionId },
        include: { student: { select: { username: true } } },
      });

      if (!redemption) {
        return { error: 'Redemption not found' };
      }

      const reference = confirmation?.reference?.trim();
      const username = confirmation?.studentUsername?.trim().toLowerCase();

      if (!reference || reference !== redemption.id) {
        return {
          error:
            'Collection reference does not match this request. Ask the student to show the request reference.',
        };
      }

      if (!username || username !== redemption.student.username.toLowerCase()) {
        return {
          error:
            'Student username does not match this request. Verify the student\'s school identity before releasing the item.',
        };
      }
    }

    await updateRedemptionStatus(redemptionId, status, {
      actorId: session.userId,
      actorRole: 'ADMIN',
      reason: `Administrator action: ${status}`,
    });

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Failed to update redemption status' };
  }
}

export async function reverseAwardAction(awardId: string, reason: string) {
  try {
    const session = await requireRole(['ADMIN']);

    if (!awardId) {
      return { error: 'Missing award ID' };
    }

    await reverseAward({
      awardId,
      actorId: session.userId,
      actorRole: 'ADMIN',
      reason,
    });

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Failed to reverse award' };
  }
}
