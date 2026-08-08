import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling, ApiError } from '@/lib/auth'

const createProjectSchema = z.object({
  workspaceId: z.string().uuid(),
  name: z.string().min(2).max(150),
  clientDescription: z.string().optional(),
  sector: z.string().optional(),
  geography: z.string().optional(),
  icon: z.string().optional(),
})

/**
 * GET /api/projects?workspaceId=... — list projects for a workspace.
 * Excludes archived projects — DELETE on this resource is a soft-delete
 * (see [projectId]/route.ts) that flips monitoring_status to 'archived'
 * rather than removing the row, so this list must filter that status out
 * or "deleted" projects reappear on next load.
 */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const { searchParams } = new URL(request.url)
    const workspaceId = searchParams.get('workspaceId')
    if (!workspaceId) throw new ApiError(400, 'workspaceId is required')

    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .eq('workspace_id', workspaceId)
      .neq('monitoring_status', 'archived')
      .order('created_at', { ascending: false })

    if (error) throw error
    return NextResponse.json({ projects: data })
  })
}

/**
 * POST /api/projects — create a project and its default monitoring settings.
 * New projects start as 'setup_incomplete' until keywords + at least one
 * source have been added (see /health route for the completeness check).
 */
export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)
    const body = createProjectSchema.parse(await request.json())

    const { data: project, error } = await supabase
      .from('projects')
      .insert({
        workspace_id: body.workspaceId,
        name: body.name,
        client_description: body.clientDescription,
        sector: body.sector,
        geography: body.geography,
        icon: body.icon ?? 'hub',
        monitoring_status: 'setup_incomplete',
        created_by: user.id,
      })
      .select()
      .single()

    if (error) throw error

    await supabase.from('project_monitoring_settings').insert({ project_id: project.id })
    await supabase.from('project_members').insert({ project_id: project.id, user_id: user.id, role: 'owner' })

    return NextResponse.json({ project }, { status: 201 })
  })
}