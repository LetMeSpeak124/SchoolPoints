'use client';

import { useState, useTransition } from 'react';
import { redeemRewardAction, cancelMyRedemptionAction } from '@/app/actions/student';
import { createDisputeAction } from '@/app/actions/disputes';
import { MAX_REDEMPTION_QUANTITY } from '@/lib/types';
import {
  Award,
  CheckCircle2,
  Clock,
  Gift,
  History,
  Sparkles,
  AlertCircle,
  ShoppingBag,
  MapPin,
  Flag,
  Scale,
} from 'lucide-react';

interface StudentDashboardProps {
  student: {
    id: string;
    name: string;
    username: string;
    classroom?: {
      name: string;
    } | null;
  };
  balance: number;
  ledger: Array<{
    id: string;
    amount: number;
    type: string;
    category: string | null;
    note: string | null;
    createdAt: string | Date;
    awardedBy?: { name: string } | null;
    activity?: { id: string; title: string } | null;
  }>;
  redemptions: Array<{
    id: string;
    pointCost: number;
    quantity: number;
    status: string;
    createdAt: string | Date;
    expiresAt?: string | Date | null;
    reward: {
      name: string;
      emoji: string;
    };
  }>;
  rewards: Array<{
    id: string;
    name: string;
    emoji: string;
    pointCost: number;
    stock: number;
  }>;
  disputes: Array<{
    id: string;
    targetType: string;
    targetId: string;
    reason: string;
    status: string;
    resolution: string | null;
    createdAt: string | Date;
  }>;
  collectionLocation: string;
}

export function StudentDashboard({
  student,
  balance,
  ledger,
  redemptions,
  rewards,
  disputes,
  collectionLocation,
}: StudentDashboardProps) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  // Find next reward target: lowest cost reward that student cannot yet afford
  const sortedRewards = [...rewards]
    .filter((reward) => reward.stock > 0)
    .sort((a, b) => a.pointCost - b.pointCost);
  const nextTarget = sortedRewards.find((r) => r.pointCost > balance);

  let progressPercent = 100;
  let pointsNeeded = 0;
  if (nextTarget) {
    progressPercent = Math.min(100, Math.max(5, Math.round((balance / nextTarget.pointCost) * 100)));
    pointsNeeded = nextTarget.pointCost - balance;
  }

  const quantityFor = (rewardId: string, stock: number) => {
    const requested = quantities[rewardId] ?? 1;
    return Math.min(Math.max(1, requested), stock, MAX_REDEMPTION_QUANTITY);
  };

  const handleRedeem = (rewardId: string, rewardName: string, pointCost: number, stock: number) => {
    setFeedback(null);
    const quantity = quantityFor(rewardId, stock);

    startTransition(async () => {
      // The quoted cost is sent with the request so the server can reject a
      // stale price instead of silently charging the new one (BR-11).
      const res = await redeemRewardAction(rewardId, quantity, pointCost);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({
          message: `Requested ${quantity} x ${rewardName} for ${pointCost * quantity} points. Show the request reference at the collection point.`,
          type: 'success',
        });
      }
    });
  };

  const handleCancelRedemption = (redemptionId: string, rewardName: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await cancelMyRedemptionAction(redemptionId);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({
          message: `Cancelled ${rewardName}. Your points and the reserved stock were restored.`,
          type: 'success',
        });
      }
    });
  };

  const handleDispute = (targetType: 'AWARD' | 'REDEMPTION', targetId: string) => {
    setFeedback(null);
    const reason = window.prompt(
      'Describe the issue for the administrator (at least 5 characters):'
    );
    if (!reason) return;

    const formData = new FormData();
    formData.append('targetType', targetType);
    formData.append('targetId', targetId);
    formData.append('reason', reason);

    startTransition(async () => {
      const res = await createDisputeAction(formData);
      if (res?.error) {
        setFeedback({ message: res.error, type: 'error' });
      } else {
        setFeedback({
          message: 'Dispute submitted. An administrator will review it.',
          type: 'success',
        });
      }
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'REQUESTED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
            <Clock className="w-3 h-3" /> Requested
          </span>
        );
      case 'READY':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" /> Ready for Pickup
          </span>
        );
      case 'COLLECTED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
            <CheckCircle2 className="w-3 h-3" /> Collected
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
            <AlertCircle className="w-3 h-3" /> Cancelled & Refunded
          </span>
        );
      case 'EXPIRED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-200 text-slate-700 border border-slate-300">
            <Clock className="w-3 h-3" /> Expired & Refunded
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto py-4">
      {/* Welcome & Balance Hero */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 bg-gradient-to-br from-indigo-600 via-indigo-700 to-purple-800 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 -mt-8 -mr-8 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none" />
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur text-xs font-medium text-indigo-100 mb-3">
              🎒 {student.classroom?.name || 'Classroom Student'}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
              Hello, {student.name}!
            </h2>
            <p className="text-indigo-100 text-sm mt-1 max-w-md">
              Keep up the great work in class! Earn points from your teachers for completed
              activities, participation, and personal improvement.
            </p>
          </div>

          {/* Next Goal Progress */}
          <div className="mt-6 pt-5 border-t border-white/20">
            {nextTarget ? (
              <div>
                <div className="flex justify-between items-center text-xs font-semibold text-indigo-100 mb-2">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    Next Goal: {nextTarget.emoji} {nextTarget.name} ({nextTarget.pointCost} pts)
                  </span>
                  <span className="bg-white/20 px-2 py-0.5 rounded text-white font-mono">
                    {pointsNeeded} more pt{pointsNeeded > 1 ? 's' : ''} to go!
                  </span>
                </div>
                <div className="w-full bg-black/20 rounded-full h-3 overflow-hidden p-0.5">
                  <div
                    className="bg-gradient-to-r from-amber-400 to-amber-300 h-full rounded-full transition-all duration-500 shadow-sm"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                <Sparkles className="w-5 h-5 text-amber-300" />
                You have enough points to redeem any item in the school catalog! 🌟
              </div>
            )}
          </div>
        </div>

        {/* Current Balance Card */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm flex flex-col justify-between items-center text-center">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center text-2xl mb-2">
            ⭐
          </div>
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Current Balance
            </span>
            <div className="text-5xl font-extrabold text-slate-900 tracking-tight my-1">
              {balance}
            </div>
            <p className="text-xs text-slate-500 font-medium">Available School Points</p>
          </div>
          <div className="mt-4 pt-4 border-t border-slate-100 w-full flex justify-around text-xs text-slate-500">
            <div>
              <span className="font-bold text-slate-700">{ledger.filter((l) => l.type === 'AWARD').length}</span> Awards
            </div>
            <div>
              <span className="font-bold text-slate-700">{redemptions.length}</span> Redemptions
            </div>
          </div>
        </div>
      </div>

      {/* Feedback message banner */}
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

      {/* Rewards Catalog */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Gift className="w-5 h-5 text-indigo-600" />
              School Supplies Catalog
            </h3>
            <p className="text-xs text-slate-500">
              Redeem your hard-earned points for school supplies. Requests are reserved for{' '}
              <strong>72 hours</strong>; uncollected requests expire and are refunded automatically.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {rewards.map((reward) => {
            const quantity = quantityFor(reward.id, reward.stock);
            const totalCost = reward.pointCost * quantity;
            const canAfford = balance >= totalCost;
            const inStock = reward.stock > 0;
            const isRedeemable = canAfford && inStock && !isPending;

            return (
              <div
                key={reward.id}
                className={`bg-white rounded-2xl p-5 border transition-all duration-200 flex flex-col justify-between relative shadow-sm ${
                  isRedeemable
                    ? 'border-slate-200 hover:border-indigo-300 hover:shadow-md'
                    : 'border-slate-100 opacity-90'
                }`}
              >
                {/* Emoji & Stock */}
                <div className="flex justify-between items-start mb-3">
                  <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-2xl">
                    {reward.emoji}
                  </div>
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                      reward.stock > 3
                        ? 'bg-slate-100 text-slate-600 border-slate-200'
                        : reward.stock > 0
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-rose-100 text-rose-800 border-rose-200'
                    }`}
                  >
                    {reward.stock > 0 ? `${reward.stock} in stock` : 'Out of stock'}
                  </span>
                </div>

                {/* Details */}
                <div className="mb-4">
                  <h4 className="font-bold text-slate-800 text-sm leading-snug">
                    {reward.name}
                  </h4>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-lg font-black text-indigo-600">
                      {reward.pointCost}
                    </span>
                    <span className="text-xs text-slate-500 font-semibold">points each</span>
                  </div>
                </div>

                {/* Quantity */}
                <div className="mb-3 flex items-center justify-between gap-2">
                  <label
                    htmlFor={`quantity-${reward.id}`}
                    className="text-[11px] font-semibold text-slate-500"
                  >
                    Quantity
                  </label>
                  <input
                    id={`quantity-${reward.id}`}
                    type="number"
                    min={1}
                    max={Math.min(reward.stock, MAX_REDEMPTION_QUANTITY)}
                    value={quantity}
                    onChange={(event) => {
                      const parsed = parseInt(event.target.value, 10) || 1;
                      setQuantities({
                        ...quantities,
                        [reward.id]: Math.min(
                          Math.max(1, parsed),
                          Math.max(1, Math.min(reward.stock, MAX_REDEMPTION_QUANTITY))
                        ),
                      });
                    }}
                    disabled={!inStock}
                    className="w-16 text-xs px-2 py-1 border border-slate-200 rounded-lg font-mono text-right disabled:bg-slate-50"
                  />
                </div>

                {quantity > 1 && (
                  <p className="text-[10px] text-slate-500 mb-2 text-right">
                    Total: <span className="font-mono font-bold">{totalCost}</span> pts
                  </p>
                )}

                {/* Redeem Button */}
                <button
                  onClick={() => handleRedeem(reward.id, reward.name, reward.pointCost, reward.stock)}
                  disabled={!isRedeemable}
                  className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    isRedeemable
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm hover:shadow'
                      : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  {!inStock
                    ? 'Out of Stock'
                    : !canAfford
                    ? `Need ${totalCost - balance} more pts`
                    : quantity > 1
                    ? `Request ${quantity} for ${totalCost} pts`
                    : 'Redeem Now'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Two columns: Redemptions and Append-Only History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-4">
        {/* Active & Past Redemptions */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
          <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
            <Gift className="w-5 h-5 text-indigo-600" />
            My Redemptions ({redemptions.length})
          </h3>

          {redemptions.length === 0 ? (
            <p className="text-sm text-slate-400 italic py-6 text-center">
              No rewards redeemed yet. Choose a reward above once you have enough points!
            </p>
          ) : (
            <div className="space-y-3">
              {redemptions.map((redemption) => (
                <div
                  key={redemption.id}
                  className="p-3.5 rounded-xl border border-slate-100 hover:bg-slate-50 transition"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">{redemption.reward.emoji}</span>
                      <div>
                        <p className="text-sm font-bold text-slate-800">
                          {redemption.reward.name}
                          {redemption.quantity > 1 && (
                            <span className="ml-1.5 text-xs font-semibold text-slate-500">
                              × {redemption.quantity}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-400">
                          {new Date(redemption.createdAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          • -{redemption.pointCost} pts
                        </p>
                        <p className="text-[10px] text-slate-400 mt-0.5 font-mono break-all">
                          Ref: {redemption.id}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      {getStatusBadge(redemption.status)}
                      <div className="flex items-center gap-1.5">
                        {(redemption.status === 'REQUESTED' || redemption.status === 'READY') && (
                          <button
                            type="button"
                            onClick={() =>
                              handleCancelRedemption(redemption.id, redemption.reward.name)
                            }
                            disabled={isPending}
                            className="text-[10px] font-bold text-rose-600 hover:text-rose-800 hover:bg-rose-50 px-2 py-0.5 rounded transition"
                          >
                            Cancel &amp; refund
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDispute('REDEMPTION', redemption.id)}
                          disabled={isPending}
                          className="text-[10px] font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 px-2 py-0.5 rounded transition inline-flex items-center gap-1"
                        >
                          <Flag className="w-3 h-3" /> Report
                        </button>
                      </div>
                    </div>
                  </div>

                  {(redemption.status === 'REQUESTED' || redemption.status === 'READY') && (
                    <div className="mt-2 flex items-start gap-1.5 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                      <MapPin className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                      {redemption.status === 'READY' ? (
                        <span>
                          Ready for pickup at <strong>{collectionLocation}</strong>. Show this
                          request reference and your school ID.
                        </span>
                      ) : (
                        <span>
                          Pickup location: <strong>{collectionLocation}</strong>. You will see a
                          Ready status here once an administrator prepares your item.
                        </span>
                      )}
                    </div>
                  )}

                  {redemption.expiresAt &&
                    (redemption.status === 'REQUESTED' || redemption.status === 'READY') && (
                      <p className="text-[10px] text-amber-700 mt-1.5">
                        Collect by{' '}
                        {new Date(redemption.expiresAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Append-Only Points Ledger History */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
          <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
            <History className="w-5 h-5 text-indigo-600" />
            Points Ledger History
          </h3>

          {ledger.length === 0 ? (
            <p className="text-sm text-slate-400 italic py-6 text-center">
              No ledger transactions yet.
            </p>
          ) : (
            <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
              {ledger.map((entry) => {
                const isPositive = entry.amount > 0;
                return (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between p-3 rounded-xl border border-slate-100 hover:bg-slate-50 transition"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                            entry.type === 'AWARD'
                              ? 'bg-emerald-100 text-emerald-800'
                              : entry.type === 'REFUND'
                              ? 'bg-blue-100 text-blue-800'
                              : entry.type === 'REVERSAL'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {entry.type}
                        </span>
                        {entry.category && (
                          <span className="text-xs font-medium text-slate-600">
                            {entry.category}
                          </span>
                        )}
                      </div>
                      {entry.note && (
                        <p className="text-xs text-slate-600 mt-1 font-normal">
                          &quot;{entry.note}&quot;
                        </p>
                      )}
                      {entry.activity?.title && (
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Activity: {entry.activity.title}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {new Date(entry.createdAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {entry.awardedBy && ` • Awarded by ${entry.awardedBy.name}`}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <div
                        className={`text-base font-extrabold font-mono ${
                          isPositive ? 'text-emerald-600' : 'text-slate-500'
                        }`}
                      >
                        {isPositive ? `+${entry.amount}` : entry.amount}
                      </div>
                      {entry.type === 'AWARD' && (
                        <button
                          type="button"
                          onClick={() => handleDispute('AWARD', entry.id)}
                          disabled={isPending}
                          title="Report an issue with this award"
                          className="text-slate-400 hover:text-rose-600 p-1 rounded transition"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Disputes */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Scale className="w-5 h-5 text-indigo-600" />
              My Reports ({disputes.length})
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Reports about awards or redemptions are reviewed by an administrator.
            </p>
          </div>
        </div>

        {disputes.length === 0 ? (
          <p className="text-sm text-slate-400 italic py-4 text-center">
            You have not reported any issues.
          </p>
        ) : (
          <div className="space-y-2.5">
            {disputes.map((dispute) => (
              <div
                key={dispute.id}
                className="p-3 rounded-xl border border-slate-100 text-xs flex items-start justify-between gap-3"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-semibold text-[11px]">
                      {dispute.targetType}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 break-all">
                      {dispute.targetId}
                    </span>
                  </div>
                  <p className="text-slate-600 mt-1">{dispute.reason}</p>
                  {dispute.resolution && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Resolution: {dispute.resolution}
                    </p>
                  )}
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {new Date(dispute.createdAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <span
                  className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold border flex-shrink-0 ${
                    dispute.status === 'OPEN'
                      ? 'bg-amber-100 text-amber-800 border-amber-200'
                      : dispute.status === 'RESOLVED'
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : 'bg-slate-200 text-slate-600 border-slate-300'
                  }`}
                >
                  {dispute.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
