'use client';

import { useEffect, useState, useTransition } from 'react';
import { awardPointsAction } from '@/app/actions/teacher';
import { allocateMonthlyPointsAction } from '@/app/actions/allocations';
import {
  createRewardAction,
  updateRewardStockAction,
  setRewardActiveAction,
} from '@/app/actions/admin';
import { createActivityAction } from '@/app/actions/activities';
import {
  AWARD_CATEGORIES,
  AwardCategory,
  MAX_AWARD_POINTS,
  STUDENT_DAILY_CAP,
} from '@/lib/types';
import {
  Award,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Send,
  Sparkles,
  BookOpen,
  Gift,
  Package,
  PlusCircle,
  Wallet,
  Eye,
  EyeOff,
} from 'lucide-react';

interface StudentItem {
  id: string;
  name: string;
  username: string;
  classroomId: string;
  balance: number;
}

interface ClassroomItem {
  id: string;
  name: string;
  students: StudentItem[];
}

interface ActivityItem {
  id: string;
  title: string;
  category: string | null;
  classroomId: string | null;
  createdById: string | null;
}

interface RewardItem {
  id: string;
  name: string;
  emoji: string;
  pointCost: number;
  stock: number;
  active: boolean;
}

interface TeacherDashboardProps {
  teacher: {
    id: string;
    name: string;
    username: string;
    teacherStatus: 'PENDING' | 'APPROVED' | 'REVOKED';
    dailyAwardLimit: number;
  };
  classes: ClassroomItem[];
  pointsAwardedToday: number;
  recentAwards: Array<{
    id: string;
    amount: number;
    category: string | null;
    note: string | null;
    createdAt: string | Date;
    activity?: { title: string } | null;
    student: {
      name: string;
    };
  }>;
  allocation: {
    period: string;
    allocatedPoints: number;
    usedPoints: number;
  } | null;
  currentPeriod: string;
  activities: ActivityItem[];
  rewards: RewardItem[];
}

export function TeacherDashboard({
  teacher,
  classes,
  pointsAwardedToday,
  recentAwards,
  allocation,
  currentPeriod,
  activities,
  rewards,
}: TeacherDashboardProps) {
  const isApproved = teacher.teacherStatus === 'APPROVED';
  const isPendingStatus = teacher.teacherStatus === 'PENDING';

  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedActivityId, setSelectedActivityId] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<AwardCategory>('COMPLETION');
  const [customPoints, setCustomPoints] = useState(2);
  const [note, setNote] = useState('');

  const [allocationAmount, setAllocationAmount] = useState(
    allocation?.allocatedPoints ?? 0
  );
  const [allocationFeedback, setAllocationFeedback] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  const [activityTitle, setActivityTitle] = useState('');
  const [activityClassId, setActivityClassId] = useState(classes[0]?.id ?? '');
  const [activityCategory, setActivityCategory] = useState('');
  const [activityDescription, setActivityDescription] = useState('');
  const [activityFeedback, setActivityFeedback] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  const [rewardName, setRewardName] = useState('');
  const [rewardEmoji, setRewardEmoji] = useState('✏️');
  const [rewardCost, setRewardCost] = useState(5);
  const [rewardStock, setRewardStock] = useState(0);
  const [rewardReason, setRewardReason] = useState('Initial received stock');
  const [rewardFeedback, setRewardFeedback] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);
  const [stockEdits, setStockEdits] = useState<Record<string, number>>(
    Object.fromEntries(rewards.map((reward) => [reward.id, reward.stock]))
  );

  const [isSubmitting, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  useEffect(() => {
    setAllocationAmount(allocation?.allocatedPoints ?? 0);
  }, [allocation?.allocatedPoints, allocation?.period]);

  const allStudents = classes.flatMap((classroom) => classroom.students);
  const selectedStudent = allStudents.find((student) => student.id === selectedStudentId);
  const eligibleActivities = activities.filter(
    (activity) =>
      !activity.classroomId ||
      (selectedStudent && activity.classroomId === selectedStudent.classroomId)
  );
  const selectedActivity = activities.find((activity) => activity.id === selectedActivityId);

  const allocationRemaining = allocation
    ? Math.max(0, allocation.allocatedPoints - allocation.usedPoints)
    : 0;
  const remainingDailyLimit = Math.max(0, teacher.dailyAwardLimit - pointsAwardedToday);
  const maxAwardForThisClick = Math.max(
    0,
    Math.min(allocationRemaining, remainingDailyLimit, MAX_AWARD_POINTS)
  );
  const allocationPercent =
    allocation && allocation.allocatedPoints > 0
      ? Math.min(100, Math.round((allocation.usedPoints / allocation.allocatedPoints) * 100))
      : 0;

  const handleStudentSelect = (studentId: string) => {
    setSelectedStudentId(studentId);
    setSelectedActivityId('');
    setFeedback(null);
  };

  const handleActivitySelect = (activity: ActivityItem) => {
    setSelectedActivityId(activity.id);
    const matchingCategory = AWARD_CATEGORIES.find(
      (category) => category.value === activity.category
    );
    if (matchingCategory) {
      setSelectedCategory(matchingCategory.value);
      setCustomPoints(Math.min(matchingCategory.defaultPoints, Math.max(1, maxAwardForThisClick)));
    }
  };

  const handleCategorySelect = (category: (typeof AWARD_CATEGORIES)[number]) => {
    setSelectedCategory(category.value);
    setCustomPoints(Math.min(category.defaultPoints, Math.max(1, maxAwardForThisClick)));
  };

  const handleAwardSubmit = () => {
    if (!selectedStudentId) {
      setFeedback({ message: 'Please select a student first.', type: 'error' });
      return;
    }
    if (!selectedActivityId) {
      setFeedback({
        message: 'Select the recorded activity that justifies this award.',
        type: 'error',
      });
      return;
    }
    if (!allocation) {
      setFeedback({
        message:
          'No monthly allocation exists. Set an allocation below before awarding points.',
        type: 'error',
      });
      return;
    }
    if (maxAwardForThisClick <= 0) {
      setFeedback({
        message: 'Your remaining monthly allocation or daily safety limit is exhausted.',
        type: 'error',
      });
      return;
    }
    if (customPoints > maxAwardForThisClick) {
      setFeedback({
        message: `You can award at most ${maxAwardForThisClick} points right now.`,
        type: 'error',
      });
      return;
    }

    setFeedback(null);
    const formData = new FormData();
    formData.append('studentId', selectedStudentId);
    formData.append('activityId', selectedActivityId);
    formData.append('category', selectedCategory);
    formData.append('amount', customPoints.toString());
    formData.append('note', note);

    startTransition(async () => {
      const res = await awardPointsAction(formData);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({
          message: `Awarded +${customPoints} points to ${selectedStudent?.name} with a recorded activity reference.`,
          type: 'success',
        });
        setNote('');
        setSelectedStudentId('');
        setSelectedActivityId('');
      }
    });
  };

  const handleAllocationSubmit = () => {
    if (!/^\d{4}-\d{2}$/.test(currentPeriod)) {
      setAllocationFeedback({ message: 'Invalid allocation period.', type: 'error' });
      return;
    }
    if (!Number.isInteger(allocationAmount) || allocationAmount < 0) {
      setAllocationFeedback({ message: 'Enter a non-negative whole number.', type: 'error' });
      return;
    }
    const formData = new FormData();
    formData.append('period', currentPeriod);
    formData.append('allocatedPoints', allocationAmount.toString());

    startTransition(async () => {
      const res = await allocateMonthlyPointsAction(formData);
      if (res?.error) {
        setAllocationFeedback({ message: res.error, type: 'error' });
      } else {
        setAllocationFeedback({
          message: `Monthly allocation for ${currentPeriod} saved. It does not carry forward.`,
          type: 'success',
        });
      }
    });
  };

  const handleActivityCreate = () => {
    const formData = new FormData();
    formData.append('title', activityTitle);
    formData.append('classroomId', activityClassId);
    formData.append('category', activityCategory);
    formData.append('description', activityDescription);

    startTransition(async () => {
      const res = await createActivityAction(formData);
      if (res?.error) {
        setActivityFeedback({ message: res.error, type: 'error' });
      } else {
        setActivityFeedback({
          message: 'Activity recorded. It is now available in the award flow.',
          type: 'success',
        });
        setActivityTitle('');
        setActivityDescription('');
      }
    });
  };

  const handleRewardCreate = () => {
    if (!rewardName || rewardName.length > 150) {
      setRewardFeedback({ message: 'Provide a reward name (1-150 characters).', type: 'error' });
      return;
    }
    if (!Number.isInteger(rewardCost) || rewardCost <= 0) {
      setRewardFeedback({ message: 'Point cost must be a positive whole number.', type: 'error' });
      return;
    }
    if (!Number.isInteger(rewardStock) || rewardStock < 0) {
      setRewardFeedback({ message: 'Stock must be a non-negative whole number.', type: 'error' });
      return;
    }
    const formData = new FormData();
    formData.append('name', rewardName);
    formData.append('emoji', rewardEmoji);
    formData.append('pointCost', rewardCost.toString());
    formData.append('stock', rewardStock.toString());
    formData.append('reason', rewardReason);

    startTransition(async () => {
      const res = await createRewardAction(formData);
      if (res?.error) {
        setRewardFeedback({ message: res.error, type: 'error' });
      } else {
        setRewardFeedback({ message: 'Supply added to the catalogue.', type: 'success' });
        setRewardName('');
        setRewardEmoji('✏️');
        setRewardCost(5);
        setRewardStock(0);
        setRewardReason('Initial received stock');
      }
    });
  };

  const handleStockSave = (rewardId: string, currentStock: number) => {
    const nextStock = stockEdits[rewardId] ?? currentStock;
    const reason = window.prompt(
      'Reason for this stock adjustment (required for the audit trail):',
      nextStock > currentStock ? 'Stock received' : 'Stock correction'
    );
    if (!reason) return;

    startTransition(async () => {
      const res = await updateRewardStockAction(rewardId, nextStock, reason);
      if (res?.error) {
        setRewardFeedback({ message: res.error, type: 'error' });
      } else {
        setRewardFeedback({
          message: `Stock updated to ${nextStock} and the reason was recorded.`,
          type: 'success',
        });
      }
    });
  };

  const handleRewardActive = (rewardId: string, active: boolean) => {
    startTransition(async () => {
      const res = await setRewardActiveAction(rewardId, active);
      if (res?.error) {
        setRewardFeedback({ message: res.error, type: 'error' });
      } else {
        setRewardFeedback({
          message: active ? 'Supply returned to the catalogue.' : 'Supply removed from the catalogue.',
          type: 'success',
        });
      }
    });
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto py-4">
      {!isApproved && (
        <div
          className={`p-5 rounded-2xl border flex items-start gap-4 ${
            isPendingStatus
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <AlertTriangle className="w-6 h-6 flex-shrink-0 mt-0.5 text-amber-600" />
          <div>
            <h3 className="text-base font-bold">
              {isPendingStatus ? 'Account Pending Approval' : 'Account Access Revoked'}
            </h3>
            <p className="text-sm mt-1">
              {isPendingStatus
                ? 'Your teacher account is pending administrator verification. Per BR-01, teachers can award points only after approval.'
                : 'Your teacher account has been revoked. You cannot award points to students.'}
            </p>
            {isPendingStatus && (
              <p className="text-xs mt-2 font-semibold text-amber-700">
                Tip: log in as Admin to review this teacher application.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 bg-gradient-to-br from-blue-600 to-indigo-800 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur text-xs font-medium text-blue-100 mb-3">
              👩‍🏫 Teacher Portal
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
              Welcome, {teacher.name}!
            </h2>
            <p className="text-blue-100 text-sm mt-1 max-w-lg">
              Record the activity, select the student, and submit an award. Monthly allocation
              and duplicate-activity checks are enforced on the server.
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-white/20">
            <div className="flex flex-wrap justify-between items-center gap-2 text-xs font-semibold text-blue-100 mb-2">
              <span className="flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-amber-300" /> Monthly Allocation ({currentPeriod})
              </span>
              <span>
                {allocation
                  ? `${allocation.usedPoints} / ${allocation.allocatedPoints} used (${allocationRemaining} remaining)`
                  : 'No allocation for this month'}
              </span>
            </div>
            <div className="w-full bg-black/20 rounded-full h-3 overflow-hidden p-0.5">
              <div
                className={`h-full rounded-full transition-all duration-500 shadow-sm ${
                  allocationPercent >= 90 ? 'bg-rose-400' : 'bg-emerald-400'
                }`}
                style={{ width: `${allocation ? allocationPercent : 0}%` }}
              />
            </div>
            <p className="text-[11px] text-blue-200 mt-2">
              BR-06/BR-07: no allocation means no awards; unused points do not carry forward, and
              reversals do not restore quota.
            </p>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm flex flex-col justify-between items-center text-center">
          <div className="w-14 h-14 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center text-2xl mb-2">
            🏫
          </div>
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Assigned Classes
            </span>
            <div className="text-3xl font-extrabold text-slate-900 tracking-tight my-1">
              {classes.length} {classes.length === 1 ? 'Class' : 'Classes'}
            </div>
            <p className="text-xs text-slate-500 font-medium">
              {allStudents.length} total students enrolled
            </p>
          </div>
          <div className="mt-4 pt-4 border-t border-slate-100 w-full text-left text-xs text-slate-500 space-y-1">
            <div>
              Status:{' '}
              <span className={`font-bold ${isApproved ? 'text-emerald-600' : 'text-amber-600'}`}>
                {teacher.teacherStatus}
              </span>
            </div>
            <div>
              Daily safety limit: <span className="font-bold">{pointsAwardedToday}/{teacher.dailyAwardLimit}</span>
            </div>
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
            <AlertTriangle className="w-4 h-4 flex-shrink-0 text-rose-600" />
          )}
          {feedback.message}
        </div>
      )}

      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
        <div className="border-b border-slate-100 pb-4">
          <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-6 h-6 text-indigo-600" />
            Award Points with an Activity Reference
          </h3>
          <p className="text-xs text-slate-500">
            BR-08 requires one recorded activity per award and blocks a second award to the same
            student for the same activity.
          </p>
        </div>

        <div className="space-y-6">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">
                1
              </span>
              <h4 className="text-sm font-bold text-slate-800">Select Student</h4>
            </div>

            {classes.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 text-sm text-slate-500 border border-slate-200">
                No classes assigned to your profile yet. Ask an administrator to link a class.
              </div>
            ) : (
              <div className="space-y-4">
                {classes.map((classroom) => (
                  <div key={classroom.id} className="space-y-2">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
                      {classroom.name}
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                      {classroom.students.map((student) => {
                        const isSelected = selectedStudentId === student.id;
                        return (
                          <button
                            key={student.id}
                            type="button"
                            disabled={!isApproved}
                            onClick={() => handleStudentSelect(student.id)}
                            className={`p-3 rounded-2xl text-left border transition flex flex-col justify-between ${
                              isSelected
                                ? 'bg-indigo-50 border-indigo-600 text-indigo-900 ring-2 ring-indigo-500/20'
                                : 'bg-white border-slate-200 hover:border-indigo-300 text-slate-800'
                            } ${!isApproved ? 'opacity-60 cursor-not-allowed' : ''}`}
                          >
                            <span className="text-xs font-bold truncate">{student.name}</span>
                            <span className="text-[11px] text-slate-500 font-mono mt-1">
                              ⭐ {student.balance} pts
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">
                2
              </span>
              <h4 className="text-sm font-bold text-slate-800">Select Recorded Activity</h4>
            </div>

            {!selectedStudent ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4">
                Select a student first to see activities assigned to that class.
              </p>
            ) : eligibleActivities.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 text-sm text-amber-800 border border-amber-200">
                No activities are recorded for {selectedStudent.name}&apos;s class. Create one in
                the Activity Records section below.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {eligibleActivities.map((activity) => {
                  const isSelected = selectedActivityId === activity.id;
                  return (
                    <button
                      key={activity.id}
                      type="button"
                      disabled={!isApproved}
                      onClick={() => handleActivitySelect(activity)}
                      className={`p-3.5 rounded-2xl border text-left transition ${
                        isSelected
                          ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-500/20'
                          : 'bg-white border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900">{activity.title}</div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        {activity.category
                          ? AWARD_CATEGORIES.find((item) => item.value === activity.category)?.label ??
                            activity.category
                          : 'Uncategorised activity'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">
                3
              </span>
              <h4 className="text-sm font-bold text-slate-800">Choose Approved Category</h4>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {AWARD_CATEGORIES.map((category) => {
                const isSelected = selectedCategory === category.value;
                return (
                  <button
                    key={category.value}
                    type="button"
                    disabled={!isApproved}
                    onClick={() => handleCategorySelect(category)}
                    className={`p-4 rounded-2xl border text-left transition flex items-center gap-3.5 ${
                      isSelected
                        ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-200 hover:border-blue-300'
                    } ${!isApproved ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <span className="text-3xl">{category.emoji}</span>
                    <div>
                      <div className="text-xs font-bold text-slate-900">{category.label}</div>
                      <div className="text-xs font-black text-indigo-600 mt-0.5">
                        +{category.defaultPoints} Points default
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2">
            <div className="flex items-center gap-2 mb-3">
              <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">
                4
              </span>
              <h4 className="text-sm font-bold text-slate-800">Confirm and Award</h4>
            </div>

            <div className="bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Optional Note / Shoutout
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="e.g. Completed the water-cycle model"
                    disabled={!isApproved || isSubmitting}
                    className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Point Amount
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={Math.max(1, maxAwardForThisClick)}
                    value={customPoints}
                    onChange={(event) => {
                      const parsed = parseInt(event.target.value, 10) || 1;
                      setCustomPoints(
                        Math.min(Math.max(1, parsed), Math.max(1, maxAwardForThisClick))
                      );
                    }}
                    disabled={!isApproved || isSubmitting || maxAwardForThisClick <= 0}
                    className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-bold"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Max {MAX_AWARD_POINTS} per award; student cap {STUDENT_DAILY_CAP}/day.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                <div className="text-xs text-slate-500">
                  {selectedStudent && selectedActivity ? (
                    <span>
                      Ready to award <strong className="text-slate-900">+{customPoints}</strong> to{' '}
                      <strong className="text-slate-900">{selectedStudent.name}</strong> for{' '}
                      <strong className="text-slate-900">{selectedActivity.title}</strong>
                    </span>
                  ) : (
                    <span>Select a student and activity above to enable the award.</span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleAwardSubmit}
                  disabled={
                    !isApproved ||
                    !selectedStudentId ||
                    !selectedActivityId ||
                    isSubmitting ||
                    maxAwardForThisClick <= 0
                  }
                  className={`w-full sm:w-auto px-6 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-sm ${
                    isApproved &&
                    selectedStudentId &&
                    selectedActivityId &&
                    !isSubmitting &&
                    maxAwardForThisClick > 0
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-200'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Send className="w-3.5 h-3.5" />
                  {isSubmitting ? 'Saving...' : `Award +${customPoints} Points`}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Wallet className="w-5 h-5 text-indigo-600" />
              Monthly Allocation · {currentPeriod}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              One allocation per teacher per calendar month. Unused points expire at month end.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-xl font-black text-slate-900">
                {allocation?.allocatedPoints ?? 0}
              </div>
              <div className="text-[10px] uppercase font-bold text-slate-400">Allocated</div>
            </div>
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3">
              <div className="text-xl font-black text-amber-700">
                {allocation?.usedPoints ?? 0}
              </div>
              <div className="text-[10px] uppercase font-bold text-amber-600">Issued</div>
            </div>
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3">
              <div className="text-xl font-black text-emerald-700">{allocationRemaining}</div>
              <div className="text-[10px] uppercase font-bold text-emerald-600">Remaining</div>
            </div>
          </div>

          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Allocation for this month
              </label>
              <input
                type="number"
                min="0"
                value={allocationAmount}
                onChange={(event) =>
                  setAllocationAmount(Math.max(0, parseInt(event.target.value, 10) || 0))
                }
                className="w-full text-sm px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold"
              />
            </div>
            <button
              type="button"
              onClick={handleAllocationSubmit}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition disabled:opacity-60"
            >
              Save allocation
            </button>
          </div>

          {allocationFeedback && (
            <p
              className={`text-xs font-medium ${
                allocationFeedback.type === 'success' ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {allocationFeedback.message}
            </p>
          )}
        </div>

        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-indigo-600" />
              Activity Records
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Every award must point to one of these recorded activities.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Activity title
              </label>
              <input
                type="text"
                value={activityTitle}
                onChange={(event) => setActivityTitle(event.target.value)}
                placeholder="e.g. Water-cycle group presentation"
                className="w-full text-xs px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Class</label>
              <select
                value={activityClassId}
                onChange={(event) => setActivityClassId(event.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                {classes.map((classroom) => (
                  <option key={classroom.id} value={classroom.id}>
                    {classroom.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Suggested category
              </label>
              <select
                value={activityCategory}
                onChange={(event) => setActivityCategory(event.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                <option value="">No category</option>
                {AWARD_CATEGORIES.map((category) => (
                  <option key={category.value} value={category.value}>
                    {category.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Description (optional)
              </label>
              <input
                type="text"
                value={activityDescription}
                onChange={(event) => setActivityDescription(event.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleActivityCreate}
            disabled={isSubmitting || !activityTitle || !activityClassId}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition disabled:opacity-50"
          >
            Record activity
          </button>

          {activityFeedback && (
            <p
              className={`text-xs font-medium ${
                activityFeedback.type === 'success' ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {activityFeedback.message}
            </p>
          )}

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {activities.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-2">No activities recorded yet.</p>
            ) : (
              activities.map((activity) => (
                <div
                  key={activity.id}
                  className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/60 text-xs flex items-center justify-between gap-2"
                >
                  <span className="font-semibold text-slate-800">{activity.title}</span>
                  <span className="text-[10px] text-slate-500">
                    {activity.category || 'Uncategorised'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-5">
        <div>
          <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Gift className="w-5 h-5 text-indigo-600" />
            School Supply Catalogue
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Teachers may receive supplies and maintain the catalogue. Stock adjustments require a
            recorded reason.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Emoji</label>
            <input
              type="text"
              value={rewardEmoji}
              onChange={(event) => setRewardEmoji(event.target.value)}
              className="w-full text-xs px-2 py-2 border border-slate-200 rounded-xl"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Item name</label>
            <input
              type="text"
              value={rewardName}
              onChange={(event) => setRewardName(event.target.value)}
              placeholder="e.g. Spiral Notebook"
              className="w-full text-xs px-2 py-2 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Cost</label>
            <input
              type="number"
              min="1"
              value={rewardCost}
              onChange={(event) => setRewardCost(parseInt(event.target.value, 10) || 1)}
              className="w-full text-xs px-2 py-2 border border-slate-200 rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Stock</label>
            <input
              type="number"
              min="0"
              value={rewardStock}
              onChange={(event) => setRewardStock(parseInt(event.target.value, 10) || 0)}
              className="w-full text-xs px-2 py-2 border border-slate-200 rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Reason</label>
            <input
              type="text"
              value={rewardReason}
              onChange={(event) => setRewardReason(event.target.value)}
              className="w-full text-xs px-2 py-2 border border-slate-200 rounded-xl"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleRewardCreate}
          disabled={isSubmitting || !rewardName}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition disabled:opacity-50"
        >
          <PlusCircle className="w-3.5 h-3.5" /> Add supply
        </button>

        {rewardFeedback && (
          <p
            className={`text-xs font-medium ${
              rewardFeedback.type === 'success' ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {rewardFeedback.message}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {rewards.map((reward) => (
            <div
              key={reward.id}
              className="p-3.5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-2xl">{reward.emoji}</span>
                <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
                  {reward.pointCost} pts
                </span>
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  {reward.name}
                  {!reward.active && (
                    <span className="text-[9px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-1 rounded">
                      HIDDEN
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Available stock: <span className="font-mono font-bold">{reward.stock}</span>
                </div>
              </div>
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
                  className="w-16 text-xs px-2 py-1 border border-slate-200 rounded-lg font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleStockSave(reward.id, reward.stock)}
                  disabled={isSubmitting}
                  className="text-[10px] font-bold text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => handleRewardActive(reward.id, !reward.active)}
                  disabled={isSubmitting}
                  className="text-[10px] font-bold text-slate-600 hover:bg-slate-100 px-2 py-1 rounded flex items-center gap-1"
                >
                  {reward.active ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  {reward.active ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm">
        <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
          <Clock className="w-5 h-5 text-indigo-600" />
          Recent Awards Given by You ({recentAwards.length})
        </h3>

        {recentAwards.length === 0 ? (
          <p className="text-sm text-slate-400 italic py-4 text-center">
            You have not awarded any points yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {recentAwards.map((award) => (
              <div
                key={award.id}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-100 hover:bg-slate-50 transition text-xs"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{award.student.name}</span>
                    <span className="bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded font-semibold text-[11px]">
                      {award.category || 'AWARD'}
                    </span>
                    {award.activity?.title && (
                      <span className="text-[10px] text-slate-500">{award.activity.title}</span>
                    )}
                  </div>
                  {award.note && <p className="text-slate-500 mt-1">&quot;{award.note}&quot;</p>}
                  <p className="text-slate-400 text-[10px] mt-0.5">
                    {new Date(award.createdAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>

                <div className="font-mono font-black text-emerald-600 text-sm">
                  +{award.amount} pts
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
