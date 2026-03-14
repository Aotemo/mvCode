from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import optimizer, dashboard, manager, system, files
from app.db.pool import db_manager
from app.services.ssh_service import ssh_pool
app = FastAPI(title="MV-AutoPilot Backend")

# 允许前端跨域
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 注册路由
app.include_router(optimizer.router, prefix="/api/optimizer", tags=["Optimizer"])
app.include_router(dashboard.router, prefix="/api/dashboard", tags=["Dashboard"])
app.include_router(manager.router, prefix="/api/manager", tags=["Manager"])
app.include_router(system.router, prefix="/api/system", tags=["System Settings"])
app.include_router(files.router, prefix="/api/files", tags=["Files"])
@app.on_event("startup")
def startup():
    db_manager.initialize()

@app.on_event("shutdown")
def shutdown():
    db_manager.close()
    ssh_pool.close_all()

@app.get("/")
def root():
    return {"message": "System Operational", "config": db_manager._pool.minconn if db_manager._pool else 0}