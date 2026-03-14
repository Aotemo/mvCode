import { motion } from 'framer-motion';
import { 

  Loader2, 

  Check
} from 'lucide-react';

// 定义步骤状态
export type StepStatus = 'pending' | 'loading' | 'success' | 'error'

export interface StepData {
    id:string;
    label:string;
    icon:React.ElementType;
    status:StepStatus;
    logs?:string[];
    meta?:Record<string,unknown>; // 配置信息
}

interface OptimizationFlowProps{
    steps:StepData[];
    currentStepIndex:number;
}

const OptimizationFlow:React.FC<OptimizationFlowProps> = ({steps,currentStepIndex}) =>{
return (
    <div className="w-full py-6">
      <div className="relative">
        {/* 垂直连接线背景 */}
        <div className="absolute left-6 top-4 bottom-4 w-0.5 bg-gray-200 z-0" />

        <div className="space-y-8 relative z-10">
          {steps.map((step, index) => {
            const isCurrent = index === currentStepIndex;
            const isCompleted = index < currentStepIndex;
            const isPending = index > currentStepIndex;

            return (
              <div key={step.id} className="flex gap-4 items-start">
                {/* 1. 左侧图标节点 */}
                <div className="relative">
                  <motion.div 
                    initial={false}
                    animate={{
                      backgroundColor: isCompleted ? '#16a34a' : (isCurrent ? '#2563eb' : '#f3f4f6'),
                      scale: isCurrent ? 1.1 : 1,
                      borderColor: isCurrent ? '#bfdbfe' : 'transparent',
                    }}
                    className={`w-12 h-12 rounded-full flex items-center justify-center border-4 shadow-sm transition-colors duration-300
                      ${isPending ? 'bg-gray-100 text-gray-400' : 'text-white'}
                    `}
                  >
                    {step.status === 'loading' ? (
                      <Loader2 className="animate-spin" size={20} />
                    ) : isCompleted ? (
                      <Check size={20} />
                    ) : (
                      <step.icon size={20} />
                    )}
                  </motion.div>
                </div>

                {/* 2. 右侧内容区域 */}
                <div className="flex-1 pt-1">
                  <div className="flex justify-between items-center mb-1">
                    <h3 className={`font-bold text-sm ${isCurrent ? 'text-blue-600' : (isCompleted ? 'text-gray-800' : 'text-gray-400')}`}>
                      {step.label}
                    </h3>
                    {isCurrent && (
                       <span className="text-xs font-mono text-blue-500 animate-pulse">Processing...</span>
                    )}
                  </div>
                  
                  {/* 配置/元数据展示 (Tag 样式) */}
                  {step.meta && Object.keys(step.meta).length > 0 && (
                    <div className="flex gap-2 mb-2 flex-wrap">
                      {Object.entries(step.meta).map(([key, val]) => (
                        <span key={key} className="text-[10px] px-2 py-0.5 bg-gray-100 text-gray-600 rounded border border-gray-200 font-mono">
                          {key}: <span className="font-bold">{String(val)}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* 实时日志展示 (打字机效果或滚动) */}
                  {(isCurrent || isCompleted) && step.logs && step.logs.length > 0 && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="bg-gray-50 rounded border border-gray-200 p-3 text-xs font-mono text-gray-600 space-y-1"
                    >
                      {step.logs.map((log, i) => (
                        <div key={i} className="flex items-start gap-2">
                           <span className="text-blue-400 mt-0.5">➜</span>
                           <span>{log}</span>
                        </div>
                      ))}
                    </motion.div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default OptimizationFlow;
