export async function updateMonitoringStatus(
  supabase: any,
  projectId: string
) {
  const [keywords, sources, settings] = await Promise.all([
    supabase
      .from('project_keywords')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', projectId),

    supabase
      .from('project_sources')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', projectId),

    supabase
      .from('project_monitoring_settings')
      .select('project_id')
      .eq('project_id', projectId)
      .maybeSingle(),
  ])

  if (keywords.error) throw keywords.error
  if (sources.error) throw sources.error
  if (settings.error) throw settings.error

  const isReady =
    (keywords.count ?? 0) > 0 &&
    (sources.count ?? 0) > 0 &&
    Boolean(settings.data)

  if (!isReady) {
    return
  }

  const { error } = await supabase
    .from('projects')
    .update({
      monitoring_status: 'active',
      updated_at: new Date().toISOString(),
    })
    .eq('id', projectId)
    .eq('monitoring_status', 'setup_incomplete')

  if (error) throw error
}