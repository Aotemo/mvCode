// src/data/sqlTemplates.ts

export interface SqlTemplate {
    label: string;
    value: string;
    desc: string; // 简短描述
    sql: string;
}

export const SQL_TEMPLATES: SqlTemplate[] = [
    {
        label: "自定义输入 (Custom)",
        value: "custom",
        desc: "自由编写 SQL，或清空编辑器",
        sql: "" // 选中时如果不希望清空，逻辑里可以特殊处理
    },
    {
        label: "TPC-H Q1: 价格统计报告",
        value: "tpch_q1",
        desc: "经典的单表聚合查询，包含大量数学计算，非常适合物化视图优化。",
        sql: `-- TPC-H Q1: Pricing Summary Report Query (Simplified)
SELECT
    l_returnflag,
    l_linestatus,
    sum(l_quantity) as sum_qty,
    sum(l_extendedprice) as sum_base_price,
    sum(l_extendedprice * (1 - l_discount)) as sum_disc_price,
    sum(l_extendedprice * (1 - l_discount) * (1 + l_tax)) as sum_charge,
    avg(l_quantity) as avg_qty,
    avg(l_extendedprice) as avg_price,
    avg(l_discount) as avg_disc,
    count(*) as count_order
FROM
    lineitem
WHERE
    l_shipdate <= date '1998-12-01' - interval '90' day
GROUP BY
    l_returnflag,
    l_linestatus
ORDER BY
    l_returnflag,
    l_linestatus;`
    },
    {
        label: "TPC-H Q6: 收入变化预测",
        value: "tpch_q6",
        desc: "简单的过滤与聚合，测试 Scan 性能。",
        sql: `-- TPC-H Q6: Forecasting Revenue Change Query
SELECT
    sum(l_extendedprice * l_discount) as revenue
FROM
    lineitem
WHERE
    l_shipdate >= date '1994-01-01'
    AND l_shipdate < date '1994-01-01' + interval '1' year
    AND l_discount between 0.06 - 0.01 AND 0.06 + 0.01
    AND l_quantity < 24;`
    },
    {
        label: "复杂聚合: 客户订单统计",
        value: "custom_agg",
        desc: "多维度的分组统计，模拟业务报表。",
        sql: `-- Complex Aggregation: Customer Orders
SELECT 
    l_returnflag, 
    l_shipmode, 
    count(*) as order_count, 
    sum(l_quantity) as total_qty 
FROM 
    lineitem 
GROUP BY 
    l_returnflag, 
    l_shipmode 
HAVING 
    sum(l_quantity) > 100
ORDER BY 
    order_count DESC;`
    }
];