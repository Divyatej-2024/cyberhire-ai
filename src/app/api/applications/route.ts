import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';

const statuses = ['applied', 'interview', 'assessment', 'offer', 'rejected', 'withdrawn', 'saved'];
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function currentUser() {
  const session = await getServerSession(authOptions);
  const identity = (session as { applicationIdentity?: { provider?: string; subject?: string } } | null)?.applicationIdentity;
  if (!identity?.provider || !identity.subject) return null;
  const mapping = await prisma.authIdentity.findUnique({
    where: { provider_subject: { provider: identity.provider, subject: identity.subject } },
    select: { user: { select: { id: true } } },
  });
  return mapping?.user ?? null;
}

export async function GET(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return reply({ success: false, error: 'Account required' }, 401);
    const status = request.nextUrl.searchParams.get('status')?.toLowerCase();
    if (status && !statuses.includes(status)) return reply({ success: false, error: 'Invalid status' }, 400);
    const rows = await prisma.application.findMany({
      where: { userId: user.id, ...(status ? { status } : {}) },
      include: { job: { select: { company: true, title: true } } },
      orderBy: { appliedAt: 'desc' }, take: 100,
    });
    return reply({ success: true, data: rows.map(row => ({ ...row, company: row.job.company, role: row.job.title })) });
  } catch {
    return reply({ success: false, error: 'Unable to load applications' }, 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return reply({ success: false, error: 'Account required' }, 401);
    const body = await request.json().catch(() => null);
    if (!body || typeof body.jobId !== 'string' || !body.jobId.trim() ||
        (body.status !== undefined && !statuses.includes(body.status)) ||
        (body.notes !== undefined && (typeof body.notes !== 'string' || body.notes.length > 10000))) {
      return reply({ success: false, error: 'Invalid application' }, 400);
    }
    const job = await prisma.job.findUnique({ where: { id: body.jobId }, select: { id: true } });
    if (!job) return reply({ success: false, error: 'Job not found' }, 404);
    const row = await prisma.application.create({ data: {
      userId: user.id, jobId: job.id, status: body.status ?? 'applied', notes: body.notes ?? '', attachments: [],
    } });
    return reply({ success: true, data: row }, 201);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002')
      return reply({ success: false, error: 'Application already exists' }, 409);
    return reply({ success: false, error: 'Unable to save application' }, 500);
  }
}
