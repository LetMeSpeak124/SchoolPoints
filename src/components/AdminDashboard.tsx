'use client';

import { useState, useTransition } from 'react';
import {
  updateTeacherStatusAction,
  updateTeacherDailyLimitAction,
  createRewardAction,
  updateRewardStockAction,
  updateRedemptionStatusAction,
  updateUserStatusAction,
  setRewardActiveAction,
  reverseAwardAction,
} from '@/app/actions/admin';
import { allocateMonthlyPointsAction } from '@/app/actions/allocations';
import { resolveDisputeAction } from '@/app/actions/disputes';
import { RedemptionStatus, UserStatus } from '@/lib/types';
import {
  Users,
  Gift,
  CheckCircle2,
  Clock,
  Package,
  PlusCircle,
  ShieldCheck,
  AlertCircle,
  UserCheck,
  UserX,
  Eye,
  EyeOff,
  Wallet,
  Scale,
  RotateCcw,
  FileDown,
} from 'lucide-react';

interface AdminDashboardProps {
  teachers: Array<{
    id: string;
    name: string;
    username: string;
    teacherStatus: 'PENDING' | 'APPROVED' | 'REVOKED';
    dailyAwardLimit: number;
    taughtClasses: Array<{ name: string; _count: { students: number } }>;
    _count: { givenAwards: number };
    status: UserStatus;
  }>;
  students: Array<{
    id: string;
    name: string;
    username: string;
    status: string;
    classroom: { id: string; name: string } | null;
    balance: number;
  }>;
  rewards: Array<{
    id: string;
    name: string;
    emoji: string;
    pointCost: number;
    stock: number;
    active: boolean;
    _count: { redemptions: number };
  }>;
  redemptions: Array<{
    id: string;
    pointCost: number;
    quantity: number;
    status: string;
    createdAt: string | Date;
    expiresAt?: string | Date | null;
    readyAt?: string | Date | null;
    collectedAt?: string | Date | null;
    collectedBy?: { name: string } | null;
    student: {
      id: string;
      name: string;
      username: string;
    };
    reward: {
      id: string;
      name: string;
      emoji: string;
    };
  }>;
  stats: {
    totalPointsAwarded: number;
    totalRedemptions: number;
    totalStudents: number;
    totalTeachers: number;
  };
  currentPeriod: string;
  allocations: Array<{
    teacherId: string;
    period: string;
    allocatedPoints: number;
    usedPoints: number;
  }>;
  disputes: Array<{
    id: string;
    targetType: string;
    targetId: string;
    reason: string;
    status: string;
    resolution: string | null;
    createdAt: string | Date;
    student: { name: string; username: string };
    activity?: { title: string } | null;
    resolvedBy?: { name: string } | null;
  }>;
  awards: Array<{
    id: string;
    amount: number;
    category: string | null;
    note: string | null;
    createdAt: string | Date;
    student: { name: string; username: string };
    awardedBy?: { name: string } | null;
    activity?: { title: string } | null;
    reversedBy?: { id: string } | null;
  }>;
  collectionLocation: string;
}

type AdminTab = 'teachers' | 'students' | 'rewards' | 'redemptions' | 'oversight';

export function AdminDashboard({
  teachers,
  students,
  rewards,
  redemptions,
  stats,
  currentPeriod,
  allocations,
  disputes,
  awards,
  collectionLocation,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('teachers');
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  const [newRewardName, setNewRewardName] = useState('');
  const [newRewardEmoji, setNewRewardEmoji] = useState('✏️');
  const [newRewardCost, setNewRewardCost] = useState(10);
  const [newRewardStock, setNewRewardStock] = useState(15);
  const [newRewardReason, setNewRewardReason] = useState('Initial received stock');

  const [teacherLimits, setTeacherLimits] = useState<Record<string, number>>(
    Object.fromEntries(teachers.map((teacher) => [teacher.id, teacher.dailyAwardLimit]))
  );
  const [allocationEdits, setAllocationEdits] = useState<Record<string, number>>(
    Object.fromEntries(
      teachers.map((teacher) => [
        teacher.id,
        allocations.find((item) => item.teacherId === teacher.id)?.allocatedPoints ?? 0,
      ])
    )
  );
  const [stockEdits, setStockEdits] = useState<Record<string, number>>(
    Object.fromEntries(rewards.map((reward) => [reward.id, reward.stock]))
  );

  const allocationFor = (teacherId: string) =>
    allocations.find((item) => item.teacherId === teacherId);

  const handleStatusChange = (
    teacherId: string,
    status: 'APPROVED' | 'REVOKED' | 'PENDING'
  ) => {
    setFeedback(null);
    const reason =
      status === 'REVOKED'
        ? window.prompt('Reason for revoking this teacher (recorded in the audit log):') ||
          'Revoked by administrator'
        : undefined;
    startTransition(async () => {
      const res = await updateTeacherStatusAction(teacherId, status, reason);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({ message: `Teacher status updated to ${status}.`, type: 'success' });
      }
    });
  };

  const handleAccountStatus = (userId: string, status: UserStatus) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateUserStatusAction(userId, status);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({
          message: `Account ${status === 'ACTIVE' ? 'enabled' : 'disabled'} successfully.`,
          type: 'success',
        });
      }
    });
  };

  const handleRewardActive = (rewardId: string, active: boolean) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await setRewardActiveAction(rewardId, active);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({
          message: active
            ? 'Supply returned to the catalogue.'
            : 'Supply removed from the catalogue.',
          type: 'success',
        });
      }
    });
  };

  const handleDailyLimitSave = (teacherId: string) => {
    setFeedback(null);
    const limit = teacherLimits[teacherId];
    startTransition(async () => {
      const res = await updateTeacherDailyLimitAction(teacherId, limit);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({ message: `Teacher daily safety limit updated to ${limit} pts.`, type: 'success' });
      }
    });
  };

  const handleAllocationSave = (teacherId: string) => {
    setFeedback(null);
    const formData = new FormData();
    formData.append('teacherId', teacherId);
    formData.append('period', currentPeriod);
    formData.append('allocatedPoints', (allocationEdits[teacherId] ?? 0).toString());

    startTransition(async () => {
      const res = await allocateMonthlyPointsAction(formData);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({
          message: `Monthly allocation for ${currentPeriod} saved. Unused points do not carry forward.`,
          type: 'success',
        });
      }
    });
  };

  const handleStockSave = (rewardId: string, currentStock: number) => {
    setFeedback(null);
    const stock = stockEdits[rewardId] ?? currentStock;
    const reason = window.prompt(
      'Reason for this stock adjustment (required):',
      stock > currentStock ? 'Stock received' : 'Stock correction'
    );
    if (!reason) return;

    startTransition(async () => {
      const res = await updateRewardStockAction(rewardId, stock, reason);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({
          message: `Stock updated to ${stock}; the reason was recorded.`,
          type: 'success',
        });
      }
    });
  };

  const handleAddReward = (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    const formData = new FormData();
    formData.append('name', newRewardName);
    formData.append('emoji', newRewardEmoji);
    formData.append('pointCost', newRewardCost.toString());
    formData.append('stock', newRewardStock.toString());
    formData.append('reason', newRewardReason);

    startTransition(async () => {
      const res = await createRewardAction(formData);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({ message: `Added ${newRewardName} to the catalogue.`, type: 'success' });
        setNewRewardName('');
        setNewRewardCost(10);
        setNewRewardStock(15);
        setNewRewardReason('Initial received stock');
      }
    });
  };

  const handleRedemptionStatus = (
    redemption: AdminDashboardProps['redemptions'][number],
    status: RedemptionStatus
  ) => {
    setFeedback(null);

    if (status === 'CANCELLED') {
      const confirmed = window.confirm(
        `Cancel ${redemption.quantity} x ${redemption.reward.name} for ${redemption.student.name}? ` +
          'The points and reserved stock will be restored once.'
      );
      if (!confirmed) return;
    }

    let confirmation: { reference: string; studentUsername: string } | undefined;
    if (status === 'COLLECTED') {
      const reference = window.prompt(
        'Scan or type the student\'s request reference (the full request ID):'
      );
      if (reference === null) return;
      const studentUsername = window.prompt(
        `Verify school identity: type the student's username (@${redemption.student.username}):`
      );
      if (studentUsername === null) return;
      confirmation = { reference, studentUsername };
    }

    startTransition(async () => {
      const res = await updateRedemptionStatusAction(redemption.id, status, confirmation);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({
          message:
            status === 'CANCELLED'
              ? 'Redemption cancelled; points and stock were refunded once.'
              : `Redemption moved to ${status}.`,
          type: 'success',
        });
      }
    });
  };

  const handleDispute = (disputeId: string, status: 'RESOLVED' | 'REJECTED') => {
    setFeedback(null);
    const resolution = window.prompt(
      status === 'RESOLVED'
        ? 'Describe the approved resolution (at least 3 characters):'
        : 'Reason for rejecting this dispute (at least 3 characters):'
    );
    if (!resolution) return;

    const formData = new FormData();
    formData.append('disputeId', disputeId);
    formData.append('status', status);
    formData.append('resolution', resolution);

    startTransition(async () => {
      const res = await resolveDisputeAction(formData);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({ message: `Dispute ${status.toLowerCase()}.`, type: 'success' });
      }
    });
  };

  const handleReverseAward = (awardId: string) => {
    setFeedback(null);
    const reason = window.prompt(
      'Reason for reversing this award (at least 5 characters; the original entry is kept):'
    );
    if (!reason) return;

    startTransition(async () => {
      const res = await reverseAwardAction(awardId, reason);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({
          message: 'Linked reversal posted. The original award remains in the ledger.',
          type: 'success',
        });
      }
    });
  };

  const tabClass = (value: AdminTab) =>
    `pb-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition flex items-center gap-2 ${
      tab === value
        ? 'border-purple-600 text-purple-700'
        : 'border-transparent text-slate-500 hover:text-slate-800'
    }`;

  return (
    <div className="space-y-6 max-w-7xl mx-auto py-4">
      <div className="bg-gradient-to-br from-purple-800 via-indigo-900 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur text-xs font-medium text-purple-200 mb-2">
            <ShieldCheck className="w-4 h-4 text-purple-300" /> Administrator Console
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight">School Administration</h2>
          <p className="text-purple-200 text-xs sm:text-sm mt-1">
            Approve staff, set monthly allocations, receive stock, release collections, and
            review corrections.
          </p>
          <div className="flex flex-wrap gap-2 mt-4">
            {[
              ['students', 'Students'],
              ['ledger', 'Points ledger'],
              ['redemptions', 'Redemptions'],
              ['stock', 'Stock'],
              ['allocations', 'Allocations'],
            ].map(([dataset, label]) => (
              <a
                key={dataset}
                href={`/api/reports?dataset=${dataset}`}
                className="inline-flex items-center gap-1 text-[11px] font-semibold bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg px-2.5 py-1"
              >
                <FileDown className="w-3 h-3" /> {label} CSV
              </a>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 bg-white/10 p-3 rounded-2xl backdrop-blur">
          <div className="text-center px-2">
            <div className="text-lg font-black text-white">{stats.totalPointsAwarded}</div>
            <div className="text-[10px] text-purple-200 uppercase font-bold">Total Points</div>
          </div>
          <div className="h-8 w-px bg-white/20" />
          <div className="text-center px-2">
            <div className="text-lg font-black text-white">{stats.totalRedemptions}</div>
            <div className="text-[10px] text-purple-200 uppercase font-bold">Redemptions</div>
          </div>
          <div className="h-8 w-px bg-white/20" />
          <div className="text-center px-2">
            <div className="text-lg font-black text-white">{stats.totalStudents}</div>
            <div className="text-[10px] text-purple-200 uppercase font-bold">Students</div>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl text-sm font-medium flex items-center gap-2 border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
          )}
          {feedback.message}
        </div>
      )}

      <div className="flex flex-wrap border-b border-slate-200 gap-1">
        <button onClick={() => setTab('teachers')} className={tabClass('teachers')}>
          <Users className="w-4 h-4" /> Teachers ({teachers.length})
        </button>
        <button onClick={() => setTab('students')} className={tabClass('students')}>
          <UserCheck className="w-4 h-4" /> Students ({students.length})
        </button>
        <button onClick={() => setTab('rewards')} className={tabClass('rewards')}>
          <Gift className="w-4 h-4" /> Catalogue ({rewards.length})
        </button>
        <button onClick={() => setTab('redemptions')} className={tabClass('redemptions')}>
          <Package className="w-4 h-4" /> Release Queue ({redemptions.length})
        </button>
        <button onClick={() => setTab('oversight')} className={tabClass('oversight')}>
          <Scale className="w-4 h-4" /> Oversight ({disputes.filter((d) => d.status === 'OPEN').length})
        </button>
      </div>

      {tab === 'teachers' && (
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Teacher Approvals & Allocations</h3>
            <p className="text-xs text-slate-500">
              BR-06: a teacher cannot award points without an allocation for the current month.
              The daily safety limit is an additional local guard.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[980px]">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase font-bold tracking-wider">
                  <th className="py-3 px-3">Teacher</th>
                  <th className="py-3 px-3">Classes</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Monthly Allocation · {currentPeriod}</th>
                  <th className="py-3 px-3">Daily Safety Cap</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teachers.map((teacher) => {
                  const allocation = allocationFor(teacher.id);
                  const remaining = allocation
                    ? Math.max(0, allocation.allocatedPoints - allocation.usedPoints)
                    : 0;
                  return (
                    <tr key={teacher.id} className="hover:bg-slate-50 transition align-top">
                      <td className="py-3.5 px-3">
                        <div className="font-bold text-slate-900">{teacher.name}</div>
                        <div className="text-[11px] text-slate-400">@{teacher.username}</div>
                      </td>
                      <td className="py-3.5 px-3 text-slate-600">
                        {teacher.taughtClasses.length > 0
                          ? teacher.taughtClasses.map((classroom) => classroom.name).join(', ')
                          : 'No classes assigned'}
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            teacher.teacherStatus === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : teacher.teacherStatus === 'PENDING'
                                ? 'bg-amber-100 text-amber-800 border-amber-200'
                                : 'bg-rose-100 text-rose-800 border-rose-200'
                          }`}
                        >
                          {teacher.teacherStatus}
                        </span>
                        {teacher.status === 'DISABLED' && (
                          <div className="mt-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600">
                              ACCOUNT DISABLED
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            value={allocationEdits[teacher.id] ?? allocation?.allocatedPoints ?? 0}
                            onChange={(event) =>
                              setAllocationEdits({
                                ...allocationEdits,
                                [teacher.id]: Math.max(0, parseInt(event.target.value, 10) || 0),
                              })
                            }
                            className="w-20 px-2 py-1 border border-slate-200 rounded-lg text-xs font-mono font-bold"
                          />
                          <button
                            onClick={() => handleAllocationSave(teacher.id)}
                            disabled={isPending}
                            className="text-[11px] font-semibold text-purple-600 hover:text-purple-800 px-2 py-1 rounded hover:bg-purple-50 transition"
                          >
                            Save
                          </button>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1">
                          Issued {allocation?.usedPoints ?? 0} · Remaining {remaining}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            value={teacherLimits[teacher.id] ?? teacher.dailyAwardLimit}
                            onChange={(event) =>
                              setTeacherLimits({
                                ...teacherLimits,
                                [teacher.id]: Math.max(0, parseInt(event.target.value, 10) || 0),
                              })
                            }
                            className="w-16 px-2 py-1 border border-slate-200 rounded-lg text-xs font-mono font-bold"
                          />
                          <button
                            onClick={() => handleDailyLimitSave(teacher.id)}
                            disabled={isPending}
                            className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 px-1.5 py-1 rounded hover:bg-indigo-50 transition"
                          >
                            Save
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {teacher.teacherStatus !== 'APPROVED' && (
                          <button
                            onClick={() => handleStatusChange(teacher.id, 'APPROVED')}
                            disabled={isPending}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition"
                          >
                            Approve
                          </button>
                        )}
                        {teacher.teacherStatus !== 'REVOKED' && (
                          <button
                            onClick={() => handleStatusChange(teacher.id, 'REVOKED')}
                            disabled={isPending}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] transition"
                          >
                            Revoke
                          </button>
                        )}
                        <button
                          onClick={() =>
                            handleAccountStatus(
                              teacher.id,
                              teacher.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'
                            )
                          }
                          disabled={isPending}
                          className={`px-2.5 py-1.5 rounded-lg border font-bold text-[11px] transition ${
                            teacher.status === 'ACTIVE'
                              ? 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {teacher.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'students' && (
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Student Accounts</h3>
            <p className="text-xs text-slate-500">
              Students are created by the school. Disabled accounts cannot sign in or redeem
              rewards. One ledger balance acts as the student&apos;s single wallet.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase font-bold tracking-wider">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4">Wallet Balance</th>
                  <th className="py-3 px-4">Account</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((student) => (
                  <tr key={student.id} className="hover:bg-slate-50 transition">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{student.name}</div>
                      <div className="text-[11px] text-slate-400">@{student.username}</div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      {student.classroom?.name || 'No class assigned'}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-purple-700">
                      {student.balance} pts
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                          student.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            : 'bg-slate-200 text-slate-600 border-slate-300'
                        }`}
                      >
                        {student.status === 'ACTIVE' ? (
                          <UserCheck className="w-3 h-3 mr-1" />
                        ) : (
                          <UserX className="w-3 h-3 mr-1" />
                        )}
                        {student.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() =>
                          handleAccountStatus(
                            student.id,
                            student.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'
                          )
                        }
                        disabled={isPending}
                        className={`px-3 py-1.5 rounded-lg border font-bold text-xs transition ${
                          student.status === 'ACTIVE'
                            ? 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {student.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'rewards' && (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
            <h3 className="text-lg font-bold text-slate-900 mb-3 flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-purple-600" />
              Receive School Supply Reward
            </h3>

            <form onSubmit={handleAddReward} className="grid grid-cols-1 sm:grid-cols-6 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Emoji</label>
                <input
                  type="text"
                  value={newRewardEmoji}
                  onChange={(event) => setNewRewardEmoji(event.target.value)}
                  required
                  className="w-full text-sm px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Item Name</label>
                <input
                  type="text"
                  value={newRewardName}
                  onChange={(event) => setNewRewardName(event.target.value)}
                  placeholder="e.g. Spiral Notebook"
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Point Cost</label>
                <input
                  type="number"
                  min="1"
                  value={newRewardCost}
                  onChange={(event) => setNewRewardCost(parseInt(event.target.value, 10) || 1)}
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Quantity received</label>
                <input
                  type="number"
                  min="0"
                  value={newRewardStock}
                  onChange={(event) => setNewRewardStock(parseInt(event.target.value, 10) || 0)}
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Reason</label>
                <input
                  type="text"
                  value={newRewardReason}
                  onChange={(event) => setNewRewardReason(event.target.value)}
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-6 flex justify-end">
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs transition"
                >
                  Add received supply
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
            <h3 className="text-lg font-bold text-slate-900 mb-4">Catalogue & Available Stock</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {rewards.map((reward) => (
                <div
                  key={reward.id}
                  className="p-4 rounded-2xl border border-slate-200 flex flex-col justify-between"
                >
                  <div className="flex items-start justify-between">
                    <span className="text-3xl">{reward.emoji}</span>
                    <span className="text-xs font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-100">
                      {reward.pointCost} pts
                    </span>
                  </div>
                  <div className="my-2">
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-slate-900 text-sm">{reward.name}</h4>
                      {!reward.active && (
                        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                          HIDDEN
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {reward._count.redemptions} total requests
                    </p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-500">Available:</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          value={stockEdits[reward.id] ?? reward.stock}
                          onChange={(event) =>
                            setStockEdits({
                              ...stockEdits,
                              [reward.id]: Math.max(0, parseInt(event.target.value, 10) || 0),
                            })
                          }
                          className="w-16 px-2 py-1 border border-slate-200 rounded-lg text-xs font-mono font-bold"
                        />
                        <button
                          onClick={() => handleStockSave(reward.id, reward.stock)}
                          disabled={isPending}
                          className="text-xs font-bold text-purple-600 hover:bg-purple-50 px-2 py-1 rounded transition"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                    <button
                      onClick={() => handleRewardActive(reward.id, !reward.active)}
                      disabled={isPending}
                      className="w-full text-[11px] font-bold px-2 py-1 rounded border transition text-slate-600 bg-slate-50 hover:bg-slate-100 border-slate-200 flex items-center justify-center gap-1.5"
                    >
                      {reward.active ? (
                        <>
                          <EyeOff className="w-3 h-3" /> Remove from catalogue
                        </>
                      ) : (
                        <>
                          <Eye className="w-3 h-3" /> Return to catalogue
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'redemptions' && (
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Release & Collection Queue</h3>
            <p className="text-xs text-slate-500">
              Only administrators may mark Ready or Collected (BR-13). Collection requires the
              request reference and the student&apos;s username. Pickup location:{' '}
              <strong>{collectionLocation}</strong>.
            </p>
          </div>

          {redemptions.length === 0 ? (
            <p className="text-sm text-slate-400 italic py-8 text-center">No redemptions found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[980px]">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase font-bold tracking-wider">
                    <th className="py-3 px-3">Request Ref</th>
                    <th className="py-3 px-3">Student</th>
                    <th className="py-3 px-3">Reward / Qty</th>
                    <th className="py-3 px-3">Points</th>
                    <th className="py-3 px-3">Date & Deadline</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Workflow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {redemptions.map((redemption) => (
                    <tr key={redemption.id} className="hover:bg-slate-50 transition">
                      <td className="py-3.5 px-3 font-mono text-[10px] text-slate-500 max-w-[120px] break-all">
                        {redemption.id}
                      </td>
                      <td className="py-3.5 px-3 font-bold text-slate-900">
                        {redemption.student.name}
                        <div className="text-[11px] font-normal text-slate-400">
                          @{redemption.student.username}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-semibold text-slate-800">
                        <span className="mr-1.5">{redemption.reward.emoji}</span>
                        {redemption.reward.name}
                        <div className="text-[10px] text-slate-500">Qty {redemption.quantity}</div>
                      </td>
                      <td className="py-3.5 px-3 font-mono font-bold text-purple-700">
                        {redemption.pointCost} pts
                      </td>
                      <td className="py-3.5 px-3 text-slate-500">
                        <div>
                          {new Date(redemption.createdAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                        {redemption.expiresAt &&
                          (redemption.status === 'REQUESTED' || redemption.status === 'READY') && (
                            <div className="text-[10px] text-amber-700 mt-0.5">
                              Expires{' '}
                              {new Date(redemption.expiresAt).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          )}
                        {redemption.collectedBy && redemption.collectedAt && (
                          <div className="text-[10px] text-emerald-700 mt-0.5">
                            Collected by {redemption.collectedBy.name}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            redemption.status === 'REQUESTED'
                              ? 'bg-amber-100 text-amber-800 border-amber-200'
                              : redemption.status === 'READY'
                                ? 'bg-blue-100 text-blue-800 border-blue-200'
                                : redemption.status === 'COLLECTED'
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                  : 'bg-rose-100 text-rose-800 border-rose-200'
                          }`}
                        >
                          {redemption.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {redemption.status === 'REQUESTED' && (
                          <button
                            onClick={() => handleRedemptionStatus(redemption, 'READY')}
                            disabled={isPending}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] transition"
                          >
                            Mark Ready
                          </button>
                        )}
                        {redemption.status === 'READY' && (
                          <button
                            onClick={() => handleRedemptionStatus(redemption, 'COLLECTED')}
                            disabled={isPending}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition"
                          >
                            Confirm Collection
                          </button>
                        )}
                        {redemption.status !== 'COLLECTED' &&
                          redemption.status !== 'CANCELLED' &&
                          redemption.status !== 'EXPIRED' && (
                            <button
                              onClick={() => handleRedemptionStatus(redemption, 'CANCELLED')}
                              disabled={isPending}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] transition"
                            >
                              Cancel & Refund
                            </button>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'oversight' && (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Disputes & Reversal Review</h3>
              <p className="text-xs text-slate-500">
                A blocked reversal automatically opens a dispute. Approved award corrections are
                posted as linked negative entries; originals are never deleted.
              </p>
            </div>

            {disputes.length === 0 ? (
              <p className="text-sm text-slate-400 italic py-6 text-center">No disputes recorded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse min-w-[900px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase font-bold tracking-wider">
                      <th className="py-3 px-3">Student</th>
                      <th className="py-3 px-3">Target</th>
                      <th className="py-3 px-3">Reason</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {disputes.map((dispute) => (
                      <tr key={dispute.id} className="hover:bg-slate-50 transition align-top">
                        <td className="py-3.5 px-3 font-bold text-slate-900">
                          {dispute.student.name}
                          <div className="text-[11px] font-normal text-slate-400">
                            @{dispute.student.username}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-slate-600">
                          {dispute.targetType}
                          <div className="font-mono text-[10px] break-all">{dispute.targetId}</div>
                          {dispute.activity && (
                            <div className="text-[10px] text-slate-500">{dispute.activity.title}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-slate-600 max-w-xs">{dispute.reason}</td>
                        <td className="py-3.5 px-3">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                              dispute.status === 'OPEN'
                                ? 'bg-amber-100 text-amber-800 border-amber-200'
                                : dispute.status === 'RESOLVED'
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                  : 'bg-slate-200 text-slate-600 border-slate-300'
                            }`}
                          >
                            {dispute.status}
                          </span>
                          {dispute.resolution && (
                            <div className="text-[10px] text-slate-500 mt-1 max-w-[180px]">
                              {dispute.resolution}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                          {dispute.status === 'OPEN' && (
                            <>
                              <button
                                onClick={() => handleDispute(dispute.id, 'RESOLVED')}
                                disabled={isPending}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                              >
                                Resolve
                              </button>
                              <button
                                onClick={() => handleDispute(dispute.id, 'REJECTED')}
                                disabled={isPending}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold text-[11px]"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Recent Awards · Correction Register</h3>
              <p className="text-xs text-slate-500">
                Reversals require a reason and are blocked when the student&apos;s available
                balance is lower than the original award.
              </p>
            </div>

            {awards.length === 0 ? (
              <p className="text-sm text-slate-400 italic py-6 text-center">No awards recorded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse min-w-[900px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase font-bold tracking-wider">
                      <th className="py-3 px-3">Student</th>
                      <th className="py-3 px-3">Award</th>
                      <th className="py-3 px-3">Teacher</th>
                      <th className="py-3 px-3">Activity</th>
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3 text-right">Correction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {awards.map((award) => (
                      <tr key={award.id} className="hover:bg-slate-50 transition">
                        <td className="py-3.5 px-3 font-bold text-slate-900">
                          {award.student.name}
                          <div className="text-[11px] font-normal text-slate-400">
                            @{award.student.username}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <span className="font-mono font-bold text-emerald-700">+{award.amount} pts</span>
                          <div className="text-[10px] text-slate-500">{award.category || 'AWARD'}</div>
                        </td>
                        <td className="py-3.5 px-3 text-slate-600">{award.awardedBy?.name || '—'}</td>
                        <td className="py-3.5 px-3 text-slate-600">
                          {award.activity?.title || 'No activity'}
                        </td>
                        <td className="py-3.5 px-3 text-slate-500">
                          {new Date(award.createdAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-3.5 px-3 text-right">
                          {award.reversedBy ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500">
                              <RotateCcw className="w-3 h-3" /> Reversed
                            </span>
                          ) : (
                            <button
                              onClick={() => handleReverseAward(award.id)}
                              disabled={isPending}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-[11px] inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" /> Reverse
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
