import { Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, Database, Activity, Settings, FileText, GitMerge, Menu, X, Bell, Search } from 'lucide-react';
import { useEffect } from 'react';

const navLinks = [
  { to: "/", icon: Activity, text: "智能优化" },
  { to: "/manager", icon: Database, text: "视图管理" },
  { to: "/analysis", icon: LayoutDashboard, text: "智能分析" },
  { to: "/tradeoff", icon: GitMerge, text: "权衡复用" },
  { to: "/settings", icon: Settings, text: "环境配置" },
  { to: "/files", icon: FileText, text: "提示词管理" },
];

interface SidebarProps {
  isOpen: boolean;
  onToggle: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onToggle }) => {
  const location = useLocation();
  const isActive = (path: string) => location.pathname === path;

  // 路由变化时关闭移动端菜单
  useEffect(() => {
    if (isOpen) onToggle();
  }, [location.pathname]);

  return (
    <>
      {/* 顶部导航栏 */}
      <header className="fixed top-0 left-0 right-0 h-16 z-50
        bg-white dark:bg-slate-900
        border-b border-gray-200 dark:border-slate-700
        shadow-sm">

        <div className="flex items-center justify-between h-full px-3 md:px-6">
          {/* 左侧 Logo */}
          <div className="flex items-center gap-2 md:gap-3">
            <div className='p-1.5 md:p-2 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg shadow-lg'>
              <Database className='text-white' size={18} />
            </div>
            <span className='font-bold text-lg md:text-xl bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent'>
              MV-AutoPilot
            </span>
          </div>

          {/* 中间导航链接 - 仅桌面端显示 */}
          <nav className='hidden xl:flex items-center gap-1'>
            {navLinks.map(({ to, icon: Icon, text }) => (
              <Link
                key={to}
                to={to}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                  isActive(to)
                    ? "bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-md"
                    : "text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800"
                }`}
              >
                <Icon size={14} />
                <span>{text}</span>
              </Link>
            ))}
          </nav>

          {/* 右侧操作区 */}
          <div className="flex items-center gap-1 md:gap-2">
            {/* 搜索框 - 仅大屏显示 */}
            <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg
              bg-gray-100 dark:bg-slate-800 border border-transparent
              focus-within:border-blue-500 transition-all">
              <Search size={14} className="text-gray-400" />
              <input
                type="text"
                placeholder="搜索..."
                className="bg-transparent border-none outline-none text-sm w-20 text-gray-700 dark:text-slate-200 placeholder-gray-400"
              />
            </div>

            {/* 通知按钮 */}
            <button className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800
              text-gray-600 dark:text-slate-300 transition-colors relative">
              <Bell size={18} />
              <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-red-500 rounded-full"></span>
            </button>

            {/* 移动端/平板汉堡菜单按钮 */}
            <button
              onClick={onToggle}
              className="xl:hidden p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-600 dark:text-slate-300 transition-colors"
            >
              {isOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
      </header>

      {/* 移动端/平板下拉导航菜单 */}
      {isOpen && (
        <div className="fixed inset-0 z-40 xl:hidden pt-16">
          {/* 背景遮罩 */}
          <div className="absolute inset-0 bg-black/50" onClick={onToggle} />

          {/* 下拉菜单 */}
          <div className="absolute top-0 left-0 right-0 bg-white dark:bg-slate-900 shadow-lg border-b border-gray-200 dark:border-slate-700">
            <nav className='p-3 space-y-1 max-h-[calc(100vh-4rem)] overflow-y-auto'>
              {navLinks.map(({ to, icon: Icon, text }) => (
                <Link
                  key={to}
                  to={to}
                  onClick={onToggle}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl text-base font-medium transition-all duration-200 ${
                    isActive(to)
                      ? "bg-gradient-to-r from-blue-600 to-purple-600 text-white"
                      : "text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon size={20} />
                  <span>{text}</span>
                </Link>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* 占位 div - 防止内容被固定导航遮挡 */}
      <div className="h-16" />
    </>
  );
};
