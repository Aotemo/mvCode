from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional, List, Any
import re
from app.config import get_settings
from app.services.llm_service import generate_optimization_plan, generate_dual_optimization_plans
from app.services.db_meta_service import get_all_tables_schema, get_db_server_environment
from app.services.history_service import save_optimization_record, get_all_history
from app.db.pool import get_db
from app.services.analysis_service import parse_original_sql, dry_run_and_estimate
from app.services.reuse_service import analyze_reuse
router = APIRouter()

class OptimizeRequest(BaseModel):
    sql: str

class DeployRequest(BaseModel):
    view_sql: str
    view_name: str  # 用于日志或检查
    on_exists: Optional[str] = "rename"  # skip | overwrite | rename
    recommended_index: Optional[str] = None

class SaveRequest(BaseModel):
    view_name: Optional[str] = None
    original_sql: str
    view_sql: str
    explanation: str
    recommended_index: str = None
    optimized_sql: Optional[str] = None
    write_sql: Optional[str] = None
    view_type: Optional[str] = None
    partial_predicate: Optional[str] = None
    hardware_aware_explanation: Optional[str] = None
    hardware_agnostic_explanation: Optional[str] = None
    refresh_command: Optional[str] = None
    refresh_mode: Optional[str] = None
@router.post("/analyze")
async def analyze_sql(req: OptimizeRequest, conn = Depends(get_db)):
    try:
        # --- Step 1: SQL 解析 ---
        parse_result = parse_original_sql(conn, req.sql)
        
        # --- Step 2: LLM 生成 ---
        schema = get_all_tables_schema(conn)
        db_env = get_db_server_environment(conn)
        settings = get_settings()
        db_conf = settings.get_db_config()
        source_env = {
            "server": settings.active_config,
            "db_name": db_conf["dbname"],
            "host": db_conf["host"],
        }

        llm_result = await generate_optimization_plan(schema, req.sql, db_env=db_env, source_env=source_env)
        
        # 检查 LLM 是否出错
        if "error" in llm_result:
            raise HTTPException(status_code=500, detail=llm_result["error"])

        # --- Step 3 & 4: 验证与估算 (在沙箱事务中运行) ---
        dry_run_result = dry_run_and_estimate(
            conn,
            llm_result["view_sql"],
            req.sql,
            optimized_sql=llm_result.get("optimized_sql"),
        )

        # 构造返回
        return {
            # 核心结果
            "view_sql": llm_result.get("view_sql"),
            "explanation": llm_result.get("explanation"),
            "view_type": llm_result.get("view_type"),
            "partial_predicate": llm_result.get("partial_predicate"),
            "recommended_index": llm_result.get("recommended_index"),
            "view_name": llm_result.get("view_name"), # 假设 LLM 返回了这个
            "optimized_sql": llm_result.get("optimized_sql"),
            "write_sql": llm_result.get("write_sql"),
            "hardware_aware_explanation": llm_result.get("hardware_aware_explanation"),
            "hardware_agnostic_explanation": llm_result.get("hardware_agnostic_explanation"),
            "refresh_command": llm_result.get("refresh_command"),
            "refresh_mode": llm_result.get("refresh_mode"),
            
            # 新增：详细的步骤数据，供前端动画使用
            "steps_detail": {
                "step1": {
                    "logs": [
                        f"检测到表: {', '.join(parse_result['tables'][:3])}",
                        f"检测到操作: {', '.join(parse_result['operations'][:3])}",
                        f"查询类型: {parse_result['type']}"
                    ],
                    "meta": {
                        "tables": parse_result["table_count"],
                        "type": parse_result["type"]
                    }
                },
                "step2": {
                    # LLM 服务最好能返回 usage，如果没有就 mock 一个
                    "meta": {
                        "model": "DeepSeek-V3", 
                        "token_usage": llm_result.get("usage", {}).get("total_tokens", 450) 
                    }
                },
                "step3": {
                    "valid": dry_run_result["valid"],
                    "error": dry_run_result["error"]
                },
                "step4": {
                    "original_cost": dry_run_result["original_cost"],
                    "optimized_cost": dry_run_result["optimized_cost"],
                    "improvement": f"{dry_run_result['improvement']}x"
                }
            }
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/analyze-dual")
async def analyze_dual(req: OptimizeRequest, conn = Depends(get_db)):
    try:
        parse_result = parse_original_sql(conn, req.sql)
        schema = get_all_tables_schema(conn)
        db_env = get_db_server_environment(conn)
        settings = get_settings()
        db_conf = settings.get_db_config()
        source_env = {
            "server": settings.active_config,
            "db_name": db_conf["dbname"],
            "host": db_conf["host"],
        }
        plans = await generate_dual_optimization_plans(schema, req.sql, db_env=db_env, source_env=source_env)
        if "error" in plans:
            raise HTTPException(status_code=500, detail=plans["error"])
        # 分别验证两套方案
        aware = plans["hardware_aware"]
        agnostic = plans["hardware_agnostic"]
        aware_eval = dry_run_and_estimate(conn, aware["view_sql"], req.sql, optimized_sql=aware.get("optimized_sql"))
        agnostic_eval = dry_run_and_estimate(conn, agnostic["view_sql"], req.sql, optimized_sql=agnostic.get("optimized_sql"))
        return {
            "hardware_aware": {**aware, "eval": aware_eval},
            "hardware_agnostic": {**agnostic, "eval": agnostic_eval},
            "parse": parse_result
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
# --- 部署视图到数据库 ---
@router.post("/deploy")
def deploy_view(req: DeployRequest, conn = Depends(get_db)):
    """在目标数据库执行 CREATE MATERIALIZED VIEW 语句"""
    try:
        view_sql_stripped = (req.view_sql or "").strip()
        if not re.match(r"^CREATE\s+MATERIALIZED\s+VIEW\b", view_sql_stripped, re.IGNORECASE):
            raise HTTPException(status_code=400, detail="view_sql必须是单条CREATE MATERIALIZED VIEW语句")
        view_sql_no_trailing = re.sub(r";\s*$", "", view_sql_stripped)
        if ";" in view_sql_no_trailing:
            raise HTTPException(status_code=400, detail="view_sql只能包含单条SQL语句")

        match = re.search(r"CREATE\s+MATERIALIZED\s+VIEW\s+([a-zA-Z_][a-zA-Z0-9_]*)", view_sql_no_trailing, re.IGNORECASE)
        target_view_name = match.group(1) if match else req.view_name

        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT EXISTS (
                    SELECT 1 FROM pg_matviews 
                    WHERE schemaname='public' AND matviewname=%s
                )
                """,
                (target_view_name,)
            )
            exists = cur.fetchone()[0]

            final_view_sql = view_sql_no_trailing
            final_name = target_view_name

            if exists:
                if req.on_exists == "skip":
                    return {"status": "skipped", "view_name": target_view_name, "message": f"视图 {target_view_name} 已存在，已跳过创建"}
                elif req.on_exists == "overwrite":
                    cur.execute(f'DROP MATERIALIZED VIEW IF EXISTS "{target_view_name}";')
                elif req.on_exists == "rename":
                    import uuid
                    suffix = uuid.uuid4().hex[:6]
                    final_name = f"{target_view_name}_v{suffix}"
                    final_view_sql = re.sub(
                        r"(?i)^(CREATE\s+MATERIALIZED\s+VIEW\s+)([a-zA-Z_][a-zA-Z0-9_]*)",
                        rf'\1{final_name}',
                        final_view_sql,
                        count=1
                    )
                else:
                    raise HTTPException(status_code=400, detail="on_exists 仅支持 skip/overwrite/rename")

            cur.execute(final_view_sql)
            if req.recommended_index:
                try:
                    cur.execute(req.recommended_index)
                except Exception:
                    pass
            conn.commit()
            return {"status": "success", "view_name": final_name, "message": f"视图 {final_name} 已成功创建"}
    except Exception as e:
        conn.rollback() # 回滚
        raise HTTPException(status_code=400, detail=f"数据库执行失败: {str(e)}")

# --- 保存方案 ---
@router.post("/save")
def save_proposal(req: SaveRequest):
    """保存方案到历史记录（自动注入环境来源）"""
    try:
        # 获取当前环境上下文
        settings = get_settings()
        db_conf = settings.get_db_config()
        
        # 构造要保存的完整记录
        record_data = req.dict()
        
        # 3. 核心修改：注入来源信息
        record_data["source_env"] = {
            "server": settings.active_config,  # 例如 server210
            "db_name": db_conf["dbname"],      # 例如 tpch1g
            "host": db_conf["host"]
        }
        
        record = save_optimization_record(record_data)
        return {"status": "success", "id": record["id"]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"保存失败: {str(e)}")

@router.get("/history")
def get_history_list():
    """获取所有优化历史"""
    return get_all_history()

@router.get("/tradeoff")
def tradeoff_analysis(conn = Depends(get_db)):
    """权衡模块：从历史库读取，并分析复用共享部分物化视图与已有视图的可复用性"""
    history = get_all_history()
    return analyze_reuse(history, conn)
