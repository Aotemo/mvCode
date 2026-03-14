import ReactECharts from 'echarts-for-react';
import {useState,useEffect } from 'react';
import { dashboardApi, optimizerApi } from '../api/request';
import { Server, Database, Globe, History, Loader2 } from 'lucide-react';
import { Modal, Tag, Empty, Tooltip, message,Select } from 'antd';
import { systemApi } from '../api/request';
import { useActivate } from 'react-activation';

interface HistoryItem {
  id: number;
  created_at: string;
  original_sql: string;
  view_name?: string;
  explanation: string;
  view_sql: string;
  source_env?: {
    server: string;
    db_name: string;
    host: string;
  };
}

export default function AnalysisPage(){
    const [loading,setLoading] = useState(false);


    // 执行次数
    const [executionRuns, setExecutionRuns] = useState(5);

    const [testParams,setTestParams] = useState({
        originalSql:'SELECT count(*) FROM lineitem;',
        viewName:'lineitem_mv'
    })

    const [metrics,setMetrics] = useState<{
        baseline:[],
        optimized:[],
        improvement_ratio:number
    } | null>(null)
   
    // 历史相关状态
    const [isHistoryOpen,setIsHistoryOpen] = useState(false)
    const [historyList,setHistoryList] = useState<HistoryItem[]>([])

    const [currentDbInfo, setCurrentDbInfo] = useState<{server: string, db: string} | null>(null);
    const [deployingId, setDeployingId] = useState<number | null>(null);


    const refreshEnvInfo = async () => {
            try{
                const { data } = await systemApi.getStatus();
                setCurrentDbInfo({
                    server: data.active_config,
                    db: data.db_name || "unknown" 
                });
       
            }catch(error){
                console.error("获取环境信息失败", error);
            }
        };
    useEffect(() => {
        refreshEnvInfo()
    }, [isHistoryOpen]); 

    useActivate(()=>{
        refreshEnvInfo()
    })
    const fetchHistory = async()=>{
        try{
            const {data} = await optimizerApi.getHistory()
            setHistoryList(data)
            setIsHistoryOpen(true)
        }catch{
            alert('获取失败')
        }
    }

    const selectHistory = (item: HistoryItem) => {
        const isCrossEnv = item.source_env && (
        item.source_env.server !== currentDbInfo?.server || 
        item.source_env.db_name !== currentDbInfo?.db
        );

        if (isCrossEnv) {
        message.info(`已加载来自 [${item.source_env?.db_name}] 的方案，准备在当前库复用。`);
        }

        setTestParams({
        originalSql: item.original_sql,
        viewName: item.view_name || "unknown_view"
        });
        setIsHistoryOpen(false);
    };

    // 部署历史视图到当前库
    const handleDeployHistory = async (e: React.MouseEvent, item: HistoryItem) => {
        e.stopPropagation(); // 防止触发 selectHistory
        setDeployingId(item.id);
        try {
            // 使用历史记录中的 view_sql 和 view_name 在当前连接的库中执行
            await optimizerApi.deploy(
                item.view_sql, 
                item.view_name || "history_view"
            );
            message.success(`视图 ${item.view_name} 已成功部署到当前数据库！`);
        } catch {
            message.error("部署失败，请检查视图是否已存在或SQL兼容性");
        } finally {
            setDeployingId(null);
        }
    };

    // 运行对比测试
    const handleRunTest = async()=>{
        setLoading(true)
        setMetrics(null)
        try{
            const {data} = await dashboardApi.runTest(testParams.originalSql, testParams.viewName, executionRuns)
            setMetrics(data)
        }catch{  
            alert('运行失败')
        }finally{
            setLoading(false)
        }
    }
    // ECharts 配置
    const chartOption = metrics ? {
        title: { text: '查询耗时对比 (ms)', left: 'center' },
        tooltip: { trigger: 'axis' },
        xAxis: { type: 'category', data: ['原始查询', '物化视图'] },
        yAxis: { type: 'value', name: '毫秒' },
        series: [{
        data: [
            { value: metrics.baseline, itemStyle: { color: '#ef4444' } }, // 红色
            { value: metrics.optimized, itemStyle: { color: '#22c55e' } } // 绿色
        ],
        type: 'bar',
        barWidth: '40%',
        label: { show: true, position: 'top' }
        }]
    } : {};

    return (
        <div className="space-y-8 p-4">
        
        {/* 顶部控制面板 */}
        <div className="bg-white p-6 rounded-lg shadow border border-gray-200">
            <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
            <Server className="text-blue-600"/> 负载与压测控制
            </h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">


            {/* 右：压测参数 (增加“从历史导入”按钮) */}
            <div className="space-y-3 flex flex-col">
                <div className="flex justify-between items-center mb-1">
                    <span className="text-sm font-medium text-gray-700">测试用例配置</span>
                    <Select
                        value={executionRuns}
                        onChange={(val)=>setExecutionRuns(val)}
                        size="small"
                        style={{width:110}}
                        options={[
                            { value: 1, label: '执行 1 次' },
                            { value: 3, label: '平均 3 次' },
                            { value: 5, label: '平均 5 次' },
                            { value: 10, label: '平均 10 次' },
                        ]}
                    />
                    <button 
                    onClick={fetchHistory}
                    className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1"
                    >
                    <History size={12}/> 从历史导入
                    </button>
                </div>

                <textarea 
                placeholder="输入原始 SQL..."
                className="w-full p-2 border rounded text-sm font-mono h-24 resize-none bg-gray-50 focus:bg-white transition"
                value={testParams.originalSql}
                onChange={e => setTestParams({...testParams, originalSql: e.target.value})}
                />
                <div className="flex gap-2">
                <input 
                    type="text" 
                    placeholder="视图名称 (如 mv_q1)"
                    className="flex-1 p-2 border rounded text-sm font-mono"
                    value={testParams.viewName}
                    onChange={e => setTestParams({...testParams, viewName: e.target.value})}
                />
                <button 
                    onClick={handleRunTest}
                    disabled={loading}
                    className="bg-green-600 text-white px-6 py-2 rounded hover:bg-green-700 disabled:opacity-50 transition font-medium"
                >
                    {loading ? "测试中..." : "开始对比"}
                </button>
                </div>
            </div>
            </div>
        </div>

        {metrics && (
            <div className="bg-white p-4 rounded-lg shadow">
                <ReactECharts option={chartOption} style={{ height: '350px' }} />
            </div>
        )}

<Modal
                title={
                    <div className="flex items-center gap-2">
                        <span>优化方案仓库</span>
                        {currentDbInfo && (
                            <Tag color="green" className="font-normal text-xs">
                                当前环境: {currentDbInfo.server} / {currentDbInfo.db}
                            </Tag>
                        )}
                    </div>
                }
                open={isHistoryOpen}
                onCancel={() => setIsHistoryOpen(false)}
                footer={null}
                width={750}
            >
                <div className="max-h-[60vh] overflow-y-auto pr-2 space-y-3">
                {historyList.length === 0 ? (
                    <Empty description="暂无历史记录" />
                ) : (
                    historyList.map((item) => {
                    const isLocal = !item.source_env || (
                        item.source_env.server === currentDbInfo?.server && 
                        item.source_env.db_name === currentDbInfo?.db
                    );

                    return (
                    <div 
                        key={item.id} 
                        onClick={() => selectHistory(item)}
                        className={`group p-4 border rounded-lg cursor-pointer transition border-gray-200 relative
                            ${isLocal ? 'hover:border-blue-500 hover:bg-blue-50' : 'hover:border-orange-500 hover:bg-orange-50 bg-gray-50'}`}
                    >
                        {/* 顶部信息栏 */}
                        <div className="flex justify-between items-start mb-2">
                            <div className="flex items-center gap-2">
                                <Tag>#{item.id}</Tag>
                                {item.source_env ? (
                                    <Tooltip title={`创建于主机: ${item.source_env.host}`}>
                                        <Tag icon={isLocal ? <Database size={10}/> : <Globe size={10}/>} color={isLocal ? "blue" : "orange"}>
                                            {item.source_env.server} / {item.source_env.db_name}
                                        </Tag>
                                    </Tooltip>
                                ) : (
                                    <Tag>未知来源</Tag>
                                )}
                            </div>
                            
                            {/* --- 核心修改：如果是跨库方案，显示部署按钮 --- */}
                            {!isLocal && (
                                <button
                                    onClick={(e) => handleDeployHistory(e, item)}
                                    disabled={deployingId === item.id}
                                    className="z-10 flex items-center gap-1 px-3 py-1 text-xs font-bold text-white bg-green-600 rounded hover:bg-green-700 disabled:opacity-50 transition-colors shadow-sm"
                                >
                                    {deployingId === item.id ? <Loader2 size={12} className="animate-spin"/> : <Globe size={12}/>}
                                    {deployingId === item.id ? "迁移中..." : "部署到当前库"}
                                </button>
                            )}
                        </div>
                        
                        {/* SQL 展示区 */}
                        <div className="grid grid-cols-12 gap-4 mt-2">
                            <div className="col-span-12">
                                <div className="font-mono text-xs text-gray-600 truncate bg-white p-2 rounded border border-gray-100">
                                {item.original_sql}
                                </div>
                            </div>
                        </div>
                        
                        {/* 底部提示 */}
                        {!isLocal && (
                            <div className="mt-2 text-xs text-orange-600 flex items-center gap-1">
                                <Globe size={12}/> 
                                源自 <b>{item.source_env?.db_name}</b>。点击右上角按钮可将视图迁移至当前环境。
                            </div>
                        )}
                    </div>
                    )})
                )}
                </div>
            </Modal>
        </div>
    );
}
