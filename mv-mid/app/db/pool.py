from psycopg2 import pool
from contextlib import contextmanager
from app.config import get_settings

class DatabasePool:
    def __init__(self):
        self._pool = None

    def initialize(self):
        settings = get_settings()
        db_conf = settings.get_db_config()
        # 创建线程安全的连接池，最小1个，最大20个连接
        self._pool = pool.ThreadedConnectionPool(1, 20, **db_conf)
        print(f"✅ DB Pool initialized for {settings.active_config}")

    def close(self):
        if self._pool:
            self._pool.closeall()

    @contextmanager
    def get_conn(self):
        if not self._pool:
            self.initialize()
        conn = self._pool.getconn()
        try:
            yield conn
        finally:
            self._pool.putconn(conn)

# 全局单例
db_manager = DatabasePool()

# 依赖注入函数 (供 Router 使用)
def get_db():
    with db_manager.get_conn() as conn:
        yield conn