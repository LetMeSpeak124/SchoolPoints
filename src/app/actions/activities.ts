'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { AWARD_CATEGORIES, AwardCategory } from '@/lib/types';

export async function createActivityAction(formData: FormData) {
  try {
    const session = await requireRole(['ADMIN', 'TEACHER']);
    const title = (formData.get('title') as string)?.trim();
    const description = ((formData.get('description') as string) || '').trim();
    const rawCategory = ((formData.get('category') as string) || '').trim();
    const classroomId = ((formData.get('classroomId') as string) || '').trim() || null;

    if (!title || title.length > 150) {
      return { error: 'Please provide a valid activity title (1-150 characters).' };
    }
    if (description.length > 1000) {
      return { error: 'Description is too long (maximum 1000 characters).' };
    }

    let category: AwardCategory | null = null;
    if (rawCategory) {
      if (!AWARD_CATEGORIES.some((item) => item.value === rawCategory)) {
        return { error: 'Select an approved award category.' };
      }
      category = rawCategory as AwardCategory;
    }

    if (!classroomId) {
      return { error: 'Select the class this activity belongs to.' };
    }

    const classroom = await prisma.classroom.findUnique({ where: { id: classroomId } });
    if (!classroom) {
      return { error: 'Invalid classroom' };
    }

    if (session.role === 'TEACHER' && classroom.teacherId !== session.userId) {
      return { error: 'You can only create activities for your own classes.' };
    }

    await prisma.$transaction(async (tx) => {
      const activity = await tx.activity.create({
        data: {
          title,
          description: description || null,
          category,
          classroomId,
          createdById: session.userId,
        },
      });

      await logAudit(tx, {
        actorId: session.userId,
        action: 'ACTIVITY_CREATED',
        entityType: 'Activity',
        entityId: activity.id,
        details: { title, category, classroomId },
      });
    });

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Failed to create activity' };
  }
}
