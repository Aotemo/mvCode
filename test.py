import requests
import json
import os
from dotenv import load_dotenv
from openai import OpenAI
# 加载环境变量（避免硬编码密钥）
load_dotenv()

# -------------------------- 配置项  --------------------------
API_KEY = os.getenv("TRAJFLOW_API_KEY")
BASE_URL = os.getenv("TRAJFLOW_BASE_URL")
MODEL_NAME = "deepseek-ai/DeepSeek-V3.2"
TIMEOUT = 30  # API调用超时时间（秒）


# -------------------------- 提示词模板（核心：明确生成规则） --------------------------
def get_prompt(query_no: str, mv_level: str, original_sql: str):
    """
    生成大模型的提示词，明确要求生成指定级别的物化视图SQL
    :param query_no: TPC-H查询编号（如Q1）
    :param mv_level: 物化视图级别（low/medium/high）
    :param original_sql: 原始查询SQL
    :return: 结构化提示词
    """
    level_desc = {
        "low": "低负载物化视图：全量聚合，包含所有计算字段，刷新策略为并发刷新（CONCURRENTLY），需创建唯一索引",
        "medium": "中负载物化视图：部分聚合，仅保留核心字段，其余字段查询时计算，刷新策略为普通刷新（NORMAL），需创建唯一索引",
        "high": "高负载物化视图：仅存储基础数据，不做聚合，查询时全量计算，刷新策略为不刷新（NONE），需创建普通索引"
    }

    prompt = f"""
    你是PostgreSQL物化视图专家，需要为TPC-H {query_no} 查询生成 {mv_level} 级别的物化视图SQL，严格遵循以下规则：

    ### 原始查询SQL
    {original_sql}

    ### 级别要求
    {level_desc[mv_level]}

    ### 生成规则（必须严格遵守）
    1. 物化视图命名格式：mv_{query_no.lower()}_{mv_level}（如mv_q1_low）；
    2. 输出内容仅包含3部分，用JSON格式返回，字段为：
       - mv_create_sql: 创建物化视图的SQL（显式指定所有字段别名，如AVG(l_discount) AS avg_disc）；
       - mv_index_sql: 创建索引的SQL（low/medium级为唯一索引，high级为普通索引）；
       - mv_query_sql: 基于物化视图的查询SQL（字段必须与创建SQL中的别名完全一致）；
    3. SQL语法必须兼容PostgreSQL 14+，无语法错误，字段别名清晰；
    4. 不添加任何额外解释，仅返回JSON字符串。

    ### 示例输出格式
    {{
        "mv_create_sql": "CREATE MATERIALIZED VIEW mv_q1_low AS SELECT ...;",
        "mv_index_sql": "CREATE UNIQUE INDEX idx_mv_q1_low ON mv_q1_low (...);",
        "mv_query_sql": "SELECT * FROM mv_q1_low ORDER BY ...;"
    }}
    """
    return prompt.strip()


# -------------------------- 调用轨迹流动API --------------------------
def call_trajflow_api(prompt: str) -> dict:
    """
    调用轨迹流动API，获取大模型生成的物化视图SQL
    :param prompt: 提示词
    :return: 解析后的JSON结果（包含3个SQL字段）
    """
    # 构造API请求体（适配OpenAI格式的轨迹流动API）
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {API_KEY}"
    }

    data = {
        "model": MODEL_NAME,
        "messages": [
            {"role": "user", "content": prompt}
        ],
        "temperature": 0.1,  # 低随机性，保证SQL稳定
        "max_tokens": 2000,  # 足够容纳SQL内容
        "stream": False  # 非流式返回
    }

    try:
        # 发送POST请求
        response = requests.post(
            url=BASE_URL,
            headers=headers,
            json=data,
            timeout=TIMEOUT
        )
        response.raise_for_status()  # 抛出HTTP错误

        # 解析响应
        result = response.json()
        if "choices" not in result or len(result["choices"]) == 0:
            raise ValueError("API返回无有效内容")

        # 提取大模型返回的内容
        content = result["choices"][0]["message"]["content"].strip()
        # 解析JSON（去除可能的代码块标记）
        if content.startswith("```json"):
            content = content.replace("```json", "").replace("```", "").strip()

        return json.loads(content)

    except requests.exceptions.RequestException as e:
        raise Exception(f"API调用失败：{str(e)}")
    except json.JSONDecodeError as e:
        raise Exception(f"解析大模型返回的JSON失败：{str(e)}，原始内容：{content}")
    except Exception as e:
        raise Exception(f"处理API结果失败：{str(e)}")


# -------------------------- 校验生成的SQL（可选但推荐） --------------------------
def validate_sql(sql: str) -> bool:
    """
    简单校验SQL语法（可扩展为连接数据库执行校验）
    :param sql: 生成的SQL
    :return: 是否通过基础校验
    """
    # 基础校验：包含关键关键字，无明显语法错误
    required_keywords = {
        "mv_create_sql": ["CREATE MATERIALIZED VIEW", "SELECT", "FROM"],
        "mv_index_sql": ["CREATE", "INDEX", "ON"],
        "mv_query_sql": ["SELECT", "FROM", "ORDER BY"]
    }

    # 按SQL类型校验
    sql_type = None
    if "CREATE MATERIALIZED VIEW" in sql:
        sql_type = "mv_create_sql"
    elif "CREATE INDEX" in sql:
        sql_type = "mv_index_sql"
    elif "SELECT" in sql and "FROM" in sql:
        sql_type = "mv_query_sql"

    if not sql_type:
        return False

    for keyword in required_keywords[sql_type]:
        if keyword not in sql.upper():
            return False

    return True


# -------------------------- 主函数（生成指定级别的物化视图） --------------------------
# 初始化OpenAI客户端（适配硅基流动）
client = OpenAI(
    api_key=API_KEY,
    base_url=BASE_URL
)


# -------------------------- 核心函数：生成物化视图SQL --------------------------
def generate_mv_sql(query_no: str = "Q1", mv_level: str = "medium") -> dict:
    """
    调用GLM-4.7生成指定级别TPC-H物化视图SQL
    :param query_no: TPC-H查询编号（如Q1）
    :param mv_level: 物化视图级别（low/medium/high）
    :return: 包含创建/索引/查询SQL的字典
    """
    # 1. 定义Q1原始查询SQL（你的测试核心）
    original_sql = """
        SELECT 
            l_returnflag, l_linestatus,
            SUM(l_quantity) AS sum_qty,
            SUM(l_extendedprice) AS sum_base_price,
            SUM(l_extendedprice * (1 - l_discount)) AS sum_disc_price,
            SUM(l_extendedprice * (1 - l_discount) * (1 + l_tax)) AS sum_charge,
            AVG(l_quantity) AS avg_qty,
            AVG(l_extendedprice) AS avg_price,
            AVG(l_discount) AS avg_disc,
            COUNT(*) AS count_order
        FROM lineitem
        WHERE l_shipdate <= DATE '1998-12-01' - INTERVAL '90 DAY'
        GROUP BY l_returnflag, l_linestatus
        ORDER BY l_returnflag, l_linestatus;
    """.strip()

    # 2. 定义级别描述（精准提示大模型）
    level_desc = {
        "low": "低负载物化视图：全量聚合所有字段，刷新策略为并发刷新（CONCURRENTLY），需创建唯一索引，字段必须显式指定别名（如AVG(l_discount) AS avg_disc）",
        "medium": "中负载物化视图：仅聚合核心字段（sum_qty、sum_base_price、avg_disc、count_order），其余字段查询时计算，刷新策略为普通刷新，需创建唯一索引",
        "high": "高负载物化视图：仅存储基础字段（l_returnflag、l_linestatus、l_quantity等），不聚合，查询时全量计算，刷新策略为不刷新，需创建普通索引"
    }

    # 3. 构造精准提示词（解决你之前的字段不存在问题）
    prompt = f"""
    你是PostgreSQL物化视图专家，严格按照以下要求生成TPC-H {query_no} 的 {mv_level} 级别物化视图SQL：

    ## 原始查询SQL
    {original_sql}

    ## 级别要求
    {level_desc[mv_level]}

    ## 强制规则
    1. 物化视图命名：mv_{query_no.lower()}_{mv_level}（如mv_q1_medium）；
    2. 输出仅返回JSON格式，包含3个字段：mv_create_sql、mv_index_sql、mv_query_sql；
    3. SQL必须兼容PostgreSQL 14+，字段别名必须显式指定，无语法错误；
    4. 不添加任何额外解释、注释、代码块标记，仅返回纯JSON字符串。

    ## 示例输出
    {{
        "mv_create_sql": "CREATE MATERIALIZED VIEW mv_q1_medium AS SELECT l_returnflag AS l_returnflag, l_linestatus AS l_linestatus, SUM(l_quantity) AS sum_qty, SUM(l_extendedprice) AS sum_base_price, AVG(l_discount) AS avg_disc, COUNT(*) AS count_order FROM lineitem WHERE l_shipdate <= DATE '1998-12-01' - INTERVAL '90 DAY' GROUP BY l_returnflag, l_linestatus;",
        "mv_index_sql": "CREATE UNIQUE INDEX idx_mv_q1_medium ON mv_q1_medium (l_returnflag, l_linestatus);",
        "mv_query_sql": "SELECT l_returnflag, l_linestatus, sum_qty, sum_base_price, sum_base_price * (1 - avg_disc) AS sum_disc_price, sum_base_price * (1 - avg_disc) * 1.08 AS sum_charge, sum_qty / count_order AS avg_qty, sum_base_price / count_order AS avg_price, avg_disc, count_order FROM mv_q1_medium ORDER BY l_returnflag, l_linestatus;"
    }}
    """

    # 4. 调用硅基流动API
    response = client.chat.completions.create(
        model=MODEL_NAME,
        messages=[
            {"role": "system", "content": "你仅返回符合要求的JSON字符串，不添加任何额外内容"},
            {"role": "user", "content": prompt}
        ],
        temperature=0.1,  # 低随机性，保证SQL稳定
        max_tokens=2000,  # 足够容纳SQL内容
        stream=False
    )

    # 5. 解析返回结果
    content = response.choices[0].message.content.strip()
    # 处理可能的代码块标记（兜底）
    if content.startswith("```json"):
        content = content.replace("```json", "").replace("```", "").strip()

    return json.loads(content)


# -------------------------- 测试运行 --------------------------
if __name__ == "__main__":
    try:
        # 生成Q1 medium级别的物化视图SQL
        mv_levels = ["low", "medium", "high"]
        for level in mv_levels:
            print(f"\n=== 生成Q1 {level} 级别物化视图SQL ===")
            mv_sql = generate_mv_sql(query_no="Q1", mv_level=level)

            # 打印结果
            print(f"1. 创建SQL：\n{mv_sql['mv_create_sql']}\n")
            print(f"2. 索引SQL：\n{mv_sql['mv_index_sql']}\n")
            print(f"3. 查询SQL：\n{mv_sql['mv_query_sql']}\n")

            # 可选：将结果写入文件
            with open(f"mv_q1_{level}.sql", "w", encoding="utf-8") as f:
                f.write(f"-- {level}级别物化视图创建SQL\n")
                f.write(mv_sql['mv_create_sql'] + "\n\n")
                f.write(f"-- {level}级别物化视图索引SQL\n")
                f.write(mv_sql['mv_index_sql'] + "\n\n")
                f.write(f"-- {level}级别物化视图查询SQL\n")
                f.write(mv_sql['mv_query_sql'] + "\n")

        print("所有级别物化视图SQL生成完成！")

    except Exception as e:
        print(f"生成失败：{str(e)}")