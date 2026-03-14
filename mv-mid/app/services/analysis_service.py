import re
import uuid
from app.services.benchmark_service import run_benchmark

def parse_original_sql(conn, sql: str):
    """
    Step 1: 解析原始 SQL
    利用 PostgreSQL 的 EXPLAIN 获取涉及的表和操作类型
    """
    with conn.cursor() as cur:
        try:
            # 使用 EXPLAIN (FORMAT JSON) 获取查询计划树
            cur.execute(f"EXPLAIN (FORMAT JSON) {sql}")
            plan = cur.fetchone()[0][0]['Plan']
            
            # 递归提取所有表名和节点类型
            tables = set()
            operations = set()
            
            def traverse(node):
                if 'Relation Name' in node:
                    tables.add(node['Relation Name'])
                if 'Node Type' in node:
                    operations.add(node['Node Type'])
                if 'Plans' in node:
                    for child in node['Plans']:
                        traverse(child)
            
            traverse(plan)
            
            # 判断查询类型
            q_type = "Simple Query"
            if "Aggregate" in operations:
                q_type = "Aggregation (OLAP)"
            elif "Join" in str(operations): # 包含各种 Join
                q_type = "Complex Join"
                
            return {
                "tables": list(tables),
                "operations": list(operations),
                "type": q_type,
                "table_count": len(tables)
            }
        except Exception as e:
            # 解析失败（可能是SQL语法错），返回基础信息
            return {
                "tables": [],
                "operations": [],
                "type": "Unknown",
                "error": str(e)
            }

def dry_run_and_estimate(conn, view_sql: str, original_sql: str, optimized_sql: str = None):
    """
    Step 3 & 4: 语法验证与代价估算
    核心技巧：在事务中创建视图 -> 评估 -> 回滚 (Rollback)
    这样不会真的在数据库留下垃圾
    """
    result = {
        "valid": False,
        "error": None,
        "original_cost": 0,
        "optimized_cost": 0,
        "improvement": 0
    }
    
    try:
        view_sql_stripped = (view_sql or "").strip()
        if not re.match(r"^CREATE\s+MATERIALIZED\s+VIEW\b", view_sql_stripped, re.IGNORECASE):
            raise ValueError("view_sql必须是单条CREATE MATERIALIZED VIEW语句")
        view_sql_no_trailing = re.sub(r";\s*$", "", view_sql_stripped)
        if ";" in view_sql_no_trailing:
            raise ValueError("view_sql只能包含单条SQL语句")

        # 开启一个事务，最后回滚
        # 注意：这里我们手动管理 cursor 的事务
        with conn.cursor() as cur:
            # 1. 获取原始 SQL 代价
            cur.execute(f"EXPLAIN (FORMAT JSON) {original_sql}")
            base_plan = cur.fetchone()[0][0]['Plan']
            result["original_cost"] = base_plan['Total Cost']
            
            # 2. 尝试执行 LLM 生成的视图 SQL (Dry Run)
            # 为了防止名字冲突，我们临时改个名字，或者就在事务里跑
            # 假设 view_sql 是 "CREATE MATERIALIZED VIEW xxx AS ..."
            # 我们需要提取出视图名，以便后面 EXPLAIN 查询它
            match = re.search(r"CREATE\s+MATERIALIZED\s+VIEW\s+([a-zA-Z_][a-zA-Z0-9_]*)", view_sql_no_trailing, re.IGNORECASE)
            original_view_name = match.group(1) if match else None
            temp_view_name = f"temp_mv_validate_{uuid.uuid4().hex[:10]}"

            if original_view_name:
                exec_view_sql = re.sub(
                    r"(?i)^(CREATE\s+MATERIALIZED\s+VIEW\s+)([a-zA-Z_][a-zA-Z0-9_]*)",
                    rf"\1{temp_view_name}",
                    view_sql_no_trailing,
                    count=1,
                )
            else:
                exec_view_sql = re.sub(
                    r"(?i)^CREATE\s+MATERIALIZED\s+VIEW\b",
                    f"CREATE MATERIALIZED VIEW {temp_view_name}",
                    view_sql_no_trailing,
                    count=1,
                )

            cur.execute(exec_view_sql)
            
            # 3. 验证通过，标记为 valid
            result["valid"] = True
            
            eval_sql = None
            if optimized_sql and isinstance(optimized_sql, str) and optimized_sql.strip():
                eval_sql = optimized_sql
                if original_view_name:
                    eval_sql = re.sub(
                        rf"(?i)\b{re.escape(original_view_name)}\b",
                        temp_view_name,
                        eval_sql,
                    )
            else:
                eval_sql = f"SELECT * FROM {temp_view_name}"

            cur.execute(f"EXPLAIN (FORMAT JSON) {eval_sql}")
            opt_plan = cur.fetchone()[0][0]['Plan']
            result["optimized_cost"] = opt_plan['Total Cost']
            
            # 5. 计算预估提升
            if result["optimized_cost"] > 0:
                result["improvement"] = round(result["original_cost"] / result["optimized_cost"], 1)
            else:
                result["improvement"] = 999.0 # 无穷大
                
            # ！！！关键：显式回滚，撤销创建的视图！！！
            conn.rollback() 
            
    except Exception as e:
        conn.rollback() # 出错也要回滚
        result["valid"] = False
        result["error"] = str(e)
        
    return result
