'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { awardPoints } from '@/lib/services/points';
import { AWARD_CATEGORIES, AwardCategory } from '@/lib/types';

function isAwardCategory(value: string): value is AwardCategory {
  return AWARD_CATEGORIES.some((category) => category.value === value);
}

export async function awardPointsAction(formData: FormData) {
  try {
    const session = await requireRole(['TEACHER']);
    const studentId = (formData.get('studentId') as string)?.trim();
    const activityId = (formData.get('activityId') as string)?.trim();
    const category = ((formData.get('category') as string) || '').trim();
    const amount = Number(formData.get('amount'));
    const note = ((formData.get('note') as string) || '').trim();

    if (!studentId || !activityId || !Number.isInteger(amount) || amount <= 0) {
      return {
        error:
          'Invalid input. Select a student and activity, then enter valid whole-number points.',
      };
    }

    if (!isAwardCategory(category)) {
      return { error: 'Select one of the approved award categories.' };
    }

    if (note.length > 500) {
      return { error: 'The note is too long (maximum 500 characters).' };
    }

    await awardPoints({
      teacherId: session.userId,
      studentId,
      activityId,
      amount,
      category,
      note,
    });

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Failed to award points' };
  }
}
