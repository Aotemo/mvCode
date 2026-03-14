import os
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from functools import lru_cache
from dotenv import load_dotenv


load_dotenv()

class Settings(BaseSettings):
    # 基础配置
    active_config: str = Field(default="server210", alias="ACTIVE_CONFIG")

    api_key: str = Field(alias="TRAJFLOW_API_KEY")
    base_url: str = Field(alias="TRAJFLOW_BASE_URL")

    _custom_dbname: str = None 

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    def set_custom_dbname(self, dbname: str):
        """设置自定义数据库名"""
        self._custom_dbname = dbname

    def reset_custom_dbname(self):
        """重置为默认数据库"""
        self._custom_dbname = None

    def get_db_config(self):
        prefix = self.active_config.upper()
        
        # 优先使用动态设置的 dbname，如果没有则读取环境变量
        env_dbname = os.getenv(f"{prefix}_DB_NAME")
        final_dbname = self._custom_dbname if self._custom_dbname else env_dbname

        return {
            "host": os.getenv(f"{prefix}_DB_HOST"),
            "port": os.getenv(f"{prefix}_DB_PORT"),
            "user": os.getenv(f"{prefix}_DB_USER"),
            "password": os.getenv(f"{prefix}_DB_PASSWORD"),
            "dbname": final_dbname, # 使用计算后的 dbname
        }


    def get_ssh_config(self):
        prefix = self.active_config.upper() 
        prefix_remote = f"{prefix}_REMOTE"
        
        return {
            
            "hostname": os.getenv(f"{prefix_remote}_HOST") or os.getenv(f"{prefix}_DB_HOST"),
            "port": int(os.getenv(f"{prefix_remote}_PORT", 22)),
            "username": os.getenv(f"{prefix_remote}_USER"),
            "password": os.getenv(f"{prefix_remote}_PASSWORD"),
            "stress_path": os.getenv(f"{prefix_remote}_STRESS_PATH", "stress")
        }
global_settings = Settings()

def get_settings():
    return global_settings