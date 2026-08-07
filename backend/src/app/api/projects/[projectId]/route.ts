import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'
import { updateMonitoringStatus } from '@/lib/projects/updateMonitoringStatus'

const updateSchema = z.object({
  name: z.string().min(2).max(150).optional(),
  clientDescription: z.string().optional(),
  sector: z.string().optional(),
  geography: z.string().optional(),
  productNames: z.array(z.string()).optional(),
  priorityPublications: z.array(z.string()).optional(),
  monitoringStatus: z.enum(['setup_incomplete', 'active', 'paused', 'archived']).optional(),
  icon: z.string().optional(),
})

type Params = { params: { projectId: string } }

/** GET /api/projects/:projectId — full project profile used by Project Detail. */
export async function GET(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    // Automatically activate existing projects
    // if they already have keywords + sources
    await updateMonitoringStatus(
      supabase,
      params.projectId
    )

    const [project, keywords, exclusions, entities, spokespersons, proofPoints, sources, monitoringSettings] =
      await Promise.all([
        supabase.from('projects').select('*').eq('id', params.projectId).single(),
        supabase.from('project_keywords').select('*').eq('project_id', params.projectId),
        supabase.from('project_exclusions').select('*').eq('project_id', params.projectId),
        supabase.from('project_entities').select('*').eq('project_id', params.projectId),
        supabase.from('project_spokespersons').select('*').eq('project_id', params.projectId),
        supabase.from('project_proof_points').select('*').eq('project_id', params.projectId),
        supabase.from('project_sources').select('*, feed_sources(*)').eq('project_id', params.projectId),
        supabase.from('project_monitoring_settings').select('*').eq('project_id', params.projectId).maybeSingle(),
      ])

    if (project.error) throw project.error

    return NextResponse.json({
      project: project.data,
      keywords: keywords.data ?? [],
      exclusions: exclusions.data ?? [],
      entities: entities.data ?? [],
      spokespersons: spokespersons.data ?? [],
      proofPoints: proofPoints.data ?? [],
      sources: sources.data ?? [],
      monitoringSettings: monitoringSettings.data,
    })
  })
}

/** PATCH /api/projects/:projectId — update project fields (partial). */
export async function PATCH(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const body = updateSchema.parse(await request.json())

    const { data, error } = await supabase
      .from('projects')
      .update({
        ...(body.name && { name: body.name }),
        ...(body.clientDescription !== undefined && { client_description: body.clientDescription }),
        ...(body.sector !== undefined && { sector: body.sector }),
        ...(body.geography !== undefined && { geography: body.geography }),
        ...(body.productNames && { product_names: body.productNames }),
        ...(body.priorityPublications && { priority_publications: body.priorityPublications }),
        ...(body.monitoringStatus && { monitoring_status: body.monitoringStatus }),
        ...(body.icon && { icon: body.icon }),
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.projectId)
      .select()
      .single()

    if (error) throw error
    return NextResponse.json({ project: data })
  })
}

/**
 * DELETE /api/projects/:projectId — "Archive project": we never hard-delete
 * a project (its matches/opportunities/directions are historical record),
 * we flip monitoring_status to 'archived' and pause its sources.
 */
export async function DELETE(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const { data, error } = await supabase
      .from('projects')
      .update({ monitoring_status: 'archived', updated_at: new Date().toISOString() })
      .eq('id', params.projectId)
      .select()
      .single()

    if (error) throw error
    return NextResponse.json({ project: data })
  })
}
