import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';

// Shared by the queues the team works by hand on Atyant data (invites, hire leads, session requests).

export function objectId(id: string) {
  if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid id');
  return new Types.ObjectId(id);
}

// Who did it, as shown back in OPS.
export const opsName = (user: { name?: string; email?: string }) => user?.name || user?.email || 'ops';

export const clampLimit = (limit: number, max = 500) => Math.min(Math.max(limit || 100, 1), max);

// Only the fields OPS shows, so whole user docs (password hashes etc.) never leave Mongo.
export const lookupUser = (localField: string, as: string, fields: string[]) => ({
  $lookup: {
    from: 'users', localField, foreignField: '_id', as,
    pipeline: [{ $project: Object.fromEntries(fields.map((f) => [f, 1])) }],
  },
});

export const personName = (u: any) => u?.name || u?.username || 'Unknown';
