export async function updateMonitoringStatus(
  supabase: any,
  projectId: string
) {
  const [keywordsResult, sourcesResult] = await Promise.all([
    supabase
      .from('project_keywords')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', projectId),

    supabase
      .from('project_sources')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', projectId),
  ])

  if (keywordsResult.error) throw keywordsResult.error
  if (sourcesResult.error) throw sourcesResult.error

  const keywordCount = keywordsResult.count ?? 0
  const sourceCount = sourcesResult.count ?? 0

  console.log('PROJECT SETUP CHECK:', {
    projectId,
    keywordCount,
    sourceCount,
  })

  // Project isn't ready yet
  if (keywordCount === 0 || sourceCount === 0) {
    return 'setup_incomplete'
  }

  // Project has keyword + source → activate it
  const { data, error } = await supabase
    .from('projects')
    .update({
      monitoring_status: 'active',
      updated_at: new Date().toISOString(),
    })
    .eq('id', projectId)
    .eq('monitoring_status', 'setup_incomplete')
    .select()
    .maybeSingle()   

  if (error) {
    console.error('PROJECT ACTIVATION ERROR:', error)
    throw error
  }

  if (data) {
    console.log('PROJECT ACTIVATED:', data)
  } else {
    console.log('PROJECT ALREADY ACTIVE OR NOT ELIGIBLE, SKIPPING:', projectId)
  }

  return 'active'
}