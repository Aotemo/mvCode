def run_benchmark(conn, sql: str):
    """
    使用 Explain Analyze 获取真实的数据库执行时间 (Execution Time)
    不包含网络传输时间，数据更纯净。
    """
    with conn.cursor() as cur:
        # 强制 JSON 格式以便解析
        try:
            # ================= 并行参数设置 =================
            # 1. 允许使用的最大并行进程数
            cur.execute("SET max_parallel_workers_per_gather = 16;") 
            cur.execute("SET max_parallel_workers = 16;")
            
            # 2. 降低并行门槛 (强制小表也走并行，确保测试效果)
            cur.execute("SET min_parallel_table_scan_size = '0kB';")
            cur.execute("SET min_parallel_index_scan_size = '0kB';")

            # 执行真实的压测
            cur.execute(f"EXPLAIN (ANALYZE, FORMAT JSON) {sql}")
            plan_result = cur.fetchone()[0][0]
            
            return {
                "execution_time": plan_result['Execution Time'], # 毫秒
                "planning_time": plan_result['Planning Time'],
                "total_cost": plan_result['Plan']['Total Cost']
            }
        except Exception as e:
            conn.rollback()
            raise e