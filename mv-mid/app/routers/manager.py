from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from app.db.pool import get_db
from app.services.mv_service import get_mv_list, refresh_mv, drop_mv

router = APIRouter()

class MvActionRequest(BaseModel):
    name: str
    concurrently: bool = False
    recommended_index: str | None = None

@router.get("/list")
def list_views(conn = Depends(get_db)):
    """获取物化视图列表"""
    try:
        return get_mv_list(conn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/refresh")
def refresh_view(req: MvActionRequest, conn = Depends(get_db)):
    """刷新视图"""
    try:
        refresh_mv(conn, req.name, concurrently=req.concurrently, recommended_index=req.recommended_index)
        mode = "并发刷新" if req.concurrently else "普通刷新"
        return {"status": "success", "message": f"{mode}：视图 {req.name} 刷新成功"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"刷新失败: {str(e)}")

@router.post("/delete")
def delete_view(req: MvActionRequest, conn = Depends(get_db)):
    """删除视图"""
    try:
        drop_mv(conn, req.name)
        return {"status": "success", "message": f"视图 {req.name} 已删除"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"删除失败: {str(e)}")
