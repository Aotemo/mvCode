import { Modal, Button, message, Select, Switch, Segmented } from 'antd';
import { CheckCircle, Save, Loader2, BrainCircuit } from 'lucide-react';
import { useMemo, useState } from 'react';
import { optimizerApi } from '../../api/request';

interface PlanEval {
  valid?: boolean;
  error?: string | null;
  original_cost?: number | null;
  optimized_cost?: number | null;
  improvement?: number | null;
}

interface AiPlan {
  view_sql: string;
  explanation: string;
  recommended_index?: string;
  view_name?: string;
  view_type?: 'full' | 'partial';
  partial_predicate?: string | null;
  optimized_sql?: string | null;
  write_sql?: string | null;
  hardware_aware_explanation?: string | null;
  hardware_agnostic_explanation?: string | null;
  refresh_command?: string | null;
  refresh_mode?: string | null;
  eval?: PlanEval;
}

type AiResponse = AiPlan | {
  hardware_aware: AiPlan;
  hardware_agnostic: AiPlan;
  parse?: Record<string, unknown>;
};

const isDualResponse = (r: AiResponse | null): r is { hardware_aware: AiPlan; hardware_agnostic: AiPlan; parse?: Record<string, unknown> } => {
  if (!r || typeof r !== 'object') return false;
  return 'hardware_aware' in r && 'hardware_agnostic' in r;
};

interface ResultModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: AiResponse | null;
  originalSql: string;
}

export const ResultModal: React.FC<ResultModalProps> = ({ isOpen, onClose, result, originalSql }) => {
  const [deploying, setDeploying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedVariant, setSelectedVariant] = useState<'hardware_aware' | 'hardware_agnostic'>('hardware_aware');
  const [onExists, setOnExists] = useState<'skip' | 'overwrite' | 'rename'>('rename');
  const [applyIndex, setApplyIndex] = useState(true);

  const isDual = isDualResponse(result);

  const plan = useMemo<AiPlan | null>(() => {
    if (!result) return null;
    if (!isDualResponse(result)) return result as AiPlan;
    return selectedVariant === 'hardware_agnostic' ? result.hardware_agnostic : result.hardware_aware;
  }, [result, selectedVariant]);

  if (!plan) return null;

  const extractViewName = (sql: string) => {
    const match = sql.match(/CREATE MATERIALIZED VIEW\s+(\w+)/i);
    return match ? match[1] : "unknown_view";
  };

  const extractDetail = (err: unknown): string | null => {
    if (!err || typeof err !== 'object') return null;
    const resp = (err as Record<string, unknown>)['response'];
    if (!resp || typeof resp !== 'object') return null;
    const data = (resp as Record<string, unknown>)['data'];
    if (!data || typeof data !== 'object') return null;
    const detail = (data as Record<string, unknown>)['detail'];
    return typeof detail === 'string' ? detail : null;
  };

  const handleDeploy = async () => {
    setDeploying(true);
    try {
      const viewName = plan.view_name || extractViewName(plan.view_sql);
      const { data } = await optimizerApi.deploy(
        plan.view_sql,
        viewName,
        {
          on_exists: onExists,
          recommended_index: applyIndex ? plan.recommended_index : undefined
        }
      );
      const finalName = data?.view_name || viewName;
      if (data?.status === 'skipped') {
        message.info(`视图 ${finalName} 已存在，已跳过创建`);
      } else {
        message.success(`视图 ${finalName} 部署成功！`);
      }
      onClose(); // Close modal on success
    } catch (error: unknown) {
      const errorMsg = extractDetail(error) || "部署失败，请检查网络或SQL";
      message.error(`部署失败: ${errorMsg}`);
    } finally {
      setDeploying(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const viewName = plan.view_name || extractViewName(plan.view_sql) || "unknown_view";
      await optimizerApi.save({
        original_sql: originalSql,
        view_sql: plan.view_sql,
        explanation: plan.explanation,
        recommended_index: plan.recommended_index,
        view_name: viewName,
        optimized_sql: plan.optimized_sql ?? null,
        write_sql: plan.write_sql ?? null,
        view_type: plan.view_type,
        partial_predicate: plan.partial_predicate ?? null,
        hardware_aware_explanation: plan.hardware_aware_explanation ?? null,
        hardware_agnostic_explanation: plan.hardware_agnostic_explanation ?? null,
        refresh_command: plan.refresh_command ?? null,
        refresh_mode: plan.refresh_mode ?? null
      });
      message.success("保存成功");
    } catch {
      message.error("保存失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onCancel={onClose}
      width={800}
      title={
        <div className="flex items-center gap-2">
          <BrainCircuit className="text-purple-600" size={20} />
          <span className="text-lg font-bold text-gray-700">优化建议</span>
        </div>
      }
      footer={[
        <Button key="save" onClick={handleSave} disabled={saving} icon={saving ? <Loader2 className="animate-spin" /> : <Save size={16} />}>
          {saving ? "保存中..." : "保存方案"}
        </Button>,
        <Button key="deploy" type="primary" onClick={handleDeploy} disabled={deploying} icon={deploying ? <Loader2 className="animate-spin" /> : <CheckCircle size={16} />}>
          {deploying ? "部署中..." : "立即应用"}
        </Button>,
      ]}
    >
      <div className="space-y-6 py-4 max-h-[60vh] overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {isDual && (
              <Segmented
                value={selectedVariant}
                onChange={(v) => {
                  if (v === 'hardware_aware' || v === 'hardware_agnostic') setSelectedVariant(v);
                }}
                options={[
                  { label: '硬件感知', value: 'hardware_aware' },
                  { label: '通用方案', value: 'hardware_agnostic' },
                ]}
              />
            )}
            {plan.eval && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {typeof plan.eval.original_cost !== 'undefined' && plan.eval.original_cost !== null && (
                  <span className="px-2 py-0.5 rounded bg-gray-100 border border-gray-200 text-gray-700 font-mono">
                    cost: {Number(plan.eval.original_cost).toFixed(2)} → {Number(plan.eval.optimized_cost ?? 0).toFixed(2)}
                  </span>
                )}
                {typeof plan.eval.improvement !== 'undefined' && plan.eval.improvement !== null && (
                  <span className="px-2 py-0.5 rounded bg-green-50 border border-green-200 text-green-700 font-mono">
                    improvement: {plan.eval.improvement}x
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-gray-500">冲突处理</span>
              <Select
                size="small"
                value={onExists}
                onChange={(v) => setOnExists(v)}
                style={{ width: 120 }}
                options={[
                  { label: '重命名', value: 'rename' },
                  { label: '跳过', value: 'skip' },
                  { label: '覆盖', value: 'overwrite' },
                ]}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-gray-500">执行索引</span>
              <Switch size="small" checked={applyIndex} onChange={(v) => setApplyIndex(v)} />
            </div>
          </div>
        </div>

        {/* 视图类型与Partial条件 */}
        <div className="flex items-center gap-2 text-xs">
          {plan.view_type && (
            <span className="px-2 py-0.5 rounded bg-gray-100 border border-gray-200 text-gray-700 font-mono">
              type: {plan.view_type}
            </span>
          )}
          {plan.view_type === 'partial' && plan.partial_predicate && (
            <span className="px-2 py-0.5 rounded bg-yellow-50 border border-yellow-200 text-yellow-700 font-mono">
              predicate: {plan.partial_predicate}
            </span>
          )}
        </div>

        <div className="bg-blue-50 p-4 rounded-lg border-l-4 border-blue-400 text-sm text-blue-900">
          <span className="font-bold block mb-1 text-base">优化思路</span>
          <p className="leading-relaxed">{plan.explanation}</p>
        </div>

        {/* 硬件感知与非感知对比说明 */}
        {(plan.hardware_aware_explanation || plan.hardware_agnostic_explanation) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {plan.hardware_aware_explanation && (
              <div className="bg-green-50 p-3 rounded border border-green-200">
                <div className="text-xs text-green-700 mb-1 font-bold">硬件感知重写</div>
                <p className="text-sm text-gray-700">{plan.hardware_aware_explanation}</p>
              </div>
            )}
            {plan.hardware_agnostic_explanation && (
              <div className="bg-gray-50 p-3 rounded border border-gray-200">
                <div className="text-xs text-gray-700 mb-1 font-bold">通用（不考虑硬件）</div>
                <p className="text-sm text-gray-700">{plan.hardware_agnostic_explanation}</p>
              </div>
            )}
          </div>
        )}

        <div>
          <div className="text-xs text-gray-500 mb-2 font-medium">推荐物化视图 DDL:</div>
          <div className="bg-gray-900 p-4 rounded-lg border border-gray-700 shadow-inner">
            <pre className="text-sm font-mono overflow-x-auto text-green-400 whitespace-pre-wrap">
              {plan.view_sql}
            </pre>
          </div>
        </div>

        {/* 使用视图后的读查询 */}
        {plan.optimized_sql && (
          <div>
            <div className="text-xs text-gray-500 mb-2 font-medium">使用物化视图后的读查询:</div>
            <div className="bg-gray-900 p-4 rounded-lg border border-gray-700 shadow-inner">
              <pre className="text-sm font-mono overflow-x-auto text-cyan-300 whitespace-pre-wrap">
                {plan.optimized_sql}
              </pre>
            </div>
          </div>
        )}

        {/* 结合MV的写语句示例 */}
        {plan.write_sql && (
          <div>
            <div className="text-xs text-gray-500 mb-2 font-medium">结合物化视图的写语句示例:</div>
            <div className="bg-gray-900 p-4 rounded-lg border border-gray-700 shadow-inner">
              <pre className="text-sm font-mono overflow-x-auto text-orange-300 whitespace-pre-wrap">
                {plan.write_sql}
              </pre>
            </div>
          </div>
        )}

        {plan.recommended_index && (
          <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-200">
            <div className="text-xs text-yellow-700 mb-2 font-bold">推荐索引:</div>
            <div className="bg-white p-3 rounded border border-yellow-300">
              <p className="text-sm font-mono text-gray-600 overflow-auto whitespace-pre-wrap">
                {plan.recommended_index}
              </p>
            </div>
          </div>
        )}

        {/* 刷新建议与模式 */}
        {(plan.refresh_command || plan.refresh_mode) && (
          <div className="bg-indigo-50 p-4 rounded-lg border border-indigo-200 space-y-2">
            {plan.refresh_command && (
              <div>
                <div className="text-xs text-indigo-700 mb-1 font-bold">刷新命令建议:</div>
                <pre className="text-sm font-mono text-gray-700 whitespace-pre-wrap bg-white p-2 rounded border border-indigo-100">
                  {plan.refresh_command}
                </pre>
              </div>
            )}
            {plan.refresh_mode && (
              <div className="text-xs text-indigo-700">刷新模式: <span className="font-mono">{plan.refresh_mode}</span></div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
