import { RefreshCw, Database, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { managerApi } from "../api/request";
import { message } from "antd";
import { ViewCard } from "../components/ui/ViewCard"; // 导入新组件

interface MaterializedView {
  name: string;
  is_populated: boolean;
  size: string;
  last_refresh: string | null;
}

export default function ManagerPage() {
  const [views, setViews] = useState<MaterializedView[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchViews = async () => {
    setLoading(true);
    try {
      const { data } = await managerApi.getList();
      setViews(data);
    } catch {
      message.error('获取数据失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchViews();
  }, []);

  const handleRefresh = async (name: string) => {
    setActionLoading(name);
    try {
      await managerApi.refresh(name);
      message.success('刷新成功');
      fetchViews();
    } catch {
      message.error('刷新失败');
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async (name: string) => {
    setActionLoading(name);
    try {
      await managerApi.delete(name);
      message.success('删除成功');
      fetchViews();
    } catch {
      message.error('删除失败');
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="p-4 sm:p-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
          <Database size={24} className="text-blue-600" />
          物化视图管理
        </h2>
        <button
          onClick={fetchViews}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-blue-300 flex items-center justify-center gap-2 transition-colors"
        >
          {loading && !actionLoading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
          刷新列表
        </button>
      </div>

      {/* Cards Grid */}
      {loading && views.length === 0 ? (
        <div className="text-center py-10">
          <Loader2 size={32} className="animate-spin text-gray-400 mx-auto" />
          <p className="mt-2 text-gray-500">正在加载视图...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {views.map((view) => (
            <ViewCard
              key={view.name}
              view={view}
              isLoading={actionLoading === view.name}
              onRefresh={handleRefresh}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}
