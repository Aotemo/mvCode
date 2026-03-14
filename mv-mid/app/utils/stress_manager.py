# utils/stress_manager.py
import subprocess
import time
import os

# 启动压力模拟 (异步非阻塞)
def start_stress(cpu_cores: int = 2, timeout: int = 60):
    cmd = [
        "/usr/bin/stress",  # 你的 SERVER_REMOTE_STRESS_PATH
        "--cpu", str(cpu_cores),
        "--timeout", str(timeout) + "s"
    ]
    # 使用 Popen 后台运行，不阻塞主线程
    process = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return process

# 停止所有 stress 进程 (防止服务器卡死)
def stop_stress():
    os.system("pkill stress")