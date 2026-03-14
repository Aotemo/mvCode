import re
from typing import List, Dict, Any
from psycopg2.extras import RealDictCursor

def normalize_sql(sql: str) -> str:
    if not sql:
        return ""
    s = re.sub(r"\s+", " ", sql.strip(), flags=re.MULTILINE)
    s = re.sub(r"--.*?$", "", s, flags=re.MULTILINE)
    s = s.lower()
    return s

def fetch_existing_mvs(conn) -> List[Dict[str, Any]]:
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("""
            SELECT m.matviewname as name, m.schemaname,
                   pg_get_viewdef(quote_ident(m.schemaname) || '.' || quote_ident(m.matviewname), true) as viewdef
            FROM pg_matviews m
            WHERE m.schemaname = 'public'
        """)
        return cur.fetchall()

def analyze_reuse(history: List[Dict[str, Any]], conn) -> Dict[str, Any]:
    """
    复用分析：
    - 将历史中的 optimized_sql 与 partial_predicate 归类
    - 检查是否已存在可复用的物化视图（同 predicate / 同投影）
    - 发现多个查询共享同一 predicate 的候选，建议建立共享部分视图
    """
    groups: Dict[str, Dict[str, Any]] = {}
    for item in history:
        predicate = (item.get("partial_predicate") or "").strip() if item.get("view_type") == "partial" else ""
        proj_key = normalize_sql(item.get("optimized_sql") or item.get("view_sql") or "")
        key = f"{predicate}|{proj_key[:120]}"
        if key not in groups:
            groups[key] = {"predicate": predicate, "count": 0, "items": []}
        groups[key]["count"] += 1
        groups[key]["items"].append({
            "id": item.get("id"),
            "view_name": item.get("view_name"),
            "original_sql": item.get("original_sql"),
        })

    existing = fetch_existing_mvs(conn)
    existing_norm = {e["name"]: normalize_sql(e["viewdef"]) for e in existing}

    reuse_suggestions = []
    for key, g in groups.items():
        if g["count"] >= 2 and g["predicate"]:
            matched_mv = None
            for name, viewdef in existing_norm.items():
                if g["predicate"].lower() in viewdef:
                    matched_mv = name
                    break
            reuse_suggestions.append({
                "shared_predicate": g["predicate"],
                "queries_count": g["count"],
                "existing_mv": matched_mv,
                "queries": g["items"]
            })

    return {
        "reuse_candidates": reuse_suggestions,
        "existing_mv_count": len(existing)
    }
