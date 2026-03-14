export interface Metric{
    label:string,
    originalTime:number,
    optimizedTime:number
}

export interface OptimizationResponse{
    view_sql:string
    explanation:string
    view_type?: 'full' | 'partial'
    partial_predicate?: string | null
    optimized_sql?: string | null
    write_sql?: string | null
    recommended_index?: string | null
    view_name?: string | null
    hardware_aware_explanation?: string | null
    hardware_agnostic_explanation?: string | null
    refresh_command?: string | null
    refresh_mode?: string | null
}
