import httpx
import json
import re
from app.config import get_settings
from pydantic import BaseModel, Field, ValidationError, validator

class OptimizationPlan(BaseModel):
    view_name: str = Field(..., min_length=1)
    view_sql: str = Field(..., min_length=10)
    optimized_sql: str | None = None
    write_sql: str | None = None
    view_type: str = Field(..., min_length=3)
    partial_predicate: str | None = None
    explanation: str = Field(..., min_length=1)
    hardware_aware_explanation: str = Field(..., min_length=1)
    hardware_agnostic_explanation: str = Field(..., min_length=1)
    recommended_index: str | None = None
    refresh_command: str = Field(..., min_length=10)
    refresh_mode: str = Field(..., min_length=3)

    @validator("view_name")
    def validate_view_name(cls, v):
        if not re.match(r"^[a-z_][a-z0-9_]*$", v):
            raise ValueError("view_name命名不合法")
        return v

    @validator("view_sql")
    def validate_view_sql(cls, v):
        txt = v.strip()
        if not re.match(r"^CREATE\s+MATERIALIZED\s+VIEW\b", txt, re.IGNORECASE):
            raise ValueError("view_sql必须以CREATE MATERIALIZED VIEW开头")
        no_trailing = re.sub(r";\s*$", "", txt)
        if ";" in no_trailing:
            raise ValueError("view_sql只能包含单条语句")
        return txt
    @validator("view_type")
    def validate_view_type(cls, v):
        if v.lower() not in {"full", "partial"}:
            raise ValueError("view_type必须为full或partial")
        return v.lower()
    @validator("refresh_command")
    def validate_refresh_command(cls, v, values):
        txt = v.strip()
        name = values.get("view_name")
        if not re.match(r"^REFRESH\s+MATERIALIZED\s+VIEW\b", txt, re.IGNORECASE):
            raise ValueError("refresh_command必须以REFRESH MATERIALIZED VIEW开头")
        if name and name.lower() not in txt.lower():
            raise ValueError("refresh_command需针对生成的视图名")
        return txt

def _extract_first_json_object(text: str):
    cleaned = text.strip()
    cleaned = cleaned.replace("```json", "").replace("```", "").strip()
    try:
        return json.loads(cleaned)
    except Exception:
        pass

    candidates = re.findall(r"\{[\s\S]*\}", cleaned)
    for cand in candidates:
        try:
            return json.loads(cand)
        except Exception:
            continue
    raise ValueError("no_json_object_found")

async def generate_optimization_plan(schema_ddl: str, user_sql: str, db_env: dict, source_env: dict):
    settings = get_settings()
    
    prompt = f"""
    你是 PostgreSQL 专家。请根据以下信息优化查询：
    
    【当前数据库/服务器环境】(用于针对性生成物化视图策略):
    {json.dumps({"db_env": db_env, "source_env": source_env}, ensure_ascii=False)}
    
    【表结构】:
    {schema_ddl}
    
    【用户查询】:
    {user_sql}
    
    【列级统计】(用于判断选择性、索引与partial策略):
    - 可使用 column_stats 中的 n_distinct、null_frac、most_common_vals/most_common_freqs、histogram_bounds、correlation
    - 根据选择性与分布，判断是否生成 partial 视图（给出 partial_predicate），以及索引列组合
    
    只输出一个 JSON 对象，不要输出 Markdown，不要输出多余文字。JSON 对象必须包含以下字段：
    1. view_name: 视图名称
    2. view_sql: 完整的 CREATE MATERIALIZED VIEW 语句
    3. view_type: "full" 或 "partial"；若为 partial 请提供 partial_predicate
    4. partial_predicate: partial 视图的过滤条件，否则为 null
    5. optimized_sql: 使用物化视图后的读查询
    6. write_sql: 结合该物化视图的写语句示例（如把结果落表或更新下游），不适用可为空
    7. explanation: 优化思路
    8. hardware_aware_explanation: 基于当前硬件/参数的重写要点
    9. hardware_agnostic_explanation: 不考虑硬件的通用方案及差异
    10. recommended_index: 并发刷新需唯一索引时的建议
    11. refresh_command: 如 REFRESH MATERIALIZED VIEW [CONCURRENTLY] view_name; 可附加 ANALYZE
    12. refresh_mode: "full" 或 "concurrent" 或 "incremental_possible"
    """

    async with httpx.AsyncClient() as client:
        # 这里适配 SiliconFlow 或 OpenAI 格式
        response = await client.post(
            f"{settings.base_url}/chat/completions",
            headers={"Authorization": f"Bearer {settings.api_key}"},
            json={
                "model": settings.model,
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.1
            },
            timeout=60.0
        )
        response.raise_for_status()
        data = response.json()
        content = data['choices'][0]['message']['content']
        
        try:
            raw_obj = _extract_first_json_object(content)
            plan = OptimizationPlan(**raw_obj)
            return plan.dict()
        except (ValidationError, ValueError) as e:
            return {"error": f"LLM返回格式错误或不满足约束: {str(e)}", "raw": content}

class DualOptimizationPlans(BaseModel):
    hardware_aware: OptimizationPlan
    hardware_agnostic: OptimizationPlan

async def generate_dual_optimization_plans(schema_ddl: str, user_sql: str, db_env: dict, source_env: dict):
    settings = get_settings()
    prompt = f"""
    你是 PostgreSQL 专家。请根据以下信息生成两套物化视图优化方案：
    A) 硬件感知方案（考虑并行、内存、I/O 参数与扩展）
    B) 通用方案（不考虑硬件，仅遵循通用最佳实践）
    
    【环境】:
    {json.dumps({"db_env": db_env, "source_env": source_env}, ensure_ascii=False)}
    
    【表结构】:
    {schema_ddl}
    
    【用户查询】:
    {user_sql}
    
    【列级统计说明】:
    可使用 column_stats 的 n_distinct、null_frac、most_common_vals/most_common_freqs、histogram_bounds、correlation 判断选择性与索引列组合，并决定 partial 视图与 predicate。
    
    只输出一个 JSON 对象，不要 Markdown，不要输出多余文字。JSON 结构必须如下：
    {{
      "hardware_aware": {{
          "view_name": "mv_name_aware",
          "view_sql": "CREATE MATERIALIZED VIEW ...",
          "view_type": "full 或 partial",
          "partial_predicate": "条件表达式或null",
          "optimized_sql": "查询语句...",
          "write_sql": "写语句或null",
          "explanation": "简要说明",
          "hardware_aware_explanation": "硬件相关说明",
          "hardware_agnostic_explanation": "通用说明",
          "recommended_index": "CREATE UNIQUE INDEX ...",
          "refresh_command": "REFRESH MATERIALIZED VIEW ...",
          "refresh_mode": "concurrent/full"
      }},
      "hardware_agnostic": {{
          "view_name": "mv_name_agnostic",
          ...同上...
      }}
    }}
    
    OptimizationPlan 对象必须包含以下字段：
    1. view_name: 视图名称（小写下划线）
    2. view_sql: 完整的 CREATE MATERIALIZED VIEW 语句
    3. view_type: "full" 或 "partial"
    4. partial_predicate: 若为 partial，提供 WHERE 子句条件；否则 null
    5. optimized_sql: 使用该视图后的改写查询 SQL
    6. write_sql: 结合该视图的写操作 SQL 示例（可选，无则 null）
    7. explanation: 优化思路解释
    8. hardware_aware_explanation: 针对当前硬件环境的优化说明
    9. hardware_agnostic_explanation: 不依赖硬件的通用优化说明
    10. recommended_index: 推荐的索引创建语句（特别是支持并发刷新需要的唯一索引）
    11. refresh_command: 刷新视图的命令，如 REFRESH MATERIALIZED VIEW CONCURRENTLY ...
    12. refresh_mode: "concurrent" 或 "full"
    """
    async with httpx.AsyncClient() as client:
        response = await client.post(
            f"{settings.base_url}/chat/completions",
            headers={"Authorization": f"Bearer {settings.api_key}"},
            json={
                "model": settings.model,
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.2
            },
            timeout=60.0
        )
        response.raise_for_status()
        data = response.json()
        content = data['choices'][0]['message']['content']
        try:
            raw_obj = _extract_first_json_object(content)
            # 确保包含 hardware_aware 和 hardware_agnostic
            if "hardware_aware" not in raw_obj or "hardware_agnostic" not in raw_obj:
                 # 尝试作为单个 plan 返回，这里简单 mock 一个
                 if "view_name" in raw_obj:
                     return {
                         "hardware_aware": OptimizationPlan(**raw_obj).dict(),
                         "hardware_agnostic": OptimizationPlan(**raw_obj).dict()
                     }
                 raise ValueError("缺少 hardware_aware 或 hardware_agnostic 字段")

            plans = DualOptimizationPlans(
                hardware_aware=OptimizationPlan(**raw_obj["hardware_aware"]),
                hardware_agnostic=OptimizationPlan(**raw_obj["hardware_agnostic"]),
            )
            return {"hardware_aware": plans.hardware_aware.dict(), "hardware_agnostic": plans.hardware_agnostic.dict()}
        except Exception as e:
            return {"error": f"LLM返回格式错误或不满足约束: {str(e)}", "raw": content}
