import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '../src/lib/prisma';
import {
  awardPoints,
  redeemReward,
  getStudentData,
  cancelRedemption,
  updateRedemptionStatus,
  expireOverdueRedemptions,
  reverseAward,
} from '../src/lib/services/points';
import { getManilaPeriod } from '../src/lib/allocations';

describe('SchoolPoints business logic and security rules', () => {
  let admin: any;
  let teacher: any;
  let pendingTeacher: any;
  let teacherB: any;
  let classA: any;
  let classB: any;
  let alice: any;
  let bob: any;
  let fiona: any;
  let charlie: any;
  let concurrentA: any;
  let concurrentB: any;
  let lastItem: any;
  let expensiveReward: any;
  let stateReward: any;
  let cancelReward: any;
  let expiryReward: any;
  let concurrentReward: any;
  let bulkReward: any;
  let priceReward: any;
  let reversalReward: any;
  let activityA1: any;
  let activityA2: any;
  let activityA3: any;
  let activityA4: any;
  let activityA5: any;
  let activityA6: any;
  let activityB1: any;

  async function createStudent(username: string, name: string, classroomId: string) {
    return prisma.user.create({
      data: {
        username,
        passwordHash: 'not-used-in-service-tests',
        name,
        role: 'STUDENT',
        status: 'ACTIVE',
        classroomId,
      },
    });
  }

  async function createTeacher(username: string, name: string, approved = true) {
    return prisma.user.create({
      data: {
        username,
        passwordHash: 'not-used-in-service-tests',
        name,
        role: 'TEACHER',
        status: 'ACTIVE',
        teacherStatus: approved ? 'APPROVED' : 'PENDING',
        dailyAwardLimit: 60,
        approvedById: approved ? admin.id : null,
        approvedAt: approved ? new Date() : null,
      },
    });
  }

  async function grantPoints(studentId: string, amount: number) {
    return prisma.pointLedger.create({
      data: {
        studentId,
        amount,
        type: 'AWARD',
        category: 'COMPLETION',
        note: 'Test fixture grant',
        awardedById: teacher.id,
        // Use yesterday so the fixture does not consume today's student cap.
        createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      },
    });
  }

  beforeAll(async () => {
    await prisma.auditLog.deleteMany();
    await prisma.dispute.deleteMany();
    await prisma.idempotencyKey.deleteMany();
    await prisma.job.deleteMany();
    await prisma.rateLimitBucket.deleteMany();
    await prisma.stockMovement.deleteMany();
    await prisma.pointLedger.deleteMany();
    await prisma.redemption.deleteMany();
    await prisma.reward.deleteMany();
    await prisma.activity.deleteMany();
    await prisma.monthlyAllocation.deleteMany();
    await prisma.pointPolicy.deleteMany();
    await prisma.user.deleteMany();
    await prisma.classroom.deleteMany();

    admin = await prisma.user.create({
      data: {
        username: 'test_admin',
        passwordHash: 'not-used-in-service-tests',
        name: 'Test Administrator',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
    });

    await prisma.pointPolicy.create({
      data: {
        version: 1,
        name: 'Test policy',
        maxAwardPoints: 10,
        studentDailyCap: 20,
        collectionWindowHours: 72,
        isActive: true,
        createdById: admin.id,
      },
    });

    teacher = await createTeacher('test_teacher_a', 'Test Teacher A');
    pendingTeacher = await createTeacher('test_teacher_pending', 'Test Pending Teacher', false);
    teacherB = await createTeacher('test_teacher_b', 'Test Teacher B');

    classA = await prisma.classroom.create({
      data: { name: 'Test Room A', teacherId: teacher.id },
    });
    classB = await prisma.classroom.create({
      data: { name: 'Test Room B', teacherId: teacherB.id },
    });

    alice = await createStudent('test_alice', 'Alice Test', classA.id);
    bob = await createStudent('test_bob', 'Bob Test', classA.id);
    fiona = await createStudent('test_fiona', 'Fiona Test', classB.id);
    charlie = await createStudent('test_charlie', 'Charlie Test', classA.id);
    concurrentA = await createStudent('test_concurrent_a', 'Concurrent A', classA.id);
    concurrentB = await createStudent('test_concurrent_b', 'Concurrent B', classA.id);

    await grantPoints(alice.id, 50);
    await grantPoints(concurrentA.id, 20);
    await grantPoints(concurrentB.id, 20);

    await prisma.monthlyAllocation.create({
      data: {
        teacherId: teacher.id,
        period: getManilaPeriod(),
        allocatedPoints: 100,
        usedPoints: 0,
      },
    });

    const activityData = [
      { title: 'Test Presentation', category: 'COMPLETION', classroomId: classA.id },
      { title: 'Test Lab Cleanup', category: 'PARTICIPATION', classroomId: classA.id },
      { title: 'Test Reading Growth', category: 'IMPROVEMENT', classroomId: classA.id },
      { title: 'Test Discussion', category: 'PARTICIPATION', classroomId: classA.id },
      { title: 'Test Reading Log', category: 'COMPLETION', classroomId: classA.id },
      { title: 'Test Science Model', category: 'COMPLETION', classroomId: classA.id },
      { title: 'Test Art Portfolio', category: 'COMPLETION', classroomId: classB.id },
    ];

    [activityA1, activityA2, activityA3, activityA4, activityA5, activityA6, activityB1] =
      await Promise.all(
        activityData.map((data) =>
          prisma.activity.create({
            data: { ...data, createdById: teacher.id },
          })
        )
      );

    lastItem = await prisma.reward.create({
      data: { name: 'Test Last Item', emoji: '✏️', pointCost: 5, stock: 1 },
    });
    expensiveReward = await prisma.reward.create({
      data: { name: 'Test Expensive Item', emoji: '🎁', pointCost: 100, stock: 5 },
    });
    stateReward = await prisma.reward.create({
      data: { name: 'Test State Item', emoji: '📓', pointCost: 5, stock: 5 },
    });
    cancelReward = await prisma.reward.create({
      data: { name: 'Test Cancel Item', emoji: '📏', pointCost: 5, stock: 2 },
    });
    expiryReward = await prisma.reward.create({
      data: { name: 'Test Expiry Item', emoji: '🖊️', pointCost: 5, stock: 2 },
    });
    concurrentReward = await prisma.reward.create({
      data: { name: 'Test Concurrent Item', emoji: '🎒', pointCost: 5, stock: 1 },
    });
    bulkReward = await prisma.reward.create({
      data: { name: 'Test Bulk Item', emoji: '📚', pointCost: 3, stock: 5 },
    });
    priceReward = await prisma.reward.create({
      data: { name: 'Test Price Item', emoji: '🏷️', pointCost: 5, stock: 3 },
    });
    reversalReward = await prisma.reward.create({
      data: { name: 'Test Reversal Item', emoji: '🔄', pointCost: 5, stock: 5 },
    });
  });

  afterAll(async () => {
    // The points ledger is intentionally append-only at the database level.
    // Temporarily remove that protection so the disposable test database can
    // be cleaned up; the next test run recreates it from migrations.
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS point_ledger_no_delete');
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS point_ledger_no_update');

    await prisma.auditLog.deleteMany();
    await prisma.dispute.deleteMany();
    await prisma.idempotencyKey.deleteMany();
    await prisma.job.deleteMany();
    await prisma.rateLimitBucket.deleteMany();
    await prisma.stockMovement.deleteMany();
    await prisma.pointLedger.deleteMany();
    await prisma.redemption.deleteMany();
    await prisma.reward.deleteMany();
    await prisma.activity.deleteMany();
    await prisma.monthlyAllocation.deleteMany();
    await prisma.pointPolicy.deleteMany();
    await prisma.user.deleteMany();
    await prisma.classroom.deleteMany();
    await prisma.$disconnect();
  });

  it('1. rejects awards from a pending teacher', async () => {
    await expect(
      awardPoints({
        teacherId: pendingTeacher.id,
        studentId: alice.id,
        amount: 5,
        category: 'COMPLETION',
        activityId: activityA1.id,
      })
    ).rejects.toThrow(/TEACHER_NOT_APPROVED/);
  });

  it('2. rejects awards to a student outside the teacher class', async () => {
    await expect(
      awardPoints({
        teacherId: teacher.id,
        studentId: fiona.id,
        amount: 5,
        category: 'PARTICIPATION',
        activityId: activityA1.id,
      })
    ).rejects.toThrow(/STUDENT_NOT_IN_TEACHER_CLASS/);
  });

  it('3. rejects over-redemption without changing stock', async () => {
    await expect(
      redeemReward({ studentId: fiona.id, rewardId: expensiveReward.id })
    ).rejects.toThrow(/INSUFFICIENT_BALANCE/);

    const unchanged = await prisma.reward.findUnique({ where: { id: expensiveReward.id } });
    expect(unchanged!.stock).toBe(5);
  });

  it('4. prevents students and unrelated teachers from reading another student', async () => {
    await expect(
      getStudentData({
        currentUserId: alice.id,
        currentUserRole: 'STUDENT',
        targetStudentId: bob.id,
      })
    ).rejects.toThrow(/FORBIDDEN_STUDENT_ACCESS/);

    await expect(
      getStudentData({
        currentUserId: teacherB.id,
        currentUserRole: 'TEACHER',
        targetStudentId: alice.id,
      })
    ).rejects.toThrow(/FORBIDDEN_STUDENT_ACCESS/);
  });

  it('5. redeeming the last item twice succeeds only once', async () => {
    const first = await redeemReward({ studentId: alice.id, rewardId: lastItem.id });
    expect(first.status).toBe('REQUESTED');
    expect(first.expiresAt).toBeTruthy();

    await expect(
      redeemReward({ studentId: alice.id, rewardId: lastItem.id })
    ).rejects.toThrow(/OUT_OF_STOCK/);

    const updated = await prisma.reward.findUnique({ where: { id: lastItem.id } });
    expect(updated!.stock).toBe(0);
  });

  it('6. rejects an unapproved award category on the server', async () => {
    await expect(
      awardPoints({
        teacherId: teacher.id,
        studentId: charlie.id,
        amount: 5,
        category: 'HOMEWORK' as any,
        activityId: activityA3.id,
      })
    ).rejects.toThrow(/INVALID_CATEGORY/);
  });

  it('7. rejects a single award above the 10-point ceiling', async () => {
    await expect(
      awardPoints({
        teacherId: teacher.id,
        studentId: charlie.id,
        amount: 11,
        category: 'COMPLETION',
        activityId: activityA3.id,
      })
    ).rejects.toThrow(/AWARD_LIMIT_EXCEEDED/);
  });

  it('8. enforces the 20-point student daily ceiling across awards', async () => {
    await awardPoints({
      teacherId: teacher.id,
      studentId: charlie.id,
      amount: 10,
      category: 'COMPLETION',
      activityId: activityA3.id,
    });
    await awardPoints({
      teacherId: teacher.id,
      studentId: charlie.id,
      amount: 10,
      category: 'PARTICIPATION',
      activityId: activityA4.id,
    });

    await expect(
      awardPoints({
        teacherId: teacher.id,
        studentId: charlie.id,
        amount: 1,
        category: 'IMPROVEMENT',
        activityId: activityA5.id,
      })
    ).rejects.toThrow(/STUDENT_DAILY_LIMIT_EXCEEDED/);

    const today = await prisma.pointLedger.aggregate({
      _sum: { amount: true },
      where: { studentId: charlie.id, type: 'AWARD' },
    });
    expect(today._sum.amount).toBe(20);
  });

  it('9. enforces the redemption state machine and records the collector', async () => {
    const redemption = await redeemReward({
      studentId: alice.id,
      rewardId: stateReward.id,
    });

    await expect(
      updateRedemptionStatus(redemption.id, 'COLLECTED', { actorId: admin.id })
    ).rejects.toThrow(/INVALID_TRANSITION/);

    const ready = await updateRedemptionStatus(redemption.id, 'READY', {
      actorId: admin.id,
      actorRole: 'ADMIN',
    });
    expect(ready.status).toBe('READY');
    expect(ready.readyAt).toBeTruthy();

    await expect(
      updateRedemptionStatus(redemption.id, 'READY', { actorId: admin.id })
    ).rejects.toThrow(/INVALID_TRANSITION/);

    const collected = await updateRedemptionStatus(redemption.id, 'COLLECTED', {
      actorId: admin.id,
      actorRole: 'ADMIN',
    });
    expect(collected.status).toBe('COLLECTED');
    expect(collected.collectedById).toBe(admin.id);
    expect(collected.collectedAt).toBeTruthy();

    await expect(
      updateRedemptionStatus(redemption.id, 'COLLECTED', { actorId: admin.id })
    ).rejects.toThrow(/INVALID_TRANSITION/);
  });

  it('10. cancels once, refunds once, and restores stock once', async () => {
    const redemption = await redeemReward({
      studentId: alice.id,
      rewardId: cancelReward.id,
    });

    const cancelled = await cancelRedemption(redemption.id, {
      actorId: alice.id,
      studentId: alice.id,
      status: 'CANCELLED',
    });
    expect(cancelled.status).toBe('CANCELLED');

    await expect(
      cancelRedemption(redemption.id, {
        actorId: alice.id,
        studentId: alice.id,
        status: 'CANCELLED',
      })
    ).rejects.toThrow(/ALREADY_CANCELLED/);

    const refunds = await prisma.pointLedger.count({
      where: { redemptionId: redemption.id, type: 'REFUND' },
    });
    expect(refunds).toBe(1);

    const reward = await prisma.reward.findUnique({ where: { id: cancelReward.id } });
    expect(reward!.stock).toBe(2);

    const auditEvents = await prisma.auditLog.count({
      where: { action: 'REDEMPTION_CANCELLED', entityId: redemption.id },
    });
    expect(auditEvents).toBe(1);
  });

  it('11. refuses collection after expiry and refunds the request', async () => {
    const redemption = await redeemReward({
      studentId: alice.id,
      rewardId: expiryReward.id,
    });

    await prisma.redemption.update({
      where: { id: redemption.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await expect(
      updateRedemptionStatus(redemption.id, 'COLLECTED', {
        actorId: admin.id,
        actorRole: 'ADMIN',
      })
    ).rejects.toThrow(/REDEMPTION_EXPIRED/);

    const expired = await prisma.redemption.findUnique({ where: { id: redemption.id } });
    expect(expired!.status).toBe('EXPIRED');

    const refunds = await prisma.pointLedger.count({
      where: { redemptionId: redemption.id, type: 'REFUND' },
    });
    expect(refunds).toBe(1);

    const reward = await prisma.reward.findUnique({ where: { id: expiryReward.id } });
    expect(reward!.stock).toBe(2);
  });

  it('12. expires overdue requests in one consistent pass', async () => {
    const redemption = await redeemReward({
      studentId: concurrentA.id,
      rewardId: expiryReward.id,
    });

    await prisma.redemption.update({
      where: { id: redemption.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const expiredCount = await expireOverdueRedemptions();
    expect(expiredCount).toBeGreaterThanOrEqual(1);

    const expired = await prisma.redemption.findUnique({ where: { id: redemption.id } });
    expect(expired!.status).toBe('EXPIRED');
  });

  it('13. allows at most one concurrent request for the final item', async () => {
    const results = await Promise.allSettled([
      redeemReward({ studentId: concurrentA.id, rewardId: concurrentReward.id }),
      redeemReward({ studentId: concurrentB.id, rewardId: concurrentReward.id }),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    expect(fulfilled.length).toBe(1);

    const reward = await prisma.reward.findUnique({ where: { id: concurrentReward.id } });
    expect(reward!.stock).toBe(0);

    const requests = await prisma.redemption.count({
      where: { rewardId: concurrentReward.id },
    });
    expect(requests).toBe(1);
  });

  it('14. cannot double-spend the same balance across two rewards', async () => {
    const spender = await createStudent('test_spender', 'Spender Test', classA.id);
    await prisma.pointLedger.create({
      data: {
        studentId: spender.id,
        amount: 20,
        type: 'AWARD',
        category: 'COMPLETION',
        awardedById: teacher.id,
        createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      },
    });

    const rewardA = await prisma.reward.create({
      data: { name: 'Test Race Item A', emoji: '🅰️', pointCost: 20, stock: 1 },
    });
    const rewardB = await prisma.reward.create({
      data: { name: 'Test Race Item B', emoji: '🅱️', pointCost: 20, stock: 1 },
    });

    const results = await Promise.allSettled([
      redeemReward({ studentId: spender.id, rewardId: rewardA.id }),
      redeemReward({ studentId: spender.id, rewardId: rewardB.id }),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    expect(fulfilled.length).toBe(1);

    const balance = await prisma.pointLedger.aggregate({
      _sum: { amount: true },
      where: { studentId: spender.id },
    });
    expect(balance._sum.amount).toBe(0);
  });

  it('15. requires a recorded activity for every award', async () => {
    await expect(
      awardPoints({
        teacherId: teacher.id,
        studentId: alice.id,
        amount: 5,
        category: 'COMPLETION',
        activityId: '',
      })
    ).rejects.toThrow(/ACTIVITY_REQUIRED/);
  });

  it('16. rejects an activity assigned to another class', async () => {
    await expect(
      awardPoints({
        teacherId: teacher.id,
        studentId: alice.id,
        amount: 5,
        category: 'COMPLETION',
        activityId: activityB1.id,
      })
    ).rejects.toThrow(/ACTIVITY_NOT_IN_TEACHER_CLASS/);
  });

  it('17. blocks a second award to the same student for the same activity', async () => {
    await awardPoints({
      teacherId: teacher.id,
      studentId: alice.id,
      amount: 5,
      category: 'PARTICIPATION',
      activityId: activityA2.id,
    });

    await expect(
      awardPoints({
        teacherId: teacher.id,
        studentId: alice.id,
        amount: 2,
        category: 'PARTICIPATION',
        activityId: activityA2.id,
      })
    ).rejects.toThrow(/DUPLICATE_ACTIVITY_AWARD/);
  });

  it('18. refuses awards when no monthly allocation exists', async () => {
    const noAllocTeacher = await createTeacher('test_teacher_no_alloc', 'No Allocation Teacher');
    const noAllocClass = await prisma.classroom.create({
      data: { name: 'Test Room No Allocation', teacherId: noAllocTeacher.id },
    });
    const noAllocStudent = await createStudent(
      'test_no_alloc_student',
      'No Allocation Student',
      noAllocClass.id
    );
    const noAllocActivity = await prisma.activity.create({
      data: {
        title: 'No Allocation Activity',
        category: 'COMPLETION',
        classroomId: noAllocClass.id,
        createdById: noAllocTeacher.id,
      },
    });

    await expect(
      awardPoints({
        teacherId: noAllocTeacher.id,
        studentId: noAllocStudent.id,
        amount: 5,
        category: 'COMPLETION',
        activityId: noAllocActivity.id,
      })
    ).rejects.toThrow(/MONTHLY_ALLOCATION_REQUIRED/);
  });

  it('19. refuses awards above the remaining monthly allocation', async () => {
    const lowAllocTeacher = await createTeacher('test_teacher_low_alloc', 'Low Allocation Teacher');
    const lowAllocClass = await prisma.classroom.create({
      data: { name: 'Test Room Low Allocation', teacherId: lowAllocTeacher.id },
    });
    const lowAllocStudent = await createStudent(
      'test_low_alloc_student',
      'Low Allocation Student',
      lowAllocClass.id
    );
    const lowAllocActivity = await prisma.activity.create({
      data: {
        title: 'Low Allocation Activity',
        category: 'COMPLETION',
        classroomId: lowAllocClass.id,
        createdById: lowAllocTeacher.id,
      },
    });

    await prisma.monthlyAllocation.create({
      data: {
        teacherId: lowAllocTeacher.id,
        period: getManilaPeriod(),
        allocatedPoints: 5,
        usedPoints: 0,
      },
    });

    await expect(
      awardPoints({
        teacherId: lowAllocTeacher.id,
        studentId: lowAllocStudent.id,
        amount: 6,
        category: 'COMPLETION',
        activityId: lowAllocActivity.id,
      })
    ).rejects.toThrow(/MONTHLY_ALLOCATION_EXCEEDED/);
  });

  it('20. reserves stock and charges for the requested quantity', async () => {
    const redemption = await redeemReward({
      studentId: alice.id,
      rewardId: bulkReward.id,
      quantity: 2,
      quotedCost: 3,
    });

    expect(redemption.quantity).toBe(2);
    expect(redemption.pointCost).toBe(6);

    const reward = await prisma.reward.findUnique({ where: { id: bulkReward.id } });
    expect(reward!.stock).toBe(3);

    const debit = await prisma.pointLedger.findFirst({
      where: { redemptionId: redemption.id, type: 'REDEMPTION' },
    });
    expect(debit!.amount).toBe(-6);
  });

  it('21. rejects a stale quoted price before deducting points', async () => {
    const before = await prisma.reward.findUnique({ where: { id: priceReward.id } });

    await expect(
      redeemReward({
        studentId: alice.id,
        rewardId: priceReward.id,
        quantity: 1,
        quotedCost: 4,
      })
    ).rejects.toThrow(/PRICE_CHANGED/);

    const after = await prisma.reward.findUnique({ where: { id: priceReward.id } });
    expect(after!.stock).toBe(before!.stock);
  });

  it('22. rejects quantities above the pilot maximum', async () => {
    await expect(
      redeemReward({
        studentId: alice.id,
        rewardId: bulkReward.id,
        quantity: 11,
      })
    ).rejects.toThrow(/INVALID_QUANTITY/);
  });

  it('23. allows only administrators to release or collect a redemption', async () => {
    const redemption = await redeemReward({
      studentId: alice.id,
      rewardId: priceReward.id,
      quantity: 1,
      quotedCost: 5,
    });

    await expect(
      updateRedemptionStatus(redemption.id, 'READY', {
        actorId: teacher.id,
        actorRole: 'TEACHER',
      })
    ).rejects.toThrow(/FORBIDDEN_COLLECTION/);

    const stillRequested = await prisma.redemption.findUnique({
      where: { id: redemption.id },
    });
    expect(stillRequested!.status).toBe('REQUESTED');
  });

  it('24. posts a linked reversal and never restores monthly quota', async () => {
    const before = await prisma.monthlyAllocation.findUnique({
      where: {
        teacherId_period: { teacherId: teacher.id, period: getManilaPeriod() },
      },
    });

    const award = await awardPoints({
      teacherId: teacher.id,
      studentId: alice.id,
      amount: 5,
      category: 'IMPROVEMENT',
      activityId: activityA6.id,
    });

    const reversal = await reverseAward({
      awardId: award.id,
      actorId: admin.id,
      actorRole: 'ADMIN',
      reason: 'Correcting an activity recording error',
    });

    expect(reversal.type).toBe('REVERSAL');
    expect(reversal.amount).toBe(-5);
    expect(reversal.reversalOfId).toBe(award.id);

    const storedAward = await prisma.pointLedger.findUnique({
      where: { id: award.id },
      include: { reversedBy: true },
    });
    expect(storedAward!.amount).toBe(5);
    expect(storedAward!.reversedBy!.id).toBe(reversal.id);

    await expect(
      reverseAward({
        awardId: award.id,
        actorId: admin.id,
        actorRole: 'ADMIN',
        reason: 'Attempting a duplicate reversal',
      })
    ).rejects.toThrow(/AWARD_ALREADY_REVERSED/);

    const after = await prisma.monthlyAllocation.findUnique({
      where: {
        teacherId_period: { teacherId: teacher.id, period: getManilaPeriod() },
      },
    });
    expect(after!.usedPoints).toBe(before!.usedPoints + 5);
  });

  it('25. forbids teachers from reversing awards', async () => {
    const award = await prisma.pointLedger.findFirst({
      where: { studentId: alice.id, type: 'AWARD', activityId: activityA2.id },
    });

    await expect(
      reverseAward({
        awardId: award!.id,
        actorId: teacher.id,
        actorRole: 'TEACHER',
        reason: 'Teacher attempted a correction',
      })
    ).rejects.toThrow(/FORBIDDEN_REVERSAL/);
  });

  it('26. blocks a reversal without enough balance and opens a dispute', async () => {
    const reversalStudent = await createStudent(
      'test_reversal_student',
      'Reversal Student',
      classA.id
    );

    const award = await awardPoints({
      teacherId: teacher.id,
      studentId: reversalStudent.id,
      amount: 5,
      category: 'COMPLETION',
      activityId: activityA1.id,
    });

    await redeemReward({
      studentId: reversalStudent.id,
      rewardId: reversalReward.id,
    });

    const balance = await prisma.pointLedger.aggregate({
      _sum: { amount: true },
      where: { studentId: reversalStudent.id },
    });
    expect(balance._sum.amount).toBe(0);

    await expect(
      reverseAward({
        awardId: award.id,
        actorId: admin.id,
        actorRole: 'ADMIN',
        reason: 'The student already spent the awarded points',
      })
    ).rejects.toThrow(/REVERSAL_BLOCKED/);

    const dispute = await prisma.dispute.findFirst({
      where: {
        targetType: 'AWARD',
        targetId: award.id,
        status: 'OPEN',
      },
    });
    expect(dispute).toBeTruthy();
    expect(dispute!.reason).toMatch(/reversal blocked/i);

    const reversals = await prisma.pointLedger.count({
      where: { reversalOfId: award.id },
    });
    expect(reversals).toBe(0);
  });

  it('27. keeps posted ledger entries append-only at the database level', async () => {
    const entry = await prisma.pointLedger.findFirst({ where: { type: 'AWARD' } });
    expect(entry).toBeTruthy();

    // Prisma surfaces SQLite trigger aborts (code 1811) as P2003, so the
    // update is checked through the mapped error while the raw statements
    // assert the exact database-level 'append-only' guard.
    await expect(
      prisma.pointLedger.update({ where: { id: entry!.id }, data: { amount: 999 } })
    ).rejects.toThrow();

    await expect(
      prisma.$executeRawUnsafe('UPDATE "PointLedger" SET "amount" = 999 WHERE "id" = ?', entry!.id)
    ).rejects.toThrow(/append-only/);

    await expect(
      prisma.pointLedger.delete({ where: { id: entry!.id } })
    ).rejects.toThrow();

    await expect(
      prisma.$executeRawUnsafe('DELETE FROM "PointLedger" WHERE "id" = ?', entry!.id)
    ).rejects.toThrow(/append-only/);

    const unchanged = await prisma.pointLedger.findUnique({ where: { id: entry!.id } });
    expect(unchanged?.amount).toBe(entry!.amount);
  });
});
