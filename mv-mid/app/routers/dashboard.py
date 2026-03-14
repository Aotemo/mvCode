from fastapi import APIRouter, Depends
from pydantic import BaseModel
from app.services.benchmark_service import run_benchmark
from app.services.ssh_service import set_cpu_load
from app.db.pool import get_db
import statistics
router = APIRouter()

class LoadRequest(BaseModel):
    cores: int

class TestRequest(BaseModel):
    original_sql: str
    view_name: str
    runs: int = 5

@router.post("/run-test")
def run_comparison_test(req: TestRequest, conn = Depends(get_db)):
    """运行对比测试：原始 SQL vs 物化视图 (支持多次运行取平均)"""
    try:
        baseline_times = []
        optimized_times = []
        
        # 3. 循环跑基准 (原始 SQL)
        for _ in range(req.runs):
            res_base = run_benchmark(conn, req.original_sql)
            baseline_times.append(res_base['execution_time'])

        # 4. 循环跑优化 (查询物化视图)
        view_sql = f"SELECT * FROM {req.view_name}" 
        for _ in range(req.runs):
            res_opt = run_benchmark(conn, view_sql)
            optimized_times.append(res_opt['execution_time'])
            
        # 5. 计算平均值
        avg_base = statistics.mean(baseline_times)
        avg_opt = statistics.mean(optimized_times)

        # 计算提升倍数
        ratio = avg_base / max(avg_opt, 0.001)

        return {
            "baseline": round(avg_base, 3), 
            "optimized": round(avg_opt, 3), 
            "improvement_ratio": round(ratio, 2),
            "runs": req.runs, 
            "details": {
                "base_runs": baseline_times,
                "opt_runs": optimized_times
            }
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/set-load")
def set_load(req: LoadRequest):
    """设置服务器 CPU 负载"""
    try:
        set_cpu_load(req.cores)
        return {"status": "success", "message": f"CPU 负载已设置为 {req.cores} 核"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))