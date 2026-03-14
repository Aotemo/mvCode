def get_all_tables_schema(conn):
    """
    获取数据库中所有表的简要结构 (DDL 风格)，
    用于发送给 LLM 作为上下文。
    """
    schema_output = []

    # 使用 context manager 确保 cursor 关闭，但 connection 由外部传入不在此关闭
    with conn.cursor() as cur:
        # 1. 获取所有 public 下的普通表
        cur.execute("""
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public'
            AND table_type = 'BASE TABLE'
        """)
        tables = cur.fetchall()

        for table in tables:
            table_name = table[0]
            # 2. 获取每个表的列信息
            cur.execute("""
                SELECT column_name, data_type
                FROM information_schema.columns
                WHERE table_name = %s
                ORDER BY ordinal_position
            """, (table_name,))
            columns = cur.fetchall()

            # 3. 格式化为 DDL 风格的字符串供 LLM 阅读
            # 例如: column_name integer
            cols_desc = ",\n  ".join([f"{col[0]} {col[1]}" for col in columns])
            table_ddl = f"CREATE TABLE {table_name} (\n  {cols_desc}\n);"
            schema_output.append(table_ddl)

    if not schema_output:
        return "No tables found in public schema."

    return "\n\n".join(schema_output)


def get_table_list_with_columns(conn):
    """
    获取所有表的详细信息（表名、列名、类型、是否可空），
    用于前端的SQL编辑器和智能补全。
    """
    tables_output = []

    with conn.cursor() as cur:
        # 1. 获取所有 public 下的普通表
        cur.execute("""
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public'
            AND table_type = 'BASE TABLE'
            ORDER BY table_name
        """)
        tables = cur.fetchall()

        for table in tables:
            table_name = table[0]
            # 2. 获取每个表的列信息
            cur.execute("""
                SELECT column_name, data_type, is_nullable
                FROM information_schema.columns
                WHERE table_name = %s
                ORDER BY ordinal_position
            """, (table_name,))
            columns = cur.fetchall()

            tables_output.append({
                "name": table_name,
                "columns": [
                    {
                        "name": col[0],
                        "type": col[1],
                        "nullable": col[2] == 'YES'
                    }
                    for col in columns
                ]
            })

    return tables_output

def get_database_list(conn):
    """获取当前服务器上的所有数据库名称"""
    with conn.cursor() as cur:
        cur.execute("SELECT datname FROM pg_database WHERE datistemplate = false;")
        rows = cur.fetchall()
        return [row[0] for row in rows]

def get_db_server_environment(conn):
    env = {}
    with conn.cursor() as cur:
        try:
            cur.execute("SELECT current_database(), current_user")
            row = cur.fetchone()
            env["database"] = row[0]
            env["user"] = row[1]
        except Exception:
            pass

        try:
            cur.execute("SELECT version()")
            env["version"] = cur.fetchone()[0]
        except Exception:
            pass

        try:
            cur.execute("SHOW server_version")
            env["server_version"] = cur.fetchone()[0]
        except Exception:
            pass

        try:
            cur.execute("SHOW server_version_num")
            env["server_version_num"] = cur.fetchone()[0]
        except Exception:
            pass

        try:
            setting_names = [
                "max_connections",
                "shared_buffers",
                "work_mem",
                "maintenance_work_mem",
                "effective_cache_size",
                "random_page_cost",
                "effective_io_concurrency",
                "max_parallel_workers",
                "max_parallel_workers_per_gather",
                "max_worker_processes",
                "max_wal_size",
                "checkpoint_timeout",
                "jit",
            ]
            cur.execute(
                """
                SELECT name, setting, unit
                FROM pg_settings
                WHERE name = ANY(%s)
                ORDER BY name
                """,
                (setting_names,),
            )
            rows = cur.fetchall()
            env["settings"] = {name: f"{setting}{unit or ''}" for (name, setting, unit) in rows}
        except Exception:
            pass

        try:
            cur.execute(
                """
                SELECT extname, extversion
                FROM pg_extension
                ORDER BY extname
                """
            )
            env["extensions"] = [{"name": r[0], "version": r[1]} for r in cur.fetchall()]
        except Exception:
            pass

        try:
            cur.execute(
                """
                SELECT relname, seq_scan, idx_scan, n_live_tup, 
                       to_char(last_analyze, 'YYYY-MM-DD HH24:MI:SS') AS last_analyze
                FROM pg_stat_user_tables
                ORDER BY n_live_tup DESC
                LIMIT 50
                """
            )
            rows = cur.fetchall()
            env["table_stats"] = [
                {
                    "table": r[0],
                    "seq_scan": r[1],
                    "idx_scan": r[2],
                    "rows": r[3],
                    "last_analyze": r[4],
                }
                for r in rows
            ]
        except Exception:
            pass

        try:
            cur.execute(
                """
                SELECT tablename, indexname, indexdef
                FROM pg_indexes
                WHERE schemaname = 'public'
                ORDER BY tablename
                """
            )
            rows = cur.fetchall()
            env["indexes"] = [
                {"table": r[0], "name": r[1], "def": r[2]}
                for r in rows
            ]
        except Exception:
            pass

        try:
            cur.execute(
                """
                WITH hot AS (
                    SELECT relname
                    FROM pg_stat_user_tables
                    ORDER BY n_live_tup DESC
                    LIMIT 50
                )
                SELECT schemaname, tablename, attname,
                       null_frac, avg_width, n_distinct,
                       most_common_vals, most_common_freqs,
                       histogram_bounds, correlation
                FROM pg_stats
                WHERE schemaname = 'public'
                  AND tablename IN (SELECT relname FROM hot)
                ORDER BY tablename, attname
                """
            )
            rows = cur.fetchall()
            env["column_stats"] = [
                {
                    "schema": r[0],
                    "table": r[1],
                    "column": r[2],
                    "null_frac": float(r[3]) if r[3] is not None else None,
                    "avg_width": int(r[4]) if r[4] is not None else None,
                    "n_distinct": float(r[5]) if r[5] is not None else None,
                    "most_common_vals": str(r[6]) if r[6] is not None else None,
                    "most_common_freqs": str(r[7]) if r[7] is not None else None,
                    "histogram_bounds": str(r[8]) if r[8] is not None else None,
                    "correlation": float(r[9]) if r[9] is not None else None,
                }
                for r in rows
            ]
        except Exception:
            pass

    return env
