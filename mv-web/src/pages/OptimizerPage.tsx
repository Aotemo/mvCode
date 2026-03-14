import { useState, useEffect } from "react";
import { Play, Loader2, Database, AlignLeft, FileText } from "lucide-react";
import SqlEditor from "../components/SqlEditor";
import { optimizerApi, systemApi } from "../api/request";
import { message, Tag, Select, Tooltip, Switch } from "antd";
import { format } from 'sql-formatter';
import { SQL_TEMPLATES } from "../data/sqlTemplates";
import { ResultModal } from "../components/ui/ResultModal"; // 导入新组件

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
  eval?: Record<string, unknown>;
}

type AiResponse = AiPlan | {
  hardware_aware: AiPlan;
  hardware_agnostic: AiPlan;
  parse?: Record<string, unknown>;
};

export default function OptimizerPage() {
  const [loading, setLoading] = useState(false);
  const [sqlContent, setSqlContent] = useState("");
  const [result, setResult] = useState<AiResponse | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [dualMode, setDualMode] = useState(true);

  const [currentEnv, setCurrentEnv] = useState<{ server: string, db: string } | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("tpch_q1");

  useEffect(() => {
    const fetchEnv = async () => {
      try {
        const { data } = await systemApi.getStatus();
        setCurrentEnv({
          server: data.active_config,
          db: data.db_name || "unknown"
        });
      } catch {
        console.error("获取环境信息失败");
      }
    };
    fetchEnv();
  }, []);

  const handleAnalyze = async () => {
    if (!sqlContent) {
      message.warning("请输入需要优化的 SQL");
      return;
    }
    setLoading(true);
    setResult(null);

    try {
      const { data } = dualMode ? await optimizerApi.analyzeDual(sqlContent) : await optimizerApi.analyze(sqlContent);
      setResult(data);
      setIsModalOpen(true); // 处理成功，打开弹窗
    } catch {
      message.error("分析失败，请检查 SQL 或联系管理员");
    } finally {
      setLoading(false);
    }
  };

  const handleFormat = () => {
    try {
      const formatted = format(sqlContent, { language: 'postgresql' });
      setSqlContent(formatted);
    } catch {
      message.error("SQL 格式化失败");
    }
  };

  const handleTemplateChange = (value: string) => {
    setSelectedTemplate(value);
    const template = SQL_TEMPLATES.find(t => t.value === value);
    if (template) {
      if (value === 'custom') {
        setSqlContent("");
      } else {
        setSqlContent(template.sql);
        message.success(`已加载模板: ${template.label}`);
      }
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto">
      {/* 主卡片 - 玻璃拟态效果 */}
      <div className="bg-white/80 dark:bg-slate-800/80 backdrop-blur-xl p-6 rounded-2xl
        shadow-xl border border-white/20 dark:border-slate-700/50 flex flex-col
        hover:shadow-2xl transition-shadow duration-300">

        {/* Header */}
        <div className="mb-4 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
              <Database className="text-blue-600" size={22} />
              SQL 智能优化
            </h2>
            {currentEnv && (
              <Tag color="blue" className="font-normal flex items-center gap-1 m-0">
                <Database size={12} /> {currentEnv.server} / {currentEnv.db}
              </Tag>
            )}
          </div>

          {/* Template Selector */}
          <div className="flex gap-2 items-center bg-gray-50 dark:bg-gray-700/50 p-2 rounded-lg border border-gray-200 dark:border-gray-600">
            <div className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-300 font-medium px-2">
              <FileText size={16} />
              快速模板:
            </div>
            <Select
              className="flex-1"
              value={selectedTemplate}
              onChange={handleTemplateChange}
              options={SQL_TEMPLATES.map(t => ({
                label: t.label,
                value: t.value,
                title: t.desc
              }))}
              optionRender={(option) => (
                <div className="flex flex-col py-1">
                  <span className="font-medium">{option.label}</span>
                  <span className="text-xs text-gray-400">{option.data.title}</span>
                </div>
              )}
            />
            <Tooltip title="格式化 SQL 代码">
              <button
                onClick={handleFormat}
                className="p-2 text-gray-500 dark:text-gray-300 hover:text-blue-600 hover:bg-white dark:hover:bg-gray-600 rounded-md border border-transparent hover:border-gray-300 dark:hover:border-gray-500 transition"
              >
                <AlignLeft size={18} />
              </button>
            </Tooltip>
            <div className="flex items-center gap-2 px-2">
              <span className="text-xs text-gray-500 dark:text-gray-300">双方案</span>
              <Switch size="small" checked={dualMode} onChange={(v) => setDualMode(v)} />
            </div>
          </div>
        </div>

        {/* SQL Editor */}
        <div className="h-[400px] rounded-xl overflow-hidden shadow-inner
          bg-slate-900/95 dark:bg-slate-900 border border-slate-700/50">
          <SqlEditor
            value={sqlContent}
            onChange={(val) => {
              setSqlContent(val || "");
              if (val && selectedTemplate !== 'custom') {
                setSelectedTemplate('custom');
              }
            }}
            height="100%"
          />
        </div>

        {/* Action Button */}
        <div className="mt-6 flex items-center justify-center">
          <button
            onClick={handleAnalyze}
            disabled={loading}
            className="flex items-center gap-2.5 bg-gradient-to-r from-blue-600 to-purple-600
              text-white px-8 py-3 rounded-xl hover:from-blue-700 hover:to-purple-700
              disabled:opacity-50 transition-all shadow-lg shadow-blue-500/25
              hover:shadow-blue-500/40 transform hover:-translate-y-0.5 active:translate-y-0
              text-base font-semibold"
          >
            {loading ? <Loader2 className="animate-spin" size={20} /> : <Play size={20} />}
            {loading ? "AI 正在思考中..." : "生成优化方案"}
          </button>
        </div>
      </div>

      {/* Result Modal */}
      <ResultModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        result={result}
        originalSql={sqlContent}
      />
    </div>
  );
}
