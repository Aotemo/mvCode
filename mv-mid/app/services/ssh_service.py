import paramiko
from app.config import get_settings
class SSHPool:
    def __init__(self):
        self._clients = {}

    def get_client(self, conf):
        key = f"{conf['hostname']}:{conf['port']}"
        client = self._clients.get(key)
        
        # 检查现有连接是否仍然活跃
        if client:
            transport = client.get_transport()
            if transport and transport.is_active():
                return client
        
        # 如果没有连接或连接已失效，创建新连接
        print(f"正在建立到 {key} 的新 SSH 连接...")
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        client.connect(
            hostname=conf['hostname'],
            port=conf['port'],
            username=conf['username'],
            password=conf['password'],
            timeout=10
        )
        self._clients[key] = client
        return client

    def close_all(self):
        for client in self._clients.values():
            client.close()
        self._clients.clear()

# 实例化全局单例
ssh_pool = SSHPool()


def set_cpu_load(core_count: int, timeout_sec: int = 60):
    settings = get_settings()
    ssh_conf = settings.get_ssh_config()
    try:
        client = ssh_pool.get_client(ssh_conf)
        # 清理旧进程
        client.exec_command("pkill -f stress")
        
        if core_count > 0:
            cmd = f"nohup timeout {timeout_sec}s {ssh_conf['stress_path']} --cpu {core_count} > /dev/null 2>&1 &"
            client.exec_command(cmd)
            
        return {"status": "success", "cores": core_count}
    except Exception as e:
        print(f"设置负载失败: {e}")
        return {"status": "error", "message": str(e)}
def get_remote_metrics():
    settings = get_settings()
    ssh_conf = settings.get_ssh_config()
    
    try:
        # 从池中获取活跃客户端
        client = ssh_pool.get_client(ssh_conf)
        
        cmd = "top -bn1 | grep 'Cpu(s)' | awk '{print $2+$4}'; free | grep Mem | awk '{print $3/$2 * 100.0}'"
        stdin, stdout, stderr = client.exec_command(cmd)
        results = stdout.read().decode().splitlines()
        
        return {
            "cpu": float(results[0]) if len(results) > 0 else 0,
            "memory": float(results[1]) if len(results) > 1 else 0
        }
    except Exception as e:
        print(f"远程指标获取失败: {e}")
        return {"cpu": 0, "memory": 0}