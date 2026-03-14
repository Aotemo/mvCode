from fastapi import APIRouter, HTTPException, Query, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel
from pathlib import Path
import os
from fastapi import UploadFile, File, Form
router = APIRouter()
BASE_DIR = Path(__file__).resolve().parents[2]
PROMPT_DIR = BASE_DIR / "data" / "prompts"
ALLOWED_EXTS = {".md", ".txt", ".json",".pdf"}

def ensure_dir():
    PROMPT_DIR.mkdir(parents=True, exist_ok=True)

def safe_path(rel: str) -> Path:
    p = (PROMPT_DIR / rel).resolve()
    if PROMPT_DIR not in p.parents and p != PROMPT_DIR:
        raise HTTPException(status_code=400, detail="invalid path")
    # 移除后缀限制，改为在具体逻辑中判断
    return p

@router.get("/raw")
def get_raw_file(path: str = Query(...)):
    """获取原始文件（用于 PDF 预览等）"""
    ensure_dir()
    fp = safe_path(path)
    if not fp.exists() or fp.is_dir():
        raise HTTPException(status_code=404, detail="not found")
    
    ext = fp.suffix.lower()
    if ext not in ALLOWED_EXTS:
        raise HTTPException(status_code=400, detail="unsupported file type")
        
    return FileResponse(fp)
def safe_any(rel: str) -> Path:
    p = (PROMPT_DIR / rel).resolve()
    if PROMPT_DIR not in p.parents and p != PROMPT_DIR:
        raise HTTPException(status_code=400, detail="invalid path")
    return p
def ensure_dir_allowed(d: Path):
    for root, _, files in os.walk(d):
        for f in files:
            if Path(f).suffix.lower() not in ALLOWED_EXTS:
                raise HTTPException(status_code=400, detail="directory contains unsupported files")

@router.get("/list")
def list_files():
    ensure_dir()
    items = []
    for root, _, files in os.walk(PROMPT_DIR):
        for f in files:
            ext = Path(f).suffix.lower()
            if ext in ALLOWED_EXTS:
                fp = Path(root) / f
                items.append({
                    "path": str(fp.relative_to(PROMPT_DIR)).replace("\\","/"),
                    "size": fp.stat().st_size,
                    "mtime": int(fp.stat().st_mtime)
                })
    items.sort(key=lambda x: x["path"])
    return {"items": items}

@router.get("/content")
def get_content(path: str = Query(...)):
    ensure_dir()
    fp = safe_path(path)
    if not fp.exists():
        raise HTTPException(status_code=404, detail="not found")
    return {"path": path, "content": fp.read_text(encoding="utf-8")}

class SavePayload(BaseModel):
    path: str
    content: str
@router.post("/save")
def save_file(payload: SavePayload):
    ensure_dir()
    fp = safe_path(payload.path)
    fp.parent.mkdir(parents=True, exist_ok=True)
    fp.write_text(payload.content, encoding="utf-8")
    return {"status": "ok"}

class DeletePayload(BaseModel):
    path: str

@router.delete("/delete")
def delete_file(payload: DeletePayload):
    ensure_dir()
    fp = safe_path(payload.path)
    if fp.exists():
        fp.unlink()
    return {"status": "ok"}

# 文件移动
from pydantic import BaseModel
class MovePayload(BaseModel):
    src: str
    dest: str
    overwrite: bool = False

@router.post("/move")
def move_file(payload: MovePayload):
    ensure_dir()
    src = safe_path(payload.src)
    dest = safe_path(payload.dest)
    if not src.exists():
        raise HTTPException(status_code=404, detail="src not found")
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and not payload.overwrite:
        raise HTTPException(status_code=409, detail="dest exists")
    import os
    os.replace(src, dest)
    return {"status": "ok"}

@router.post("/upload")
async def upload_file(
    file: UploadFile = File(...),
    subdir: str = Form(default=""),
    overwrite: bool = Form(default=False)
):
    ensure_dir()
    filename = os.path.basename(file.filename)
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTS:
        raise HTTPException(status_code=400, detail="unsupported extension")
    rel = filename if not subdir else f"{subdir.strip().strip('/')}\\{filename}"
    fp = safe_path(rel.replace("\\", "/"))
    data = await file.read()
    if len(data) > 2 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="file too large")
    if fp.exists() and not overwrite:
        raise HTTPException(status_code=409, detail="exists")
    fp.parent.mkdir(parents=True, exist_ok=True)
    with open(fp, "wb") as f:
        f.write(data)
    return {"status": "ok", "path": str(fp.relative_to(PROMPT_DIR)).replace("\\", "/")}

class RenamePayload(BaseModel):
    src: str
    dest: str
    overwrite: bool = False

@router.post("/rename")
def rename_item(payload: RenamePayload):
    ensure_dir()
    src = safe_any(payload.src)
    dest = safe_any(payload.dest)
    if not src.exists():
        raise HTTPException(status_code=404, detail="src not found")
    if src.is_file():
        if src.suffix.lower() not in ALLOWED_EXTS or dest.suffix.lower() not in ALLOWED_EXTS:
            raise HTTPException(status_code=400, detail="invalid extension")
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.exists() and not payload.overwrite:
            raise HTTPException(status_code=409, detail="dest exists")
        os.replace(src, dest)
        return {"status": "ok"}
    if src.is_dir():
        if dest.exists() and not payload.overwrite:
            raise HTTPException(status_code=409, detail="dest exists")
        if dest.is_file():
            raise HTTPException(status_code=400, detail="dest type mismatch")
        ensure_dir_allowed(src)
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest in src.parents:
            raise HTTPException(status_code=400, detail="invalid destination")
        os.replace(src, dest)
        return {"status": "ok"}
    raise HTTPException(status_code=400, detail="invalid source")

# 断点续传
CHUNK_DIR = BASE_DIR / "data" / "chunks"
def ensure_chunk_dir(file_id: str):
    d = CHUNK_DIR / file_id
    d.mkdir(parents=True, exist_ok=True)
    return d

@router.get("/upload/check")
def check_chunks(file_id: str = Query(...)):
    d = CHUNK_DIR / file_id
    if not d.exists():
        return {"uploaded": []}
    # 返回已存在的分片索引列表
    indices = [int(p.name) for p in d.iterdir() if p.is_file()]
    return {"uploaded": indices}

@router.post("/upload/chunk")
async def upload_chunk(
    file_id: str = Form(...),
    index: int = Form(...),
    file: UploadFile = File(...)
):
    d = ensure_chunk_dir(file_id)
    fp = d / str(index)
    with open(fp, "wb") as f:
        f.write(await file.read())
    return {"status": "ok"}

# 合并
@router.post("/upload/merge")
def merge_chunks(payload: dict):
    file_id = payload["file_id"]
    filename = payload["filename"]
    subdir = payload.get("subdir", "")
    total = payload["total_chunks"]
    
    # 确定最终存放路径
    rel = filename if not subdir else f"{subdir.strip('/')}/{filename}"
    dest = safe_path(rel)
    dest.parent.mkdir(parents=True, exist_ok=True)
    
    chunk_dir = CHUNK_DIR / file_id
    with open(dest, "wb") as target:
        for i in range(total):
            chunk_file = chunk_dir / str(i)
            with open(chunk_file, "rb") as s:
                target.write(s.read())
            chunk_file.unlink() # 删除分片
            
    chunk_dir.rmdir() # 删除临时目录
    return {"status": "ok", "path": str(dest.relative_to(PROMPT_DIR))}