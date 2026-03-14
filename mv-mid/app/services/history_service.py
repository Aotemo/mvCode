import json
import os
from datetime import datetime

HISTORY_FILE = "data/optimization_history.json"

# 确保 data 目录存在
os.makedirs("data", exist_ok=True)

def save_optimization_record(record: dict):
    """保存优化建议到本地 JSON 文件"""
    # 1. 读取现有记录
    history = []
    if os.path.exists(HISTORY_FILE):
        try:
            with open(HISTORY_FILE, "r", encoding="utf-8") as f:
                history = json.load(f)
        except:
            history = []

    # 2. 添加元数据
    record["id"] = len(history) + 1
    record["created_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    # 规范化关键字段，避免缺失
    record.setdefault("optimized_sql", None)
    record.setdefault("write_sql", None)
    record.setdefault("view_type", None)
    record.setdefault("partial_predicate", None)
    record.setdefault("hardware_aware_explanation", None)
    record.setdefault("hardware_agnostic_explanation", None)
    record.setdefault("refresh_command", None)
    record.setdefault("refresh_mode", None)
    
    # 3. 追加并写入
    history.append(record)
    with open(HISTORY_FILE, "w", encoding="utf-8") as f:
        json.dump(history, f, ensure_ascii=False, indent=2)
    
    return record

def get_all_history():
    """获取所有历史记录，按时间倒序排列"""
    if not os.path.exists(HISTORY_FILE):
        return []
    
    try:
        with open(HISTORY_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            # 按 created_at 倒序 (新的在前)
            return sorted(data, key=lambda x: x.get("created_at", ""), reverse=True)
    except:
        return []
