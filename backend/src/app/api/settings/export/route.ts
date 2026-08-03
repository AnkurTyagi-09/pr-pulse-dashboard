import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireWorkspaceRole, withErrorHandling, ApiError } from '@/lib/auth'

/**
 * GET /api/settings/export?workspaceId=...
 * Returns a downloadable JSON snapshot of the workspace: workspace
 * metadata, projects, per-project monitoring settings, and the caller's
 * own personal preferences. Any workspace member can export.
 */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const { searchParams } = new URL(request.url)
    const workspaceId = searchParams.get('workspaceId')
    if (!workspaceId) throw new ApiError(400, 'workspaceId is required')

    const { user } = await requireWorkspaceRole(supabase, workspaceId, ['owner', 'admin', 'member'])

    const [{ data: workspace }, { data: projects }, { data: preferences }] = await Promise.all([
      supabase.from('workspaces').select('*').eq('id', workspaceId).single(),
      supabase.from('projects').select('*').eq('workspace_id', workspaceId),
      supabase.from('user_preferences').select('*').eq('user_id', user.id).maybeSingle(),
    ])

    const projectIds = (projects ?? []).map((p) => p.id)
    const { data: monitoringSettings } = projectIds.length
      ? await supabase.from('project_monitoring_settings').select('*').in('project_id', projectIds)
      : { data: [] as unknown[] }

    const exportPayload = {
      exported_at: new Date().toISOString(),
      workspace,
      projects,
      project_monitoring_settings: monitoringSettings,
      your_preferences: preferences,
    }

    return new NextResponse(JSON.stringify(exportPayload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="pr-pulse-export-${workspaceId}.json"`,
      },
    })
  })
}