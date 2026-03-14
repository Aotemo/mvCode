import { useEffect, useState, useRef } from 'react';
import ReactECharts from 'echarts-for-react';

interface MetricPoint {
  time: string;
  cpu: number;
  memory: number;
}

export default function SystemMonitor() {
  const [dataHistory, setDataHistory] = useState<MetricPoint[]>([]);
  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    // 1. 初始化 SSE 连接
    const es = new EventSource('/api/system/metrics/stream');
    eventSourceRef.current = es;

    es.onmessage = (event) => {
      const newData = JSON.parse(event.data) as MetricPoint;
      
      // 2. 更新状态，保留最近 60 个数据点（即 60 秒历史）
      setDataHistory(prev => {
        const updated = [...prev, newData];
        return updated.slice(-60);
      });
    };

    es.onerror = () => {
      console.error('SSE 链接出错，正在尝试自动重连...');
    };

    return () => es.close(); // 组件卸载时关闭
  }, []);
    // 1. CPU 配置
    const cpuOption = {
        title: { text: 'CPU 使用率 (%)', left: 'center', textStyle: { fontSize: 14 } },
        tooltip: { trigger: 'axis' },
        grid: { left: '10%', right: '5%', bottom: '15%', top: '20%' },
        xAxis: { type: 'category', data: dataHistory.map(d => d.time) },
        yAxis: { type: 'value', max: 100 },
        series: [
        { 
            name: 'CPU', 
            type: 'line', 
            data: dataHistory.map(d => d.cpu), 
            smooth: true, 
            areaStyle: { opacity: 0.1 },
            lineStyle: { color: '#3b82f6' },
            itemStyle: { color: '#3b82f6' }
        }
        ],
        animation: false
    };

    // 2. 内存配置
    const memoryOption = {
        title: { text: '内存 使用率 (%)', left: 'center', textStyle: { fontSize: 14 } },
        tooltip: { trigger: 'axis' },
        grid: { left: '10%', right: '5%', bottom: '15%', top: '20%' },
        xAxis: { type: 'category', data: dataHistory.map(d => d.time) },
        yAxis: { type: 'value', max: 100 },
        series: [
        { 
            name: '内存', 
            type: 'line', 
            data: dataHistory.map(d => d.memory), 
            smooth: true, 
            areaStyle: { opacity: 0.1 },
            lineStyle: { color: '#8b5cf6' },
            itemStyle: { color: '#8b5cf6' }
        }
        ],
        animation: false
    };
    

  return (
    <div className="grid grid-cols-1 gap-8">
      <div className="h-[250px]">
        <ReactECharts option={cpuOption} style={{ height: '100%' }} />
      </div>
      <div className="h-[250px] pt-4 border-t border-gray-50">
        <ReactECharts option={memoryOption} style={{ height: '100%' }} />
      </div>
    </div>
  );
}
