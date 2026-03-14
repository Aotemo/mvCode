from psycopg2.extras import RealDictCursor
import re

def get_mv_list(conn):
    """
    查询当前数据库中所有的物化视图及其状态、大小
    """
    # 核心修改：关联 pg_stat_user_tables 获取 last_analyze 作为刷新时间
    sql = """
    SELECT 
        m.matviewname as name,
        m.ispopulated as is_populated,
        pg_size_pretty(pg_total_relation_size(quote_ident(m.schemaname) || '.' || quote_ident(m.matviewname))) as size,
        -- 将 last_analyze 格式化为字符串，如果为空则返回 null
        to_char(s.last_analyze, 'YYYY-MM-DD HH24:MI:SS') as last_refresh
    FROM pg_matviews m
    LEFT JOIN pg_stat_user_tables s ON m.schemaname = s.schemaname AND m.matviewname = s.relname
    WHERE m.schemaname = 'public'
    ORDER BY m.matviewname;
    """
    
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute(sql)
        rows = cur.fetchall()
        return rows

def _has_unique_index(conn, mv_name: str) -> bool:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT indexname, indexdef
            FROM pg_indexes
            WHERE schemaname = 'public' AND tablename = %s
            """,
            (mv_name,),
        )
        rows = cur.fetchall()
        for _, indexdef in rows:
            if "UNIQUE INDEX" in indexdef.upper():
                return True
        return False

def _try_create_index(conn, index_sql: str, mv_name: str) -> bool:
    if not index_sql:
        return False
    sql = index_sql.strip()
    if not re.match(r"^CREATE\s+UNIQUE\s+INDEX\b", sql, re.IGNORECASE):
        return False
    if not re.search(rf"(?i)\sON\s+\"?{re.escape(mv_name)}\"?\b", sql):
        return False
    with conn.cursor() as cur:
        try:
            cur.execute(sql)
            conn.commit()
            return True
        except Exception:
            conn.rollback()
            return False

def refresh_mv(conn, mv_name: str, concurrently: bool = False, recommended_index: str | None = None):
    """刷新指定的物化视图，必要时为并发刷新创建唯一索引"""
    with conn.cursor() as cur:
        if concurrently:
            if not _has_unique_index(conn, mv_name):
                created = _try_create_index(conn, recommended_index or "", mv_name)
                if not created and not _has_unique_index(conn, mv_name):
                    concurrently = False
        concurrent_clause = "CONCURRENTLY" if concurrently else ""
        cur.execute(f"REFRESH MATERIALIZED VIEW {concurrent_clause} \"{mv_name}\";")
        cur.execute(f"ANALYZE \"{mv_name}\";")
        conn.commit()

def drop_mv(conn, mv_name: str):
    """删除物化视图"""
    with conn.cursor() as cur:
        cur.execute(f"DROP MATERIALIZED VIEW IF EXISTS \"{mv_name}\";")
        conn.commit()
