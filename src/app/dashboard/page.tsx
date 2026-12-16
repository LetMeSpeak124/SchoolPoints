import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  getStudentData,
  expireOverdueRedemptions,
  getManilaDayRange,
} from '@/lib/services/points';
import { getManilaPeriod, getMonthlyAllocation } from '@/lib/allocations';
import { isDemoModeEnabled } from '@/lib/demo';
import { DEFAULT_COLLECTION_LOCATION } from '@/lib/types';
import { Navbar } from '@/components/Navbar';
import { AdminDashboard } from '@/components/AdminDashboard';
import { TeacherDashboard } from '@/components/TeacherDashboard';
import { StudentDashboard } from '@/components/StudentDashboard';

export default async function DashboardPage() {
  const session = await getSessionUser();
  if (!session) {
    redirect('/login');
  }

  const isDemoMode = isDemoModeEnabled();
  const currentPeriod = getManilaPeriod();
  const collectionLocation =
    process.env.COLLECTION_LOCATION?.trim() || DEFAULT_COLLECTION_LOCATION;

  // Lazily expire overdue requests even if no external scheduler is configured.
  await expireOverdueRedemptions();

  if (session.role === 'ADMIN') {
    const teachers = await prisma.user.findMany({
      where: { role: 'TEACHER' },
      include: {
        taughtClasses: {
          include: {
            _count: { select: { students: true } },
          },
        },
        _count: {
          select: { givenAwards: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const rewards = await prisma.reward.findMany({
      include: {
        _count: { select: { redemptions: true } },
      },
      orderBy: { pointCost: 'asc' },
    });

    const redemptions = await prisma.redemption.findMany({
      include: {
        student: { select: { id: true, name: true, username: true } },
        reward: { select: { id: true, name: true, emoji: true } },
        collectedBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const students = await prisma.user.findMany({
      where: { role: 'STUDENT' },
      include: {
        classroom: { select: { id: true, name: true } },
        ledgerEntries: { select: { amount: true } },
      },
      orderBy: { name: 'asc' },
    });

    const formattedStudents = students.map((student) => ({
      id: student.id,
      name: student.name,
      username: student.username,
      status: student.status,
      classroom: student.classroom,
      balance: student.ledgerEntries.reduce((total, entry) => total + entry.amount, 0),
    }));

    const allocations = await prisma.monthlyAllocation.findMany({
      where: { period: currentPeriod },
    });

    const disputes = await prisma.dispute.findMany({
      include: {
        student: { select: { name: true, username: true } },
        activity: { select: { title: true } },
        resolvedBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const awards = await prisma.pointLedger.findMany({
      where: { type: 'AWARD' },
      include: {
        student: { select: { name: true, username: true } },
        awardedBy: { select: { name: true } },
        activity: { select: { title: true } },
        reversedBy: { select: { id: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const totalPointsAwardedSum = await prisma.pointLedger.aggregate({
      _sum: { amount: true },
      where: { type: 'AWARD' },
    });

    const totalStudents = await prisma.user.count({ where: { role: 'STUDENT' } });

    const stats = {
      totalPointsAwarded: totalPointsAwardedSum._sum.amount ?? 0,
      totalRedemptions: redemptions.length,
      totalStudents,
      totalTeachers: teachers.length,
    };

    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar user={session} demoMode={isDemoMode} />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <AdminDashboard
            teachers={teachers as any}
            students={formattedStudents}
            rewards={rewards}
            redemptions={redemptions}
            stats={stats}
            currentPeriod={currentPeriod}
            allocations={allocations}
            disputes={disputes}
            awards={awards}
            collectionLocation={collectionLocation}
          />
        </main>
      </div>
    );
  }

  if (session.role === 'TEACHER') {
    const teacher = await prisma.user.findUnique({
      where: { id: session.userId },
      include: {
        taughtClasses: {
          include: {
            students: {
              select: {
                id: true,
                name: true,
                username: true,
                ledgerEntries: {
                  select: { amount: true },
                },
              },
            },
          },
        },
      },
    });

    if (!teacher) {
      redirect('/login');
    }

    const formattedClasses = teacher.taughtClasses.map((cls) => ({
      id: cls.id,
      name: cls.name,
      students: cls.students.map((st) => ({
        id: st.id,
        name: st.name,
        username: st.username,
        classroomId: cls.id,
        balance: st.ledgerEntries.reduce((acc, curr) => acc + curr.amount, 0),
      })),
    }));

    const { start: todayStart, end: todayEnd } = getManilaDayRange();

    const awardsToday = await prisma.pointLedger.aggregate({
      _sum: { amount: true },
      where: {
        awardedById: teacher.id,
        type: 'AWARD',
        createdAt: { gte: todayStart, lt: todayEnd },
      },
    });

    const pointsAwardedToday = awardsToday._sum.amount ?? 0;

    const recentAwards = await prisma.pointLedger.findMany({
      where: {
        awardedById: teacher.id,
        type: 'AWARD',
      },
      include: {
        student: { select: { name: true } },
        activity: { select: { title: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    const allocation = await getMonthlyAllocation(teacher.id, currentPeriod);

    const activities = await prisma.activity.findMany({
      where: {
        OR: [
          { createdById: teacher.id },
          { classroomId: { in: teacher.taughtClasses.map((classroom) => classroom.id) } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const rewards = await prisma.reward.findMany({
      orderBy: { pointCost: 'asc' },
    });

    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar user={session} demoMode={isDemoMode} />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <TeacherDashboard
            teacher={{
              id: teacher.id,
              name: teacher.name,
              username: teacher.username,
              teacherStatus: (teacher.teacherStatus as any) || 'PENDING',
              dailyAwardLimit: teacher.dailyAwardLimit ?? 50,
            }}
            classes={formattedClasses}
            pointsAwardedToday={pointsAwardedToday}
            recentAwards={recentAwards}
            allocation={
              allocation
                ? {
                    period: allocation.period,
                    allocatedPoints: allocation.allocatedPoints,
                    usedPoints: allocation.usedPoints,
                  }
                : null
            }
            currentPeriod={currentPeriod}
            activities={activities}
            rewards={rewards}
          />
        </main>
      </div>
    );
  }

  if (session.role === 'STUDENT') {
    const data = await getStudentData({
      currentUserId: session.userId,
      currentUserRole: session.role,
      targetStudentId: session.userId,
    });

    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar user={session} demoMode={isDemoMode} />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <StudentDashboard
            student={data.student}
            balance={data.balance}
            ledger={data.ledger}
            redemptions={data.redemptions}
            rewards={data.rewards}
            disputes={data.disputes}
            collectionLocation={collectionLocation}
          />
        </main>
      </div>
    );
  }

  redirect('/login');
}
