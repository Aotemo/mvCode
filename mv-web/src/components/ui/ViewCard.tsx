import { RefreshCw, Trash2, CheckCircle, AlertCircle, Clock, Database, Loader2, HardDrive } from "lucide-react";
import { Popconfirm, Tooltip } from "antd";

interface MaterializedView {
  name: string;
  is_populated: boolean;
  size: string;
  last_refresh: string | null;
}

interface ViewCardProps {
  view: MaterializedView;
  isLoading: boolean;
  onRefresh: (name: string) => void;
  onDelete: (name: string) => void;
}

export const ViewCard: React.FC<ViewCardProps> = ({ view, isLoading, onRefresh, onDelete }) => {
  const statusBadge = view.is_populated ? (
    <Tooltip title="视图当前可用">
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
        <CheckCircle size={14} />
        活跃
      </span>
    </Tooltip>
  ) : (
    <Tooltip title="视图数据为空或已过期">
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
        <AlertCircle size={14} />
        待刷新
      </span>
    </Tooltip>
  );

  return (
    <div className="bg-white dark:bg-gray-800 shadow-lg rounded-xl border border-gray-200 dark:border-gray-700 transition-all hover:shadow-xl hover:-translate-y-1">
      {/* Card Header */}
      <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
        <h3 className="font-bold text-lg text-gray-800 dark:text-white truncate flex items-center gap-2">
          <Database size={18} className="text-blue-500" />
          {view.name}
        </h3>
        {statusBadge}
      </div>

      {/* Card Body */}
      <div className="p-4 space-y-3 text-sm">
        <div className="flex items-center gap-3 text-gray-600 dark:text-gray-300">
          <HardDrive size={16} className="text-gray-400" />
          <span>占用空间:</span>
          <span className="font-mono text-gray-800 dark:text-gray-100">{view.size}</span>
        </div>
        <div className="flex items-center gap-3 text-gray-600 dark:text-gray-300">
          <Clock size={16} className="text-gray-400" />
          <span>上次刷新:</span>
          <span className="font-mono text-gray-800 dark:text-gray-100">
            {view.last_refresh ? new Date(view.last_refresh).toLocaleString() : '从未'}
          </span>
        </div>
      </div>

      {/* Card Footer */}
      <div className="p-4 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-200 dark:border-gray-700 flex justify-end items-center gap-2">
        <Popconfirm
          title="确定要删除这个视图吗？"
          onConfirm={() => onDelete(view.name)}
          okText="确定"
          cancelText="取消"
        >
          <button
            disabled={isLoading}
            className="px-3 py-1.5 text-xs font-medium text-red-600 bg-red-100 rounded-md hover:bg-red-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
          >
            <Trash2 size={14} />
            删除
          </button>
        </Popconfirm>
        <button
          onClick={() => onRefresh(view.name)}
          disabled={isLoading}
          className="px-3 py-1.5 text-xs font-medium text-blue-600 bg-blue-100 rounded-md hover:bg-blue-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
        >
          {isLoading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          刷新
        </button>
      </div>
    </div>
  );
};
