const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

function getManilaPeriod(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const value = (type) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}`;
}

async function main() {
  console.log('Seeding database...');

  // Clear existing data. Deletion order respects foreign keys.
  await prisma.auditLog.deleteMany();
  await prisma.dispute.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.pointLedger.deleteMany();
  await prisma.redemption.deleteMany();
  await prisma.reward.deleteMany();
  await prisma.activity.deleteMany();
  await prisma.monthlyAllocation.deleteMany();
  await prisma.classroom.deleteMany();
  await prisma.user.deleteMany();
  await prisma.pointPolicy.deleteMany();
  await prisma.idempotencyKey.deleteMany();
  await prisma.job.deleteMany();
  await prisma.rateLimitBucket.deleteMany();

  const passwordHash = await bcrypt.hash('password123', 10);
  const now = new Date();
  const currentPeriod = getManilaPeriod(now);

  // 1. Administrator and active pilot policy
  const admin = await prisma.user.create({
    data: {
      username: 'admin',
      passwordHash,
      name: 'Principal Vance',
      role: 'ADMIN',
      status: 'ACTIVE',
    },
  });

  const policy = await prisma.pointPolicy.create({
    data: {
      version: 1,
      name: 'Default pilot policy',
      maxAwardPoints: 10,
      studentDailyCap: 20,
      collectionWindowHours: 72,
      isActive: true,
      createdById: admin.id,
    },
  });

  // 2. Teachers
  const approvedTeacher = await prisma.user.create({
    data: {
      username: 'teacher_sarah',
      passwordHash,
      name: 'Ms. Sarah Connor',
      role: 'TEACHER',
      status: 'ACTIVE',
      teacherStatus: 'APPROVED',
      dailyAwardLimit: 60,
      approvedById: admin.id,
      approvedAt: new Date(),
    },
  });

  const pendingTeacher = await prisma.user.create({
    data: {
      username: 'teacher_john',
      passwordHash,
      name: 'Mr. John Keating',
      role: 'TEACHER',
      status: 'ACTIVE',
      teacherStatus: 'PENDING',
      dailyAwardLimit: 50,
    },
  });

  // 3. Classrooms
  const classA = await prisma.classroom.create({
    data: {
      name: 'Room 5A - Science Explorers',
      teacherId: approvedTeacher.id,
    },
  });

  const classB = await prisma.classroom.create({
    data: {
      name: 'Room 5B - Creative Arts',
      teacherId: pendingTeacher.id,
    },
  });

  // 4. Ten students in two classes
  const studentsClassA = [
    { username: 'student_alice', name: 'Alice Walker' },
    { username: 'student_bob', name: 'Bob Smith' },
    { username: 'student_charlie', name: 'Charlie Brown' },
    { username: 'student_daisy', name: 'Daisy Ridley' },
    { username: 'student_ethan', name: 'Ethan Hunt' },
  ];

  const studentsClassB = [
    { username: 'student_fiona', name: 'Fiona Gallagher' },
    { username: 'student_george', name: 'George Miller' },
    { username: 'student_hannah', name: 'Hannah Abbott' },
    { username: 'student_ian', name: 'Ian Malcolm' },
    { username: 'student_julia', name: 'Julia Roberts' },
  ];

  const createdClassAStudents = [];
  for (const s of studentsClassA) {
    const student = await prisma.user.create({
      data: {
        username: s.username,
        passwordHash,
        name: s.name,
        role: 'STUDENT',
        status: 'ACTIVE',
        classroomId: classA.id,
      },
    });
    createdClassAStudents.push(student);
  }

  for (const s of studentsClassB) {
    await prisma.user.create({
      data: {
        username: s.username,
        passwordHash,
        name: s.name,
        role: 'STUDENT',
        status: 'ACTIVE',
        classroomId: classB.id,
      },
    });
  }

  // 5. Recorded activities. Every award must reference one of these (BR-08).
  const activities = [];
  const activityData = [
    {
      title: 'Water-cycle group presentation',
      description: 'Students presented the water cycle as a group model.',
      category: 'COMPLETION',
      classroomId: classA.id,
    },
    {
      title: 'Science lab cleanup duty',
      description: 'Helped return lab equipment and clean the stations.',
      category: 'PARTICIPATION',
      classroomId: classA.id,
    },
    {
      title: 'Reading fluency improvement',
      description: 'Measurable improvement in oral reading fluency.',
      category: 'IMPROVEMENT',
      classroomId: classA.id,
    },
    {
      title: 'History class discussion',
      description: 'Asked thoughtful questions during the history talk.',
      category: 'PARTICIPATION',
      classroomId: classA.id,
    },
    {
      title: 'Perfect reading log',
      description: 'Completed every entry in the weekly reading log.',
      category: 'COMPLETION',
      classroomId: classA.id,
    },
    {
      title: 'Creative arts portfolio',
      description: 'Submitted a complete portfolio of artwork.',
      category: 'COMPLETION',
      classroomId: classB.id,
    },
  ];

  for (const activity of activityData) {
    activities.push(
      await prisma.activity.create({
        data: {
          ...activity,
          createdById: approvedTeacher.id,
        },
      })
    );
  }

  // 6. Monthly allocation for the approved teacher (BR-06/BR-07).
  // Used points below total exactly the gross awards seeded for this teacher.
  const monthlyAllocation = await prisma.monthlyAllocation.create({
    data: {
      teacherId: approvedTeacher.id,
      period: currentPeriod,
      allocatedPoints: 50,
      usedPoints: 40,
    },
  });

  // 7. School supply rewards and their receiving stock movements.
  const rewardsData = [
    { name: 'Funky Eraser Top', emoji: '✏️', pointCost: 5, stock: 24, received: 25 },
    { name: 'Flexi Bendable Ruler', emoji: '📏', pointCost: 10, stock: 20, received: 20 },
    { name: 'Neon Gel Pen Set', emoji: '🖊️', pointCost: 15, stock: 11, received: 12 },
    { name: 'Glow-in-the-Dark Notebook', emoji: '📓', pointCost: 25, stock: 8, received: 8 },
    { name: '24-Color Pastel Markers', emoji: '🎨', pointCost: 35, stock: 5, received: 5 },
    { name: 'School Mascot Keychain', emoji: '🎒', pointCost: 50, stock: 4, received: 4 },
    { name: 'Classroom DJ Pass', emoji: '🎧', pointCost: 75, stock: 2, received: 2 },
    { name: 'Principal for 1 Hour', emoji: '🏆', pointCost: 100, stock: 1, received: 1 },
  ];

  const createdRewards = [];
  for (const r of rewardsData) {
    const reward = await prisma.reward.create({
      data: {
        name: r.name,
        emoji: r.emoji,
        pointCost: r.pointCost,
        stock: r.stock,
      },
    });
    createdRewards.push(reward);

    await prisma.stockMovement.create({
      data: {
        rewardId: reward.id,
        delta: r.received,
        reason: 'Initial received stock',
        actorId: admin.id,
      },
    });
  }

  // 8. Sample activity-linked award history.
  const alice = createdClassAStudents[0];
  const bob = createdClassAStudents[1];
  const charlie = createdClassAStudents[2];

  const awardEntries = [
    {
      studentId: alice.id,
      activityId: activities[0].id,
      amount: 10,
      category: 'COMPLETION',
      note: 'Outstanding water-cycle model',
      createdAt: new Date(Date.now() - 48 * 3600 * 1000),
    },
    {
      studentId: alice.id,
      activityId: activities[2].id,
      amount: 10,
      category: 'IMPROVEMENT',
      note: 'Terrific improvement in science lab',
      createdAt: new Date(Date.now() - 24 * 3600 * 1000),
    },
    {
      studentId: alice.id,
      activityId: activities[1].id,
      amount: 5,
      category: 'PARTICIPATION',
      note: 'Helped clean up the lab stations',
      createdAt: new Date(Date.now() - 3 * 3600 * 1000),
    },
    {
      studentId: bob.id,
      activityId: activities[3].id,
      amount: 5,
      category: 'PARTICIPATION',
      note: 'Great questions during history talk',
      createdAt: new Date(Date.now() - 2 * 3600 * 1000),
    },
    {
      studentId: bob.id,
      activityId: activities[4].id,
      amount: 5,
      category: 'COMPLETION',
      note: 'Perfect reading log',
      createdAt: new Date(Date.now() - 26 * 3600 * 1000),
    },
    {
      studentId: charlie.id,
      activityId: activities[4].id,
      amount: 5,
      category: 'COMPLETION',
      note: 'Perfect reading log',
      createdAt: new Date(Date.now() - 6 * 3600 * 1000),
    },
  ];

  const createdAwards = [];
  for (const award of awardEntries) {
    createdAwards.push(
      await prisma.pointLedger.create({
        data: {
          studentId: award.studentId,
          amount: award.amount,
          type: 'AWARD',
          category: award.category,
          note: award.note,
          awardedById: approvedTeacher.id,
          policyVersionId: policy.id,
          activityId: award.activityId,
          awardKey: `${award.activityId}:${award.studentId}`,
          createdAt: award.createdAt,
        },
      })
    );
  }

  // 9. Sample redemptions with quantity-aware stock reservations.
  const gelPenReward = createdRewards[2];
  const aliceRedemption = await prisma.redemption.create({
    data: {
      studentId: alice.id,
      rewardId: gelPenReward.id,
      pointCost: gelPenReward.pointCost,
      quantity: 1,
      status: 'READY',
      createdAt: new Date(Date.now() - 5 * 3600 * 1000),
      readyAt: new Date(Date.now() - 4 * 3600 * 1000),
      expiresAt: new Date(Date.now() + 67 * 3600 * 1000),
      policyVersionId: policy.id,
    },
  });

  await prisma.pointLedger.create({
    data: {
      studentId: alice.id,
      amount: -gelPenReward.pointCost,
      type: 'REDEMPTION',
      redemptionId: aliceRedemption.id,
      note: `Redeemed 1 x ${gelPenReward.name}`,
      policyVersionId: policy.id,
    },
  });

  await prisma.stockMovement.create({
    data: {
      rewardId: gelPenReward.id,
      delta: -1,
      reason: `Reserved by redemption ${aliceRedemption.id}`,
      actorId: alice.id,
    },
  });

  const eraserReward = createdRewards[0];
  const bobRedemption = await prisma.redemption.create({
    data: {
      studentId: bob.id,
      rewardId: eraserReward.id,
      pointCost: eraserReward.pointCost,
      quantity: 1,
      status: 'REQUESTED',
      expiresAt: new Date(Date.now() + 72 * 3600 * 1000),
      policyVersionId: policy.id,
    },
  });

  await prisma.pointLedger.create({
    data: {
      studentId: bob.id,
      amount: -eraserReward.pointCost,
      type: 'REDEMPTION',
      redemptionId: bobRedemption.id,
      note: `Redeemed 1 x ${eraserReward.name}`,
      policyVersionId: policy.id,
    },
  });

  await prisma.stockMovement.create({
    data: {
      rewardId: eraserReward.id,
      delta: -1,
      reason: `Reserved by redemption ${bobRedemption.id}`,
      actorId: bob.id,
    },
  });

  // 10. Sample open dispute for the administrator oversight queue.
  await prisma.dispute.create({
    data: {
      studentId: charlie.id,
      targetType: 'AWARD',
      targetId: createdAwards[5].id,
      reason:
        'I think the points for my reading log were recorded against the wrong activity. Please review.',
      activityId: activities[4].id,
    },
  });

  console.log('Seed completed successfully!');
  console.log(`Current allocation period: ${currentPeriod}`);
  console.log(`Teacher allocation: ${monthlyAllocation.usedPoints}/${monthlyAllocation.allocatedPoints} used`);
  console.log('Users created:');
  console.log('- Admin: admin (password: password123)');
  console.log('- Approved Teacher: teacher_sarah (password: password123)');
  console.log('- Pending Teacher: teacher_john (password: password123)');
  console.log('- Students: student_alice ... student_julia (password: password123)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
