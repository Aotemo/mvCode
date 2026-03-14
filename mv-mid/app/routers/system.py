from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from app.config import get_settings
from app.db.pool import db_manager, get_db
from app.services.db_meta_service import get_database_list, get_table_list_with_columns

router = APIRouter()
class ConfigSwitchRequest(BaseModel):
    config_name: str 

class DbSwitchRequest(BaseModel):
    dbname: str

@router.get("/status")
def get_system_status():
    settings = get_settings()
    db_conf = settings.get_db_config()
    cpu_count = 4 if settings.active_config == "server58" else 16
    return {
        "active_config": settings.active_config,
        "db_host": db_conf["host"],
        "db_user": db_conf["user"],
        "db_name": db_conf["dbname"], 
        "pool_status": "Active" if db_manager._pool else "Not Initialized",
        "cpu_count": cpu_count
    }
@router.post("/switch-env")
def switch_environment(req: ConfigSwitchRequest):
    """动态切换服务器环境"""
    if req.config_name not in ["server210", "server58"]:
        raise HTTPException(status_code=400, detail="无效的环境名称")
    
    settings = get_settings()
    
    settings.active_config = req.config_name
    
    try:
        db_manager.close() 
        db_manager.initialize() 
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"切换失败，连接新数据库出错: {str(e)}")
        
    return {
        "status": "success", 
        "message": f"已切换至 {req.config_name} 环境",
        "current_host": settings.get_db_config()["host"]
    }

@router.get("/databases")
def list_databases(conn = Depends(get_db)):
    """获取当前服务器的所有数据库"""
    try:
        dbs = get_database_list(conn)
        return {"databases": dbs}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/switch-db")
def switch_database(req: DbSwitchRequest):
    """在当前服务器下切换数据库"""
    settings = get_settings()
    
    settings.set_custom_dbname(req.dbname)
    
    try:
        db_manager.close()
        db_manager.initialize()
    except Exception as e:
        settings.reset_custom_dbname()
        raise HTTPException(status_code=500, detail=f"切换数据库失败: {str(e)}")
        
    return {
        "status": "success",
        "message": f"已切换至数据库: {req.dbname}",
        "current_db": req.dbname
    }

import asyncio
import json
import psutil
from datetime import datetime
from fastapi import Request
from sse_starlette.sse import EventSourceResponse

from app.services.ssh_service import get_remote_metrics

@router.get("/metrics/stream")
async def metrics_stream(request: Request):
    async def event_generator():
        while True:
            if await request.is_disconnected():
                break
            
            # --- 核心修改：改为调用远程获取函数 ---
            metrics = get_remote_metrics()
            
            data = {
                "time": datetime.now().strftime("%H:%M:%S"),
                "cpu": metrics["cpu"],
                "memory": metrics["memory"],
                "server": get_settings().active_config # 增加当前服务器标识
            }
            
            yield {
                "event": "message",
                "data": json.dumps(data)
            }
            
            await asyncio.sleep(2) # 远程操作较重，建议间隔调大至 2s

    return EventSourceResponse(event_generator())


class ValidateSqlRequest(BaseModel):
    sql: str


@router.get("/tables")
def list_tables(conn = Depends(get_db)):
    """获取当前数据库的所有表结构（包含列信息），用于前端SQL编辑器的智能补全"""
    try:
        tables = get_table_list_with_columns(conn)
        return {"tables": tables}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/validate-sql")
def validate_sql(req: ValidateSqlRequest, conn = Depends(get_db)):
    """
    验证SQL语法和表/字段存在性，返回错误和警告列表
    """
    from psycopg2 import sql
    import re

    errors = []
    warnings = []

    # 获取当前数据库的表结构
    try:
        tables = get_table_list_with_columns(conn)
    except Exception as e:
        return {"valid": False, "errors": [{"line": 1, "column": 1, "message": f"无法获取表结构: {str(e)}", "severity": "error"}]}

    # 简单SQL解析验证
    sql_text = req.sql.strip()

    if not sql_text:
        return {"valid": True, "errors": []}

    # 按行分析
    lines = sql_text.split('\n')

    # 检查括号匹配
    for i, line in enumerate(lines):
        open_parens = line.count('(')
        close_parens = line.count(')')
        if open_parens != close_parens:
            errors.append({
                "line": i + 1,
                "column": len(line) + 1,
                "message": "括号不匹配",
                "severity": "error"
            })

    # 检查SQL关键字
    sql_upper = sql_text.upper()

    # 检查SELECT without FROM
    if 'SELECT' in sql_upper and 'FROM' not in sql_upper and 'WHERE' not in sql_upper:
        # 检查是否是多行语句
        if '\n' in sql_text or ';' in sql_text:
            warnings.append({
                "line": 1,
                "column": 1,
                "message": "SELECT 语句通常需要 FROM 子句",
                "severity": "warning"
            })

    # 检查表是否存在
    # 匹配 FROM table_name 和 JOIN table_name
    from_pattern = re.compile(r'\bFROM\s+(\w+)', re.IGNORECASE)
    join_pattern = re.compile(r'\bJOIN\s+(\w+)', re.IGNORECASE)

    table_names = {t['name'].lower(): t for t in tables}

    for i, line in enumerate(lines):
        # 检查 FROM
        for match in from_pattern.finditer(line):
            table_name = match.group(1).lower()
            if table_name not in table_names:
                errors.append({
                    "line": i + 1,
                    "column": match.start() + 1,
                    "message": f"表 \"{match.group(1)}\" 不存在",
                    "severity": "error"
                })

        # 检查 JOIN
        for match in join_pattern.finditer(line):
            table_name = match.group(1).lower()
            if table_name not in table_names:
                errors.append({
                    "line": i + 1,
                    "column": match.start() + 1,
                    "message": f"表 \"{match.group(1)}\" 不存在",
                    "severity": "error"
                })

    # 检查字段是否存在（简单检查 table.column 格式）
    field_pattern = re.compile(r'(\w+)\.(\w+)', re.IGNORECASE)

    for i, line in enumerate(lines):
        for match in field_pattern.finditer(line):
            table_name = match.group(1).lower()
            field_name = match.group(2).lower()

            if table_name in table_names:
                table = table_names[table_name]
                field_names = {col['name'].lower() for col in table['columns']}
                if field_name not in field_names:
                    errors.append({
                        "line": i + 1,
                        "column": match.start() + 1,
                        "message": f"表 \"{table_name}\" 中不存在字段 \"{match.group(2)}\"",
                        "severity": "error"
                    })

    # 尝试实际执行SQL来验证语法（仅 EXPLAIN，不返回结果）
    # 只在没有严重语法错误时执行
    if not any(e['severity'] == 'error' for e in errors):
        try:
            # 使用 EXPLAIN 来验证SQL是否可以执行
            explain_sql = f"EXPLAIN {sql_text}"
            with conn.cursor() as cur:
                cur.execute(explain_sql)
                cur.fetchall()
        except Exception as e:
            # 解析 PostgreSQL 错误信息获取行号
            error_msg = str(e)
            # 提取行号信息（如果有）
            line_match = re.search(r'line (\d+)', error_msg, re.IGNORECASE)
            error_line = int(line_match.group(1)) if line_match else 1

            errors.append({
                "line": error_line,
                "column": 1,
                "message": error_msg,
                "severity": "error"
            })

    return {
        "valid": len(errors) == 0,
        "errors": errors + warnings
    }