import { useEffect, useState } from "react";
import { optimizerApi } from "../api/request";
import { message } from "antd";
import { GitMerge, RefreshCw } from "lucide-react";

interface TradeoffResult {
  existing_mv_count: number;
  reuse_candidates: Array<{
    shared_predicate: string;
    queries_count: number;
    existing_mv: string | null;
    queries: Array<{
      id: number;
      view_name?: string;
      original_sql: string;
    }>;
  }>;
}

export default function TradeoffPage() {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<TradeoffResult | null>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const { data } = await optimizerApi.getTradeoff();
      setData(data);
    } catch {
      message.error("获取权衡数据失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
          <GitMerge size={24} className="text-blue-600" />
          权衡与复用
        </h2>
        <button
          onClick={fetchData}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-blue-300 flex items-center justify-center gap-2 transition-colors"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          刷新
        </button>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
        <div className="text-sm text-gray-700 dark:text-gray-200">
          已有物化视图数量：<span className="font-mono font-bold">{data?.existing_mv_count ?? "-"}</span>
        </div>
        <div className="text-xs text-gray-500 mt-1">
          复用候选按共享 partial_predicate 聚类；若 existing_mv 不为空，优先复用现有视图。
        </div>
      </div>

      <div className="space-y-4">
        {(data?.reuse_candidates || []).length === 0 ? (
          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-8 text-center text-gray-500">
            暂无可复用候选（需要至少 2 条历史方案共享同一 predicate）
          </div>
        ) : (
          data!.reuse_candidates.map((c, idx) => (
            <div key={idx} className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs mb-3">
                <span className="px-2 py-0.5 rounded bg-gray-100 border border-gray-200 text-gray-700 font-mono">
                  queries: {c.queries_count}
                </span>
                <span className="px-2 py-0.5 rounded bg-yellow-50 border border-yellow-200 text-yellow-800 font-mono">
                  predicate: {c.shared_predicate || "(none)"}
                </span>
                {c.existing_mv ? (
                  <span className="px-2 py-0.5 rounded bg-green-50 border border-green-200 text-green-700 font-mono">
                    existing_mv: {c.existing_mv}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-orange-50 border border-orange-200 text-orange-700 font-mono">
                    建议：新建共享 partial MV
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2">
                {c.queries.slice(0, 6).map((q) => (
                  <div key={q.id} className="bg-gray-50 dark:bg-gray-900 rounded border border-gray-200 dark:border-gray-700 p-3">
                    <div className="text-xs text-gray-500 mb-1">
                      history_id: <span className="font-mono">{q.id}</span>
                      {q.view_name ? (
                        <>
                          {" "}view: <span className="font-mono">{q.view_name}</span>
                        </>
                      ) : null}
                    </div>
                    <pre className="text-xs font-mono text-gray-700 dark:text-gray-200 whitespace-pre-wrap overflow-x-auto">
                      {q.original_sql}
                    </pre>
                  </div>
                ))}
                {c.queries.length > 6 && (
                  <div className="text-xs text-gray-500">
                    还有 {c.queries.length - 6} 条查询未展示
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
