import { useEffect, useState,useRef } from 'react';
import { Server, Settings, CheckCircle, RefreshCw, AlertTriangle, Cpu } from 'lucide-react';
import { message, Card, Spin, Button ,Modal, Slider, InputNumber } from 'antd';
import { systemApi ,dashboardApi} from '../api/request';

// 导入服务器资源检测
import SystemMonitor from "../components/SystemMonitor";


interface SystemStatus {
  active_config: string;
  db_host: string;
  db_user: string;
  db_name?: string; 
  pool_status: string;
}

export default function SettingsPage() {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [switching, setSwitching] = useState(false);

  // CPU控制部分
  const [isLoadModalOpen, setIsLoadModalOpen] = useState(false);
  const [cpuCores,setCpuCores] = useState<number>(0);
  const [maxCores,setMaxCores] = useState(4);

  // 防抖定时器
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null); 

  const fetchStatus = async () => {
      setLoading(true);
      try {
        const { data } = await systemApi.getStatus();
        setStatus(data);
        if (data.cpu_count) setMaxCores(data.cpu_count);
      } catch {
        message.error("获取系统状态失败");
      } finally {
        setLoading(false);
      }
    };

  useEffect(() => {
    fetchStatus();
  }, []);

  // 切换服务器 (Server)
  const handleSwitchEnv = async (targetEnv: 'server210' | 'server58') => {
    if (status?.active_config === targetEnv) return;
    setSwitching(true);
    try {
      await systemApi.switchEnv(targetEnv);
      message.success(`成功切换服务器到 ${targetEnv}`);
      // 切换服务器后，必须重新加载状态和数据库列表
      await fetchStatus(); 
    } catch {
      message.error("服务器切换失败");
    } finally {
      setSwitching(false);
    }
  };


  const handleSetLoad = async (val: number) => {
    setCpuCores(val);
    if(debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(async ()=>{
      try{
        await dashboardApi.setLoad(val)
        message.success('负载已设置完成！')
      }catch{
        message.error('设置负载失败！请检查配置是否正确')
      }
    },1000)
  };

  return (
    <div className="max-w-[1400px] mx-auto p-6">
      {/* 顶部标题 */}
      <div className="flex items-center gap-3 mb-8 border-b pb-4">
        <Settings className="text-gray-700" size={28}/>
        <h2 className="text-2xl font-bold text-gray-800">服务器管理与监控</h2>
      </div>

      {/* 左右分栏布局 */}
      <div className="flex flex-col lg:flex-row gap-8">
        {/* 左侧：服务器信息与切换 (占 1/3 宽度) */}
        <div className="lg:w-1/3 space-y-6">
          <Card title="当前服务器节点" bordered={false} className="shadow-sm">
            <div className="p-4 bg-blue-50 rounded-lg border border-blue-100">
              <Button 
              type="primary" 
              ghost 
              icon={<Settings size={16}/>} 
              className="mt-4 w-full"
              onClick={() => setIsLoadModalOpen(true)}
              >
                配置干扰负载 ({cpuCores}核)
              </Button>
            </div>
            
            {loading ? <Spin /> : status ? (
              <div className="bg-blue-50 p-4 rounded-lg border border-blue-100">
                <div className="text-xs text-blue-500 font-bold mb-1 uppercase">ACTIVE SERVER</div>
                <div className="text-xl font-bold text-blue-900 flex items-center gap-2">
                  <Server size={20}/>
                  {status.active_config === 'server210' ? "Server 210 (4核)" : "Server 58 (16核)"}
                </div>
                <div className="mt-2 text-sm font-mono text-blue-700">
                  {status.db_host}
                </div>
              </div>
            ) : <div className="text-red-500">无法获取状态</div>}
          </Card>

          <div className="space-y-4">
            <h4 className="font-bold text-gray-700 px-1">节点切换</h4>
            {/* Server 210 选项 */}
            <div 
              onClick={() => !switching && handleSwitchEnv('server210')}
              className={`p-4 rounded-xl border-2 cursor-pointer transition-all ${
                status?.active_config === 'server210' ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2 font-bold"><Cpu size={18}/> Server 210</div>
                {status?.active_config === 'server210' && <CheckCircle size={18} className="text-blue-600" />}
              </div>
              <p className="text-xs text-gray-500">4 vCPU / 4GB RAM - 轻量测试节点</p>
            </div>

            {/* Server 58 选项 */}
            <div 
              onClick={() => !switching && handleSwitchEnv('server58')}
              className={`p-4 rounded-xl border-2 cursor-pointer transition-all ${
                status?.active_config === 'server58' ? 'border-purple-500 bg-purple-50' : 'border-gray-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2 font-bold"><Cpu size={18}/> Server 58</div>
                {status?.active_config === 'server58' && <CheckCircle size={18} className="text-purple-600" />}
              </div>
              <p className="text-xs text-gray-500">16 vCPU / 32GB RAM - 高性能计算节点</p>
            </div>
          </div>

          {/* 警示信息 */}
          <div className="bg-yellow-50 p-4 rounded border border-yellow-200 flex items-start gap-3">
             <AlertTriangle className="text-yellow-600 shrink-0 mt-0.5" size={16} />
             <div className="text-xs text-yellow-800">
               切换环境将重置连接池。请确保无正在进行的任务。
             </div>
          </div>
        </div>

        {/* 右侧：实时性能指标 (占 2/3 宽度) */}
        <div className="lg:flex-1">
          <Card title="服务器实时负载监控" bordered={false} className="shadow-sm h-full">
            <SystemMonitor />
          </Card>
        </div>
      </div>

            {/* 负载控制弹窗 */}
      <Modal
        title="服务器干扰负载配置"
        open={isLoadModalOpen}
        onCancel={() => setIsLoadModalOpen(false)}
        footer={[
          <Button key="close" onClick={() => setIsLoadModalOpen(false)}>关闭</Button>
        ]}
      >
        <div className="py-8 px-4">
          <div className="flex justify-between mb-4">
            <span className="text-gray-600">CPU 核心占用</span>
            <span className="font-bold text-red-600">{cpuCores} / {maxCores} Cores</span>
          </div>
          <div className="flex items-center gap-4">
            <Slider 
              className="flex-1"
              min={0} 
              max={maxCores} 
              value={cpuCores} 
              onChange={handleSetLoad}
            />
            <InputNumber
              min={0}
              max={maxCores}
              value={cpuCores}
              onChange={(val) => val !== null && handleSetLoad(val)}
            />
          </div>
          <p className="mt-6 text-xs text-gray-400 bg-gray-50 p-3 rounded">
            提示：干扰负载通过在目标服务器运行 stress 进程实现，用于模拟高负载环境下的查询优化效果。
          </p>
        </div>
      </Modal>

      {/* 切换时的 Loading 遮罩保持不变 */}
      {switching && (
        <div className="fixed inset-0 bg-white/50 z-50 flex flex-col items-center justify-center">
          <RefreshCw className="animate-spin text-blue-600 mb-2" size={40} />
          <div className="text-lg font-bold text-gray-700">正在切换环境并重建连接池...</div>
        </div>
      )}
    </div>
  );
}
